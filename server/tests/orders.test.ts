import { beforeEach, describe, expect, it } from "vitest";
import { createProduct, newKey, placeOrder, prisma, resetDb, signUp, signUpAdmin, stockOf } from "./helpers.ts";

beforeEach(resetDb);

describe("checkout (create order)", () => {
  it("creates a PENDING order from the cart, copies prices and empties the cart", async () => {
    const { agent } = await signUp();
    const p = await createProduct({ priceCents: 2000, stock: 5 });
    await agent.post("/api/cart/items").send({ productId: p.id, quantity: 3 });

    const res = await agent.post("/api/orders").set("Idempotency-Key", newKey());
    expect(res.status).toBe(201);
    expect(res.body.order).toMatchObject({
      status: "PENDING",
      subtotalCents: 6000,
      shippingCents: 0,
      totalCents: 6000,
      items: [{ productId: p.id, quantity: 3, unitPriceCents: 2000, lineTotalCents: 6000 }],
    });

    const cart = await agent.get("/api/cart");
    expect(cart.body.cart.items).toHaveLength(0);
  });

  it("does not take stock when the order is created", async () => {
    const { agent } = await signUp();
    const p = await createProduct({ stock: 5 });
    await placeOrder(agent, [{ productId: p.id, quantity: 2 }]);
    expect(await stockOf(p.id)).toBe(5);
  });

  it("keeps the price paid even if the product price changes later", async () => {
    const { agent } = await signUp();
    const p = await createProduct({ priceCents: 1000 });
    const orderId = await placeOrder(agent, [{ productId: p.id, quantity: 1 }]);
    await prisma.product.update({ where: { id: p.id }, data: { priceCents: 5000, name: "Renamed" } });

    const res = await agent.get(`/api/orders/${orderId}`);
    expect(res.body.order.items[0]).toMatchObject({ unitPriceCents: 1000, name: expect.not.stringMatching("Renamed") });
    expect(res.body.order.subtotalCents).toBe(1000);
  });

  it("ignores anything in the request body", async () => {
    const { agent } = await signUp();
    const p = await createProduct({ priceCents: 3000 });
    await agent.post("/api/cart/items").send({ productId: p.id, quantity: 1 });
    const res = await agent
      .post("/api/orders")
      .set("Idempotency-Key", newKey())
      .send({ totalCents: 1, items: [{ productId: p.id, quantity: 1, unitPriceCents: 1 }] });
    expect(res.status).toBe(201);
    expect(res.body.order.subtotalCents).toBe(3000);
  });

  it("refuses an empty cart", async () => {
    const { agent } = await signUp();
    const res = await agent.post("/api/orders").set("Idempotency-Key", newKey());
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe("CART_EMPTY");
  });

  it("refuses when stock dropped below the cart quantity", async () => {
    const { agent } = await signUp();
    const p = await createProduct({ stock: 5 });
    await agent.post("/api/cart/items").send({ productId: p.id, quantity: 4 });
    await prisma.product.update({ where: { id: p.id }, data: { stock: 2 } });

    const cart = await agent.get("/api/cart");
    expect(cart.body.cart.items[0].exceedsStock).toBe(true);

    const res = await agent.post("/api/orders").set("Idempotency-Key", newKey());
    expect(res.status).toBe(409);
    expect(res.body.error.details.shortages[0]).toMatchObject({ productId: p.id, requested: 4, available: 2 });
    expect(await prisma.order.count()).toBe(0);
  });

  it("requires an Idempotency-Key header", async () => {
    const { agent } = await signUp();
    const res = await agent.post("/api/orders");
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe("IDEMPOTENCY_KEY_REQUIRED");
  });

  it("returns the same order when the same key is sent twice", async () => {
    const { agent } = await signUp();
    const p = await createProduct();
    await agent.post("/api/cart/items").send({ productId: p.id, quantity: 1 });
    const key = newKey();

    const first = await agent.post("/api/orders").set("Idempotency-Key", key);
    const second = await agent.post("/api/orders").set("Idempotency-Key", key);
    expect(first.status).toBe(201);
    expect(second.status).toBe(200);
    expect(second.body.replayed).toBe(true);
    expect(second.body.order.id).toBe(first.body.order.id);
    expect(await prisma.order.count()).toBe(1);
  });

  it("creates only one order when a double click sends the same key at once", async () => {
    const { agent } = await signUp();
    const p = await createProduct();
    await agent.post("/api/cart/items").send({ productId: p.id, quantity: 1 });
    const key = newKey();

    const results = await Promise.all(
      Array.from({ length: 5 }, () => agent.post("/api/orders").set("Idempotency-Key", key)),
    );
    expect(results.every((r) => r.status === 200 || r.status === 201)).toBe(true);
    expect(new Set(results.map((r) => r.body.order.id)).size).toBe(1);
    expect(await prisma.order.count()).toBe(1);
  });
});

