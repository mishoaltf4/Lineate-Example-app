import { rules } from "../config.ts";
import { prisma } from "../db.ts";
import { HttpError, insufficientStock, notFound } from "../errors.ts";
import { computeTotals, lineTotal } from "../pricing.ts";

async function ensureCart(userId: number) {
  return prisma.cart.upsert({ where: { userId }, update: {}, create: { userId } });
}

/**
 * The cart as the client should display it. Prices and stock are always the
 * current values from the products table; totals are computed here.
 */
export async function getCartView(userId: number) {
  const cart = await ensureCart(userId);
  const items = await prisma.cartItem.findMany({
    where: { cartId: cart.id },
    include: { product: true },
    orderBy: { createdAt: "asc" },
  });

  const lines = items.map((i) => {
    const line = { unitPriceCents: i.product.priceCents, quantity: i.quantity };
    return {
      productId: i.productId,
      name: i.product.name,
      imageUrl: i.product.imageUrl,
      unitPriceCents: i.product.priceCents,
      quantity: i.quantity,
      lineTotalCents: lineTotal(line),
      stock: i.product.stock,
      /** Stock fell below the cart quantity after it was added. */
      exceedsStock: i.quantity > i.product.stock,
    };
  });

  return {
    items: lines,
    itemCount: lines.reduce((n, l) => n + l.quantity, 0),
    ...computeTotals(lines),
    freeShippingThresholdCents: rules.freeShippingThresholdCents,
  };
}

async function loadProduct(productId: number) {
  const product = await prisma.product.findUnique({ where: { id: productId } });
  if (!product) throw notFound("Product");
  return product;
}

function assertQuantity(product: { id: number; name: string; stock: number }, quantity: number) {
  if (quantity > rules.maxQuantityPerItem) {
    throw new HttpError(400, "QUANTITY_LIMIT", `You can add at most ${rules.maxQuantityPerItem} of one item`);
  }
  if (quantity > product.stock) {
    throw insufficientStock([
      { productId: product.id, name: product.name, requested: quantity, available: product.stock },
    ]);
  }
}

/** Adds `quantity` to whatever is already in the cart for this product. */
export async function addItem(userId: number, productId: number, quantity: number) {
  const product = await loadProduct(productId);
  const cart = await ensureCart(userId);
  const existing = await prisma.cartItem.findUnique({
    where: { cartId_productId: { cartId: cart.id, productId } },
  });
  const newQuantity = (existing?.quantity ?? 0) + quantity;
  assertQuantity(product, newQuantity);

  await prisma.cartItem.upsert({
    where: { cartId_productId: { cartId: cart.id, productId } },
    update: { quantity: newQuantity },
    create: { cartId: cart.id, productId, quantity: newQuantity },
  });
  return getCartView(userId);
}

/** Sets the quantity of a line that is already in the cart. */
export async function setQuantity(userId: number, productId: number, quantity: number) {
  const cart = await ensureCart(userId);
  const existing = await prisma.cartItem.findUnique({
    where: { cartId_productId: { cartId: cart.id, productId } },
  });
  if (!existing) throw notFound("Cart item");
  assertQuantity(await loadProduct(productId), quantity);

  await prisma.cartItem.update({ where: { id: existing.id }, data: { quantity } });
  return getCartView(userId);
}

export async function removeItem(userId: number, productId: number) {
  const cart = await ensureCart(userId);
  await prisma.cartItem.deleteMany({ where: { cartId: cart.id, productId } });
  return getCartView(userId);
}

export async function clearCart(userId: number) {
  const cart = await ensureCart(userId);
  await prisma.cartItem.deleteMany({ where: { cartId: cart.id } });
  return getCartView(userId);
}
