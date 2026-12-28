import { lockingTxOptions, prisma, type Tx } from "../db.ts";
import { HttpError, insufficientStock, isUniqueViolation, notFound, type StockShortage } from "../errors.ts";
import type { OrderStatus } from "../generated/prisma/enums.ts";
import { computeTotals, lineTotal } from "../pricing.ts";
import { assertTransition } from "./status.ts";

const orderInclude = { items: { orderBy: { id: "asc" } } } as const;

async function loadOrder(orderId: number, db: Tx | typeof prisma = prisma) {
  return db.order.findUnique({ where: { id: orderId }, include: orderInclude });
}

type OrderWithItems = NonNullable<Awaited<ReturnType<typeof loadOrder>>>;

export function toOrderView(o: OrderWithItems) {
  return {
    id: o.id,
    status: o.status,
    subtotalCents: o.subtotalCents,
    shippingCents: o.shippingCents,
    totalCents: o.totalCents,
    createdAt: o.createdAt,
    paidAt: o.paidAt,
    shippedAt: o.shippedAt,
    deliveredAt: o.deliveredAt,
    cancelledAt: o.cancelledAt,
    items: o.items.map((i) => ({
      productId: i.productId,
      name: i.productName,
      unitPriceCents: i.unitPriceCents,
      quantity: i.quantity,
      lineTotalCents: i.lineTotalCents,
    })),
  };
}

/** Row-locks an order for the rest of the transaction. */
async function lockOrder(tx: Tx, orderId: number) {
  const rows = await tx.$queryRaw<{ id: number; user_id: number; status: OrderStatus }[]>`
    SELECT id, user_id, status FROM orders WHERE id = ${orderId} FOR UPDATE`;
  return rows[0];
}

/**
 * Row-locks products in ascending id order. Every code path that locks more
 * than one product uses this, so two transactions can never wait on each
 * other in a cycle (no deadlocks).
 */
async function lockProducts(tx: Tx, productIds: number[]) {
  const ids = [...new Set(productIds)].sort((a, b) => a - b);
  const rows = await tx.$queryRaw<{ id: number; name: string; stock: number }[]>`
    SELECT id, name, stock FROM products WHERE id = ANY(${ids}::int[]) ORDER BY id FOR UPDATE`;
  return new Map(rows.map((r) => [r.id, r]));
}

// ---------------------------------------------------------------------------
// Create order (checkout). Stock is checked but NOT taken here.
// ---------------------------------------------------------------------------

export async function createOrder(userId: number, idempotencyKey: string) {
  const previous = await prisma.order.findUnique({
    where: { userId_idempotencyKey: { userId, idempotencyKey } },
    include: orderInclude,
  });
  if (previous) return { order: toOrderView(previous), replayed: true };

  try {
    const orderId = await prisma.$transaction(async (tx) => {
      // Serialise checkouts of the same cart (double click, two tabs).
      await tx.$queryRaw`SELECT id FROM carts WHERE user_id = ${userId} FOR UPDATE`;

      const duplicate = await tx.order.findUnique({
        where: { userId_idempotencyKey: { userId, idempotencyKey } },
        select: { id: true },
      });
      if (duplicate) return duplicate.id;

      const cart = await tx.cart.findUnique({
        where: { userId },
        include: { items: { include: { product: true }, orderBy: { productId: "asc" } } },
      });
      if (!cart || cart.items.length === 0) {
        throw new HttpError(400, "CART_EMPTY", "Your cart is empty");
      }

      const shortages: StockShortage[] = cart.items
        .filter((i) => i.quantity > i.product.stock)
        .map((i) => ({
          productId: i.productId,
          name: i.product.name,
          requested: i.quantity,
          available: i.product.stock,
        }));
      if (shortages.length > 0) throw insufficientStock(shortages);

      // Prices come from the products table, never from the request.
      const lines = cart.items.map((i) => ({
        productId: i.productId,
        productName: i.product.name,
        unitPriceCents: i.product.priceCents,
        quantity: i.quantity,
      }));
      const totals = computeTotals(lines);

      const order = await tx.order.create({
        data: {
          userId,
          idempotencyKey,
          ...totals,
          items: { create: lines.map((l) => ({ ...l, lineTotalCents: lineTotal(l) })) },
        },
        select: { id: true },
      });
      await tx.cartItem.deleteMany({ where: { cartId: cart.id } });
      return order.id;
    }, lockingTxOptions);

    const order = await loadOrder(orderId);
    if (!order) throw notFound("Order");
    return { order: toOrderView(order), replayed: false };
  } catch (err) {
    // Two requests with the same key raced past the first lookup.
    if (isUniqueViolation(err)) {
      const order = await prisma.order.findUnique({
        where: { userId_idempotencyKey: { userId, idempotencyKey } },
        include: orderInclude,
      });
      if (order) return { order: toOrderView(order), replayed: true };
    }
    throw err;
  }
}

