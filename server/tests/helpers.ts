import { randomUUID } from "node:crypto";
import request from "supertest";
import { createApp } from "../src/app.ts";
import { prisma } from "../src/db.ts";

export const app = createApp();
export { prisma };

export async function resetDb() {
  await prisma.$executeRawUnsafe(
    `TRUNCATE order_items, orders, cart_items, carts, products, users RESTART IDENTITY CASCADE`,
  );
}

let productSeq = 0;
export async function createProduct(data: { priceCents?: number; stock?: number; name?: string } = {}) {
  productSeq += 1;
  return prisma.product.create({
    data: {
      name: data.name ?? `Product ${productSeq}`,
      description: "Test product",
      imageUrl: "https://example.test/p.png",
      priceCents: data.priceCents ?? 1000,
      stock: data.stock ?? 10,
    },
  });
}

let userSeq = 0;
/** Registers a fresh customer and returns a cookie-keeping agent for them. */
export async function signUp(overrides: { email?: string } = {}) {
  userSeq += 1;
  const agent = request.agent(app);
  const email = overrides.email ?? `user${userSeq}-${randomUUID().slice(0, 8)}@test.local`;
  const res = await agent.post("/api/auth/register").send({ email, password: "password123", name: `User ${userSeq}` });
  if (res.status !== 201) throw new Error(`register failed: ${res.status} ${JSON.stringify(res.body)}`);
  return { agent, user: res.body.user as { id: number; email: string } };
}

/** Registers a user and promotes them to ADMIN. */
export async function signUpAdmin() {
  const { agent, user } = await signUp();
  await prisma.user.update({ where: { id: user.id }, data: { role: "ADMIN" } });
  // Log in again so the token carries the ADMIN role.
  await agent.post("/api/auth/login").send({ email: user.email, password: "password123" });
  return { agent, user };
}

export const newKey = () => `test-${randomUUID()}`;

type Agent = ReturnType<typeof request.agent>;

/** Adds items to the cart and checks out, returning the PENDING order id. */
export async function placeOrder(agent: Agent, items: { productId: number; quantity: number }[]) {
  for (const item of items) {
    const res = await agent.post("/api/cart/items").send(item);
    if (res.status !== 201) throw new Error(`add to cart failed: ${res.status} ${JSON.stringify(res.body)}`);
  }
  const res = await agent.post("/api/orders").set("Idempotency-Key", newKey());
  if (res.status !== 201) throw new Error(`checkout failed: ${res.status} ${JSON.stringify(res.body)}`);
  return res.body.order.id as number;
}

export async function stockOf(productId: number) {
  return (await prisma.product.findUniqueOrThrow({ where: { id: productId } })).stock;
}
