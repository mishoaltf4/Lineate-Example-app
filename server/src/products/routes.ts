import { Router } from "express";
import { z } from "zod";
import { prisma } from "../db.ts";
import { notFound } from "../errors.ts";

const idParam = z.object({ id: z.coerce.number().int().positive() });
const listQuery = z.object({ search: z.string().trim().max(100).optional() });

const productFields = {
  id: true,
  name: true,
  description: true,
  imageUrl: true,
  priceCents: true,
  stock: true,
} as const;

export const productsRouter = Router();

// Public: guests can browse the catalog.
productsRouter.get("/", async (req, res) => {
  const { search } = listQuery.parse(req.query);
  const products = await prisma.product.findMany({
    where: search ? { name: { contains: search, mode: "insensitive" } } : undefined,
    select: productFields,
    orderBy: { id: "asc" },
  });
  res.json({ products });
});

productsRouter.get("/:id", async (req, res) => {
  const { id } = idParam.parse(req.params);
  const product = await prisma.product.findUnique({ where: { id }, select: productFields });
  if (!product) throw notFound("Product");
  res.json({ product });
});
