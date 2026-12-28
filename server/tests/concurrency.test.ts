/**
 * Many buyers hitting the API at the same moment. These tests prove the row
 * locks in payOrder / cancelOrder work: stock never goes negative, is never
 * taken twice, and no request deadlocks.
 */
import { beforeEach, describe, expect, it } from "vitest";
import { createProduct, placeOrder, prisma, resetDb, signUp, stockOf } from "./helpers.ts";

beforeEach(resetDb);

describe("concurrent purchases", () => {
  it("20 buyers race for 5 items: exactly 5 succeed and stock ends at 0", async () => {
    const STOCK = 5;
    const BUYERS = 20;
    const p = await createProduct({ stock: STOCK });

    // Every buyer gets a PENDING order first (stock is only taken at payment).
    const buyers = await Promise.all(
      Array.from({ length: BUYERS }, async () => {
        const { agent } = await signUp();
        const orderId = await placeOrder(agent, [{ productId: p.id, quantity: 1 }]);
        return { agent, orderId };
      }),
    );

    // All pay at the same time.
    const results = await Promise.all(buyers.map((b) => b.agent.post(`/api/orders/${b.orderId}/pay`)));
    const statuses = results.map((r) => r.status);

    expect(statuses.filter((s) => s === 200)).toHaveLength(STOCK);
    expect(statuses.filter((s) => s === 409)).toHaveLength(BUYERS - STOCK);
    expect(statuses.filter((s) => s >= 500)).toHaveLength(0);
    expect(await stockOf(p.id)).toBe(0);
    expect(await prisma.order.count({ where: { status: "PAID" } })).toBe(STOCK);
    expect(await prisma.order.count({ where: { status: "PENDING" } })).toBe(BUYERS - STOCK);
  });

  it("buyers wanting different quantities never oversell", async () => {
    const p = await createProduct({ stock: 10 });
    const quantities = [4, 3, 3, 2, 2, 1, 5, 1];
    const buyers = await Promise.all(
      quantities.map(async (quantity) => {
        const { agent } = await signUp();
        return { agent, quantity, orderId: await placeOrder(agent, [{ productId: p.id, quantity }]) };
      }),
    );

    const results = await Promise.all(buyers.map((b) => b.agent.post(`/api/orders/${b.orderId}/pay`)));
    const sold = buyers.filter((_, i) => results[i]!.status === 200).reduce((n, b) => n + b.quantity, 0);

    expect(results.every((r) => r.status === 200 || r.status === 409)).toBe(true);
    expect(sold).toBeLessThanOrEqual(10);
    expect(await stockOf(p.id)).toBe(10 - sold);
  });

  it("paying the same order 5 times at once takes the stock only once", async () => {
    const { agent } = await signUp();
    const p = await createProduct({ stock: 10 });
    const orderId = await placeOrder(agent, [{ productId: p.id, quantity: 3 }]);

    const results = await Promise.all(Array.from({ length: 5 }, () => agent.post(`/api/orders/${orderId}/pay`)));
    expect(results.filter((r) => r.status === 200)).toHaveLength(1);
    expect(results.filter((r) => r.status === 409)).toHaveLength(4);
    expect(await stockOf(p.id)).toBe(7);
  });

  it("orders that share products lock in a fixed order and never deadlock", async () => {
    const x = await createProduct({ stock: 100 });
    const y = await createProduct({ stock: 100 });

    // Half the buyers add X then Y, the other half Y then X.
    const buyers = await Promise.all(
      Array.from({ length: 12 }, async (_, i) => {
        const { agent } = await signUp();
        const items =
          i % 2 === 0
            ? [{ productId: x.id, quantity: 1 }, { productId: y.id, quantity: 1 }]
            : [{ productId: y.id, quantity: 1 }, { productId: x.id, quantity: 1 }];
        return { agent, orderId: await placeOrder(agent, items) };
      }),
    );

    const results = await Promise.all(buyers.map((b) => b.agent.post(`/api/orders/${b.orderId}/pay`)));
    expect(results.map((r) => r.status)).toEqual(Array(12).fill(200));
    expect(await stockOf(x.id)).toBe(88);
    expect(await stockOf(y.id)).toBe(88);
  });

  it("paying and cancelling at the same time leaves stock consistent", async () => {
    const p = await createProduct({ stock: 20 });
    const paid = await Promise.all(
      Array.from({ length: 6 }, async () => {
        const { agent } = await signUp();
        const orderId = await placeOrder(agent, [{ productId: p.id, quantity: 2 }]);
        await agent.post(`/api/orders/${orderId}/pay`).expect(200);
        return { agent, orderId };
      }),
    );
    expect(await stockOf(p.id)).toBe(8);

    const fresh = await Promise.all(
      Array.from({ length: 4 }, async () => {
        const { agent } = await signUp();
        return { agent, orderId: await placeOrder(agent, [{ productId: p.id, quantity: 2 }]) };
      }),
    );

    // Cancel 3 paid orders (+6 stock) while 4 new orders pay (-8 stock).
    const results = await Promise.all([
      ...paid.slice(0, 3).map((b) => b.agent.post(`/api/orders/${b.orderId}/cancel`)),
      ...fresh.map((b) => b.agent.post(`/api/orders/${b.orderId}/pay`)),
    ]);
    expect(results.every((r) => r.status === 200)).toBe(true);
    expect(await stockOf(p.id)).toBe(8 + 6 - 8);
  });
});

describe("database guard", () => {
  it("the CHECK constraint rejects negative stock even if code tried it", async () => {
    const p = await createProduct({ stock: 1 });
    await expect(
      prisma.$executeRaw`UPDATE products SET stock = stock - 2 WHERE id = ${p.id}`,
    ).rejects.toThrow(/products_stock_non_negative|check constraint/i);
    expect(await stockOf(p.id)).toBe(1);
  });
});
