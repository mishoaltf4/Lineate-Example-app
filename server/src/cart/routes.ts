import { Router } from "express";
import { z } from "zod";
import { requireAuth, userId } from "../auth/auth.ts";
import { addItem, clearCart, getCartView, removeItem, setQuantity } from "./service.ts";

// Only product ids and quantities are accepted. Any price the client might
// send is not part of the schema, so it is dropped before it reaches the service.
const quantity = z.number().int().positive();
const addSchema = z.object({ productId: z.number().int().positive(), quantity: quantity.default(1) });
const updateSchema = z.object({ quantity });
const productIdParam = z.object({ productId: z.coerce.number().int().positive() });

export const cartRouter = Router();
cartRouter.use(requireAuth);

cartRouter.get("/", async (req, res) => {
  res.json({ cart: await getCartView(userId(req)) });
});

cartRouter.post("/items", async (req, res) => {
  const { productId, quantity } = addSchema.parse(req.body);
  res.status(201).json({ cart: await addItem(userId(req), productId, quantity) });
});

cartRouter.patch("/items/:productId", async (req, res) => {
  const { productId } = productIdParam.parse(req.params);
  const { quantity } = updateSchema.parse(req.body);
  res.json({ cart: await setQuantity(userId(req), productId, quantity) });
});

cartRouter.delete("/items/:productId", async (req, res) => {
  const { productId } = productIdParam.parse(req.params);
  res.json({ cart: await removeItem(userId(req), productId) });
});

cartRouter.delete("/", async (req, res) => {
  res.json({ cart: await clearCart(userId(req)) });
});
