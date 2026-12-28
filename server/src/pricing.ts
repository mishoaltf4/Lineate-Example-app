import { rules } from "./config.ts";

export interface PricedLine {
  unitPriceCents: number;
  quantity: number;
}

export interface Totals {
  subtotalCents: number;
  shippingCents: number;
  totalCents: number;
}

export function lineTotal(line: PricedLine): number {
  return line.unitPriceCents * line.quantity;
}

/**
 * The single place where money is calculated. Always fed with prices read
 * from the database, never with anything the client sent.
 */
export function computeTotals(lines: PricedLine[]): Totals {
  const subtotalCents = lines.reduce((sum, l) => sum + lineTotal(l), 0);
  const shippingCents =
    subtotalCents === 0 || subtotalCents >= rules.freeShippingThresholdCents ? 0 : rules.shippingFlatCents;
  return { subtotalCents, shippingCents, totalCents: subtotalCents + shippingCents };
}