// ---------------------------------------------------------------------------
// Pay (mock). This is where stock is taken, under row locks.
// ---------------------------------------------------------------------------

export async function payOrder(userId: number, orderId: number) {
  await prisma.$transaction(async (tx) => {
    const locked = await lockOrder(tx, orderId);
    if (!locked || locked.user_id !== userId) throw notFound("Order");
    assertTransition(locked.status, "PAID");

    const items = await tx.orderItem.findMany({ where: { orderId }, orderBy: { productId: "asc" } });
    const products = await lockProducts(tx, items.map((i) => i.productId));

    const shortages: StockShortage[] = [];
    for (const item of items) {
      const available = products.get(item.productId)?.stock ?? 0;
      if (item.quantity > available) {
        shortages.push({ productId: item.productId, name: item.productName, requested: item.quantity, available });
      }
    }
    // Throwing rolls back the transaction: no stock is taken and the order stays PENDING.
    if (shortages.length > 0) throw insufficientStock(shortages);

    // A real payment provider would be charged here, for order.totalCents.
    for (const item of items) {
      await tx.$executeRaw`
        UPDATE products SET stock = stock - ${item.quantity}, updated_at = now() WHERE id = ${item.productId}`;
    }
    await tx.order.update({ where: { id: orderId }, data: { status: "PAID", paidAt: new Date() } });
  }, lockingTxOptions);

  return getOrder(orderId, userId);
}

// ---------------------------------------------------------------------------
// Cancel. A PAID order puts its stock back.
// ---------------------------------------------------------------------------

/** `ownerId` restricts the cancel to that user's orders; omit it for admins. */
export async function cancelOrder(orderId: number, ownerId?: number) {
  await prisma.$transaction(async (tx) => {
    const locked = await lockOrder(tx, orderId);
    if (!locked || (ownerId !== undefined && locked.user_id !== ownerId)) throw notFound("Order");
    assertTransition(locked.status, "CANCELLED");

    if (locked.status === "PAID") {
      const items = await tx.orderItem.findMany({ where: { orderId }, orderBy: { productId: "asc" } });
      await lockProducts(tx, items.map((i) => i.productId));
      for (const item of items) {
        await tx.$executeRaw`
          UPDATE products SET stock = stock + ${item.quantity}, updated_at = now() WHERE id = ${item.productId}`;
      }
    }
    await tx.order.update({ where: { id: orderId }, data: { status: "CANCELLED", cancelledAt: new Date() } });
  }, lockingTxOptions);

  const order = await loadOrder(orderId);
  if (!order) throw notFound("Order");
  return toOrderView(order);
}

// ---------------------------------------------------------------------------
// Admin: fulfilment statuses.
// ---------------------------------------------------------------------------

export async function setFulfilmentStatus(orderId: number, status: "SHIPPED" | "DELIVERED" | "CANCELLED") {
  if (status === "CANCELLED") return cancelOrder(orderId);

  await prisma.$transaction(async (tx) => {
    const locked = await lockOrder(tx, orderId);
    if (!locked) throw notFound("Order");
    assertTransition(locked.status, status);
    const now = new Date();
    await tx.order.update({
      where: { id: orderId },
      data: status === "SHIPPED" ? { status, shippedAt: now } : { status, deliveredAt: now },
    });
  }, lockingTxOptions);

  const order = await loadOrder(orderId);
  if (!order) throw notFound("Order");
  return toOrderView(order);
}

// ---------------------------------------------------------------------------
// Reads
// ---------------------------------------------------------------------------

export async function getOrder(orderId: number, userId: number) {
  const order = await loadOrder(orderId);
  if (!order || order.userId !== userId) throw notFound("Order");
  return toOrderView(order);
}

export async function listOrders(userId: number) {
  const orders = await prisma.order.findMany({
    where: { userId },
    include: orderInclude,
    orderBy: { createdAt: "desc" },
  });
  return orders.map(toOrderView);
}

export async function listAllOrders(status?: OrderStatus) {
  const orders = await prisma.order.findMany({
    where: status ? { status } : undefined,
    include: { ...orderInclude, user: { select: { id: true, email: true, name: true } } },
    orderBy: { createdAt: "desc" },
  });
  return orders.map((o) => ({ ...toOrderView(o), user: o.user }));
}
