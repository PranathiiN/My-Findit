import type { NextFunction, Request, Response } from "express";
import type { Role } from "@prisma/client";
import { prisma } from "../config/prisma.js";
import { env } from "../config/env.js";
import { hashSessionToken } from "../utils/session-token.js";
import { HttpError } from "../utils/http-error.js";

export async function requireAuth(req: Request, _res: Response, next: NextFunction) {
  try {
    const token = req.cookies?.[env.SESSION_COOKIE_NAME];
    if (!token || typeof token !== "string") throw new HttpError(401, "AUTHENTICATION_REQUIRED", "Please sign in");
    const session = await prisma.session.findUnique({ where: { tokenHash: hashSessionToken(token) }, include: { user: true } });
    if (!session || session.expiresAt <= new Date()) {
      if (session) await prisma.session.delete({ where: { id: session.id } }).catch(() => undefined);
      throw new HttpError(401, "SESSION_EXPIRED", "Your session has expired. Please sign in again.");
    }
    if (!session.user.isActive) throw new HttpError(403, "ACCOUNT_DISABLED", "This account is disabled");
    const u = session.user;
    req.auth = { sessionId: session.id, user: { id: u.id, email: u.email, displayName: u.displayName, role: u.role, isActive: u.isActive } };
    next();
  } catch (error) {
    next(error);
  }
}

export const requireRole = (...roles: Role[]) => (req: Request, _res: Response, next: NextFunction) => {
  if (!req.auth) return next(new HttpError(401, "AUTHENTICATION_REQUIRED", "Please sign in"));
  if (!roles.includes(req.auth.user.role)) return next(new HttpError(403, "FORBIDDEN", "You do not have permission to perform this action"));
  next();
};

export const requireAdmin = requireRole("ADMIN", "SUPER_ADMIN");
export const requireSuperAdmin = requireRole("SUPER_ADMIN");

export const isAdminRole = (role: Role | string) => role === "ADMIN" || role === "SUPER_ADMIN";
