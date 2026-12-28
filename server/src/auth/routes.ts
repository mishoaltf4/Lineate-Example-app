import bcrypt from "bcryptjs";
import { Router } from "express";
import { z } from "zod";
import { prisma } from "../db.ts";
import { HttpError, isUniqueViolation } from "../errors.ts";
import { clearAuthCookie, requireAuth, setAuthCookie, userId } from "./auth.ts";

const registerSchema = z.object({
  email: z.email().max(254).transform((e) => e.trim().toLowerCase()),
  password: z.string().min(8, "Password must be at least 8 characters").max(128),
  name: z.string().trim().min(1, "Name is required").max(100),
});

const loginSchema = z.object({
  email: z.string().transform((e) => e.trim().toLowerCase()),
  password: z.string().min(1),
});

const publicUser = { id: true, email: true, name: true, role: true } as const;

export const authRouter = Router();

authRouter.post("/register", async (req, res) => {
  const { email, password, name } = registerSchema.parse(req.body);
  const passwordHash = await bcrypt.hash(password, 10);
  try {
    const user = await prisma.user.create({
      data: { email, name, passwordHash, cart: { create: {} } },
      select: publicUser,
    });
    setAuthCookie(res, user);
    res.status(201).json({ user });
  } catch (err) {
    if (isUniqueViolation(err)) {
      throw new HttpError(409, "EMAIL_TAKEN", "An account with this email already exists");
    }
    throw err;
  }
});

authRouter.post("/login", async (req, res) => {
  const { email, password } = loginSchema.parse(req.body);
  const user = await prisma.user.findUnique({ where: { email } });
  if (!user || !(await bcrypt.compare(password, user.passwordHash))) {
    throw new HttpError(401, "INVALID_CREDENTIALS", "Wrong email or password");
  }
  setAuthCookie(res, user);
  res.json({ user: { id: user.id, email: user.email, name: user.name, role: user.role } });
});

authRouter.post("/logout", (_req, res) => {
  clearAuthCookie(res);
  res.status(204).end();
});

authRouter.get("/me", requireAuth, async (req, res) => {
  const user = await prisma.user.findUnique({ where: { id: userId(req) }, select: publicUser });
  if (!user) {
    clearAuthCookie(res);
    throw new HttpError(401, "UNAUTHENTICATED", "Please sign in to continue");
  }
  res.json({ user });
});
