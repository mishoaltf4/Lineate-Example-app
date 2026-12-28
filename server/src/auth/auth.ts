import type { NextFunction, Request, Response } from "express";
import jwt from "jsonwebtoken";
import { config } from "../config.ts";
import { HttpError } from "../errors.ts";
import type { Role } from "../generated/prisma/enums.ts";

export const AUTH_COOKIE = "token";
const TOKEN_TTL_SECONDS = 7 * 24 * 60 * 60;

export interface AuthUser {
  id: number;
  role: Role;
}

declare global {
  namespace Express {
    interface Request {
      user?: AuthUser;
    }
  }
}

export function setAuthCookie(res: Response, user: AuthUser): void {
  const token = jwt.sign({ sub: String(user.id), role: user.role }, config.jwtSecret, {
    expiresIn: TOKEN_TTL_SECONDS,
  });
  res.cookie(AUTH_COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: config.isProduction,
    maxAge: TOKEN_TTL_SECONDS * 1000,
    path: "/",
  });
}

export function clearAuthCookie(res: Response): void {
  res.clearCookie(AUTH_COOKIE, { path: "/" });
}

function readUser(req: Request): AuthUser | undefined {
  const token = req.cookies?.[AUTH_COOKIE];
  if (typeof token !== "string") return undefined;
  try {
    const payload = jwt.verify(token, config.jwtSecret) as jwt.JwtPayload;
    const id = Number(payload.sub);
    if (!Number.isInteger(id)) return undefined;
    return { id, role: payload.role as Role };
  } catch {
    return undefined;
  }
}

export function requireAuth(req: Request, _res: Response, next: NextFunction): void {
  const user = readUser(req);
  if (!user) return next(new HttpError(401, "UNAUTHENTICATED", "Please sign in to continue"));
  req.user = user;
  next();
}

export function requireAdmin(req: Request, res: Response, next: NextFunction): void {
  requireAuth(req, res, (err?: unknown) => {
    if (err) return next(err);
    if (req.user?.role !== "ADMIN") return next(new HttpError(403, "FORBIDDEN", "Admin only"));
    next();
  });
}

/** The signed-in user's id; only call after requireAuth. */
export function userId(req: Request): number {
  if (!req.user) throw new HttpError(401, "UNAUTHENTICATED", "Please sign in to continue");
  return req.user.id;
}
