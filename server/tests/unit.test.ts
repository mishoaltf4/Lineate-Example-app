import { describe, expect, it } from "vitest";
import { rules } from "../src/config.ts";
import { canTransition } from "../src/orders/status.ts";
import { computeTotals } from "../src/pricing.ts";

describe("computeTotals", () => {
  it("is all zero for an empty cart", () => {
    expect(computeTotals([])).toEqual({ subtotalCents: 0, shippingCents: 0, totalCents: 0 });
  });

  it("adds flat shipping below the free-shipping threshold", () => {
    const t = computeTotals([
      { unitPriceCents: 1250, quantity: 2 },
      { unitPriceCents: 999, quantity: 1 },
    ]);
    expect(t.subtotalCents).toBe(3499);
    expect(t.shippingCents).toBe(rules.shippingFlatCents);
    expect(t.totalCents).toBe(3499 + rules.shippingFlatCents);
  });

  it("ships free at exactly the threshold", () => {
    const t = computeTotals([{ unitPriceCents: rules.freeShippingThresholdCents, quantity: 1 }]);
    expect(t.shippingCents).toBe(0);
    expect(t.totalCents).toBe(rules.freeShippingThresholdCents);
  });

  it("charges shipping one cent below the threshold", () => {
    const t = computeTotals([{ unitPriceCents: rules.freeShippingThresholdCents - 1, quantity: 1 }]);
    expect(t.shippingCents).toBe(rules.shippingFlatCents);
  });
});

describe("order status transitions", () => {
  it.each([
    ["PENDING", "PAID", true],
    ["PENDING", "CANCELLED", true],
    ["PENDING", "SHIPPED", false],
    ["PAID", "SHIPPED", true],
    ["PAID", "CANCELLED", true],
    ["PAID", "PAID", false],
    ["SHIPPED", "DELIVERED", true],
    ["SHIPPED", "CANCELLED", false],
    ["DELIVERED", "CANCELLED", false],
    ["CANCELLED", "PAID", false],
  ] as const)("%s -> %s allowed: %s", (from, to, allowed) => {
    expect(canTransition(from, to)).toBe(allowed);
  });
});