describe("payment", () => {
  it("takes the stock and marks the order PAID", async () => {
    const { agent } = await signUp();
    const p = await createProduct({ stock: 5 });
    const orderId = await placeOrder(agent, [{ productId: p.id, quantity: 2 }]);

    const res = await agent.post(`/api/orders/${orderId}/pay`);
    expect(res.status).toBe(200);
    expect(res.body.order.status).toBe("PAID");
    expect(res.body.order.paidAt).toBeTruthy();
    expect(await stockOf(p.id)).toBe(3);
  });

  it("fails without changes when stock ran out after the order was created", async () => {
    const first = await signUp();
    const second = await signUp();
    const p = await createProduct({ stock: 1 });
    const a = await placeOrder(first.agent, [{ productId: p.id, quantity: 1 }]);
    const b = await placeOrder(second.agent, [{ productId: p.id, quantity: 1 }]);

    await first.agent.post(`/api/orders/${a}/pay`).expect(200);
    const res = await second.agent.post(`/api/orders/${b}/pay`);
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe("INSUFFICIENT_STOCK");

    const order = await prisma.order.findUniqueOrThrow({ where: { id: b } });
    expect(order.status).toBe("PENDING");
    expect(await stockOf(p.id)).toBe(0);
  });

  it("takes stock for every product in a multi-item order, or none", async () => {
    const { agent } = await signUp();
    const x = await createProduct({ stock: 5 });
    const y = await createProduct({ stock: 5 });
    const orderId = await placeOrder(agent, [
      { productId: x.id, quantity: 2 },
      { productId: y.id, quantity: 3 },
    ]);
    await prisma.product.update({ where: { id: y.id }, data: { stock: 1 } });

    await agent.post(`/api/orders/${orderId}/pay`).expect(409);
    expect(await stockOf(x.id)).toBe(5); // rolled back, not 3
    expect(await stockOf(y.id)).toBe(1);
  });

  it("refuses to pay twice", async () => {
    const { agent } = await signUp();
    const p = await createProduct({ stock: 5 });
    const orderId = await placeOrder(agent, [{ productId: p.id, quantity: 1 }]);
    await agent.post(`/api/orders/${orderId}/pay`).expect(200);
    const res = await agent.post(`/api/orders/${orderId}/pay`);
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe("INVALID_STATUS_TRANSITION");
    expect(await stockOf(p.id)).toBe(4);
  });

  it("hides other users' orders", async () => {
    const owner = await signUp();
    const other = await signUp();
    const p = await createProduct();
    const orderId = await placeOrder(owner.agent, [{ productId: p.id, quantity: 1 }]);

    await other.agent.get(`/api/orders/${orderId}`).expect(404);
    await other.agent.post(`/api/orders/${orderId}/pay`).expect(404);
    await other.agent.post(`/api/orders/${orderId}/cancel`).expect(404);
    const list = await other.agent.get("/api/orders");
    expect(list.body.orders).toHaveLength(0);
  });
});

describe("cancel and fulfilment", () => {
  it("cancelling a PENDING order changes no stock", async () => {
    const { agent } = await signUp();
    const p = await createProduct({ stock: 5 });
    const orderId = await placeOrder(agent, [{ productId: p.id, quantity: 2 }]);
    const res = await agent.post(`/api/orders/${orderId}/cancel`);
    expect(res.body.order.status).toBe("CANCELLED");
    expect(await stockOf(p.id)).toBe(5);
  });

  it("cancelling a PAID order puts the stock back", async () => {
    const { agent } = await signUp();
    const p = await createProduct({ stock: 5 });
    const orderId = await placeOrder(agent, [{ productId: p.id, quantity: 2 }]);
    await agent.post(`/api/orders/${orderId}/pay`).expect(200);
    expect(await stockOf(p.id)).toBe(3);

    const res = await agent.post(`/api/orders/${orderId}/cancel`);
    expect(res.status).toBe(200);
    expect(res.body.order.status).toBe("CANCELLED");
    expect(await stockOf(p.id)).toBe(5);

    // A second cancel must not put the stock back twice.
    await agent.post(`/api/orders/${orderId}/cancel`).expect(409);
    expect(await stockOf(p.id)).toBe(5);
  });

  it("an admin moves a paid order to SHIPPED then DELIVERED, after which it cannot be cancelled", async () => {
    const { agent } = await signUp();
    const admin = await signUpAdmin();
    const p = await createProduct();
    const orderId = await placeOrder(agent, [{ productId: p.id, quantity: 1 }]);

    // Cannot ship before payment.
    await admin.agent.patch(`/api/admin/orders/${orderId}/status`).send({ status: "SHIPPED" }).expect(409);

    await agent.post(`/api/orders/${orderId}/pay`).expect(200);
    const shipped = await admin.agent.patch(`/api/admin/orders/${orderId}/status`).send({ status: "SHIPPED" });
    expect(shipped.status).toBe(200);
    expect(shipped.body.order.shippedAt).toBeTruthy();

    await agent.post(`/api/orders/${orderId}/cancel`).expect(409);

    const delivered = await admin.agent.patch(`/api/admin/orders/${orderId}/status`).send({ status: "DELIVERED" });
    expect(delivered.body.order.status).toBe("DELIVERED");
  });

  it("admins cannot mark an order PAID directly", async () => {
    const admin = await signUpAdmin();
    const { agent } = await signUp();
    const p = await createProduct();
    const orderId = await placeOrder(agent, [{ productId: p.id, quantity: 1 }]);
    await admin.agent.patch(`/api/admin/orders/${orderId}/status`).send({ status: "PAID" }).expect(400);
  });

  it("customers cannot use admin endpoints", async () => {
    const { agent } = await signUp();
    await agent.get("/api/admin/orders").expect(403);
  });
});
