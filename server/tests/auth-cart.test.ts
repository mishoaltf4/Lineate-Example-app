import request from "supertest";
import { beforeEach, describe, expect, it } from "vitest";
import { rules } from "../src/config.ts";
import { app, createProduct, prisma, resetDb, signUp } from "./helpers.ts";

beforeEach(resetDb);

describe("auth", () => {
  it("registers, sets an httpOnly cookie and returns the user", async () => {
    const agent = request.agent(app);
    const res = await agent
      .post("/api/auth/register")
      .send({ email: "New@Example.com", password: "password123", name: "New" });
    expect(res.status).toBe(201);
    expect(res.body.user).toMatchObject({ email: "new@example.com", role: "CUSTOMER" });
    expect(res.body.user.passwordHash).toBeUndefined();
    expect(String(res.headers["set-cookie"])).toMatch(/token=.*HttpOnly/i);

    const me = await agent.get("/api/auth/me");
    expect(me.status).toBe(200);
    expect(me.body.user.email).toBe("new@example.com");
  });

  it("creates an empty cart for every new user", async () => {
    const { agent, user } = await signUp();
    expect(await prisma.cart.count({ where: { userId: user.id } })).toBe(1);
    const res = await agent.get("/api/cart");
    expect(res.body.cart).toMatchObject({ items: [], itemCount: 0, totalCents: 0 });
  });

  it("rejects a duplicate email with 409", async () => {
    await signUp({ email: "dup@test.local" });
    const res = await request(app)
      .post("/api/auth/register")
      .send({ email: "dup@test.local", password: "password123", name: "Again" });
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe("EMAIL_TAKEN");
  });

  it("rejects a short password", async () => {
    const res = await request(app).post("/api/auth/register").send({ email: "a@b.co", password: "short", name: "A" });
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe("VALIDATION_ERROR");
  });

  it("rejects a wrong password with 401", async () => {
    const { user } = await signUp();
    const res = await request(app).post("/api/auth/login").send({ email: user.email, password: "wrong-password" });
    expect(res.status).toBe(401);
  });

  it("logs out", async () => {
    const { agent } = await signUp();
    await agent.post("/api/auth/logout").expect(204);
    await agent.get("/api/auth/me").expect(401);
  });
});

describe("guests", () => {
  it("can browse products", async () => {
    const p = await createProduct({ name: "Visible" });
    const list = await request(app).get("/api/products");
    expect(list.status).toBe(200);
    expect(list.body.products).toHaveLength(1);
    const one = await request(app).get(`/api/products/${p.id}`);
    expect(one.body.product.name).toBe("Visible");
  });

  it("cannot use the cart or place orders", async () => {
    const p = await createProduct();
    await request(app).get("/api/cart").expect(401);
    const add = await request(app).post("/api/cart/items").send({ productId: p.id, quantity: 1 });
    expect(add.status).toBe(401);
    expect(add.body.error.code).toBe("UNAUTHENTICATED");
    await request(app).post("/api/orders").set("Idempotency-Key", "abcdefgh123").expect(401);
  });
});

describe("cart", () => {
  it("adds items, merges repeat adds and computes totals on the server", async () => {
    const { agent } = await signUp();
    const a = await createProduct({ priceCents: 1500, stock: 10 });
    const b = await createProduct({ priceCents: 250, stock: 10 });

    await agent.post("/api/cart/items").send({ productId: a.id, quantity: 1 }).expect(201);
    await agent.post("/api/cart/items").send({ productId: a.id, quantity: 2 }).expect(201);
    const res = await agent.post("/api/cart/items").send({ productId: b.id }).expect(201);

    const cart = res.body.cart;
    expect(cart.items).toHaveLength(2);
    expect(cart.items[0]).toMatchObject({ productId: a.id, quantity: 3, lineTotalCents: 4500 });
    expect(cart.subtotalCents).toBe(4750);
    expect(cart.shippingCents).toBe(rules.shippingFlatCents);
    expect(cart.totalCents).toBe(4750 + rules.shippingFlatCents);
    expect(cart.itemCount).toBe(4);
  });

  it("ignores any price the client sends", async () => {
    const { agent } = await signUp();
    const p = await createProduct({ priceCents: 9900 });
    const res = await agent
      .post("/api/cart/items")
      .send({ productId: p.id, quantity: 1, priceCents: 1, unitPriceCents: 1, totalCents: 1 });
    expect(res.status).toBe(201);
    expect(res.body.cart.items[0].unitPriceCents).toBe(9900);
    expect(res.body.cart.subtotalCents).toBe(9900);
  });

  it("refuses to put more in the cart than is in stock", async () => {
    const { agent } = await signUp();
    const p = await createProduct({ stock: 2 });
    await agent.post("/api/cart/items").send({ productId: p.id, quantity: 2 }).expect(201);
    const res = await agent.post("/api/cart/items").send({ productId: p.id, quantity: 1 });
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe("INSUFFICIENT_STOCK");
    expect(res.body.error.details.shortages[0]).toMatchObject({ requested: 3, available: 2 });
  });

  it("refuses an out-of-stock product", async () => {
    const { agent } = await signUp();
    const p = await createProduct({ stock: 0 });
    await agent.post("/api/cart/items").send({ productId: p.id, quantity: 1 }).expect(409);
  });

  it("updates quantity and validates it", async () => {
    const { agent } = await signUp();
    const p = await createProduct({ priceCents: 1000, stock: 5 });
    await agent.post("/api/cart/items").send({ productId: p.id, quantity: 1 });

    const ok = await agent.patch(`/api/cart/items/${p.id}`).send({ quantity: 4 });
    expect(ok.status).toBe(200);
    expect(ok.body.cart.items[0].quantity).toBe(4);
    expect(ok.body.cart.subtotalCents).toBe(4000);

    await agent.patch(`/api/cart/items/${p.id}`).send({ quantity: 6 }).expect(409);
    await agent.patch(`/api/cart/items/${p.id}`).send({ quantity: 0 }).expect(400);
    await agent.patch(`/api/cart/items/${p.id}`).send({ quantity: 1.5 }).expect(400);
  });

  it("removes items", async () => {
    const { agent } = await signUp();
    const p = await createProduct();
    await agent.post("/api/cart/items").send({ productId: p.id, quantity: 1 });
    const res = await agent.delete(`/api/cart/items/${p.id}`).expect(200);
    expect(res.body.cart.items).toHaveLength(0);
    expect(res.body.cart.totalCents).toBe(0);
  });

  it("returns 404 for an unknown product", async () => {
    const { agent } = await signUp();
    await agent.post("/api/cart/items").send({ productId: 999999, quantity: 1 }).expect(404);
  });

  it("keeps each user's cart separate", async () => {
    const one = await signUp();
    const two = await signUp();
    const p = await createProduct();
    await one.agent.post("/api/cart/items").send({ productId: p.id, quantity: 1 });
    const res = await two.agent.get("/api/cart");
    expect(res.body.cart.items).toHaveLength(0);
  });
});
