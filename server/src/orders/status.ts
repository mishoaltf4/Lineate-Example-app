import type { OrderStatus } from "../generated/prisma/enums.ts";
import { HttpError } from "../errors.ts";

/**
 * Allowed order status changes.
 *   PENDING   -> PAID (payment takes the stock) | CANCELLED (no stock change)
 *   PAID      -> SHIPPED | CANCELLED (stock is put back)
 *   SHIPPED   -> DELIVERED
 *   DELIVERED, CANCELLED are final.
 */
export const transitions: Record<OrderStatus, readonly OrderStatus[]> = {
  PENDING: ["PAID", "CANCELLED"],
  PAID: ["SHIPPED", "CANCELLED"],
  SHIPPED: ["DELIVERED"],
  DELIVERED: [],
  CANCELLED: [],
};

export function canTransition(from: OrderStatus, to: OrderStatus): boolean {
  return transitions[from].includes(to);
}

export function assertTransition(from: OrderStatus, to: OrderStatus): void {
  if (canTransition(from, to)) return;
  const message =
    from === to ? `Order is already ${from.toLowerCase()}` : `An order that is ${from} cannot become ${to}`;
  throw new HttpError(409, "INVALID_STATUS_TRANSITION", message, { from, to });
}
