import { Router } from "express";
import { z } from "zod";
import { requireAdmin, requireAuth, userId } from "../auth/auth.ts";
import { HttpError } from "../errors.ts";
import { OrderStatus } from "../generated/prisma/enums.ts";
import { cancelOrder, createOrder, getOrder, listAllOrders, listOrders, payOrder, setFulfilmentStatus } from "./service.ts";

const idParam = z.object({ id: z.coerce.number().int().positive() });
const idempotencyKey = z
  .string()
  .trim()
  .min(8)
  .max(100)
  .regex(/^[A-Za-z0-9_-]+$/, "Use letters, digits, - or _");

export const ordersRouter = Router();
ordersRouter.use(requireAuth);

// Checkout: turns the cart into a PENDING order. The body is ignored on
// purpose: what is ordered and what it costs come from the database.
ordersRouter.post("/", async (req, res) => {
  const parsed = idempotencyKey.safeParse(req.get("Idempotency-Key"));
  if (!parsed.success) {
    throw new HttpError(400, "IDEMPOTENCY_KEY_REQUIRED", "Send a unique Idempotency-Key header (8-100 chars)");
  }
  const { order, replayed } = await createOrder(userId(req), parsed.data);
  res.status(replayed ? 200 : 201).json({ order, replayed });
});

ordersRouter.get("/", async (req, res) => {
  res.json({ orders: await listOrders(userId(req)) });
});

ordersRouter.get("/:id", async (req, res) => {
  const { id } = idParam.parse(req.params);
  res.json({ order: await getOrder(id, userId(req)) });
});

ordersRouter.post("/:id/pay", async (req, res) => {
  const { id } = idParam.parse(req.params);
  res.json({ order: await payOrder(userId(req), id) });
});

ordersRouter.post("/:id/cancel", async (req, res) => {
  const { id } = idParam.parse(req.params);
  res.json({ order: await cancelOrder(id, userId(req)) });
});

// ---------------------------------------------------------------------------

const statusBody = z.object({ status: z.enum(["SHIPPED", "DELIVERED", "CANCELLED"]) });
const statusQuery = z.object({ status: z.enum(OrderStatus).optional() });

export const adminRouter = Router();
adminRouter.use(requireAdmin);

adminRouter.get("/orders", async (req, res) => {
  const { status } = statusQuery.parse(req.query);
  res.json({ orders: await listAllOrders(status) });
});

adminRouter.patch("/orders/:id/status", async (req, res) => {
  const { id } = idParam.parse(req.params);
  const { status } = statusBody.parse(req.body);
  res.json({ order: await setFulfilmentStatus(id, status) });
});
