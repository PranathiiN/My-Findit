import argon2 from "argon2";
import type { Role } from "@prisma/client";
import { prisma } from "../config/prisma.js";
import { allowedEmailDomains, env } from "../config/env.js";
import { HttpError } from "../utils/http-error.js";
import { logger } from "../utils/logger.js";
import { createSessionToken, hashSessionToken } from "../utils/session-token.js";
import { audit } from "./audit.service.js";
import { clearLoginFailures, lockRemainingMs, recordLoginFailure } from "./login-throttle.service.js";

type PublicUser = { id: string; email: string; displayName: string; role: Role; isActive: boolean; department?: string | null };
const publicUser = (u: PublicUser): PublicUser => ({ id: u.id, email: u.email, displayName: u.displayName, role: u.role, isActive: u.isActive, department: u.department ?? null });

// Constant-time-ish defence against user enumeration: verify against a dummy hash when user is unknown.
let dummyHash: string | null = null;
async function getDummyHash() {
  dummyHash ??= await argon2.hash("not-a-real-password-#1", { type: argon2.argon2id });
  return dummyHash;
}

async function issueSession(userId: string) {
  const token = createSessionToken();
  const expiresAt = new Date(Date.now() + env.SESSION_TTL_DAYS * 86_400_000);
  await prisma.session.create({ data: { userId, tokenHash: hashSessionToken(token), expiresAt } });
  // Opportunistic cleanup of expired sessions.
  await prisma.session.deleteMany({ where: { userId, expiresAt: { lte: new Date() } } });
  return { token, expiresAt };
}

/** FR-AUTH-01/02: public registration ALWAYS creates an EMPLOYEE (role is never read from input). */
export async function register(input: { email: string; displayName: string; password: string; department?: string | null }, ip?: string) {
  if (allowedEmailDomains.length && !allowedEmailDomains.includes(input.email.split("@")[1])) {
    throw new HttpError(400, "VALIDATION_ERROR", "Request validation failed", { email: ["Use your work email address"] });
  }
  const existing = await prisma.user.findUnique({ where: { email: input.email } });
  if (existing) throw new HttpError(409, "EMAIL_ALREADY_REGISTERED", "An account with this email already exists");
  const passwordHash = await argon2.hash(input.password, { type: argon2.argon2id });
  const user = await prisma.user.create({ data: { email: input.email, displayName: input.displayName, department: input.department ?? null, passwordHash, role: "EMPLOYEE", lastLoginAt: new Date() } });
  await audit({ actorId: user.id, action: "USER_REGISTERED", targetType: "User", targetId: user.id, after: { email: user.email, role: user.role }, ipAddress: ip });
  const session = await issueSession(user.id);
  return { user: publicUser(user), ...session };
}

export async function login(input: { email: string; password: string }, ip?: string) {
  // Checked before the password and identical for unknown emails, so a lock reveals nothing.
  const wait = lockRemainingMs(input.email);
  if (wait) {
    const minutes = Math.ceil(wait / 60_000);
    throw new HttpError(429, "ACCOUNT_TEMPORARILY_LOCKED", `Too many failed sign-in attempts. Try again in ${minutes} minute${minutes === 1 ? "" : "s"}.`, { retryAfterSeconds: Math.ceil(wait / 1000) });
  }
  const user = await prisma.user.findUnique({ where: { email: input.email } });
  const valid = user ? await argon2.verify(user.passwordHash, input.password) : await argon2.verify(await getDummyHash(), input.password).then(() => false);
  if (!user || !valid) {
    logger.security("login_failed", { ip });
    const locked = recordLoginFailure(input.email);
    if (locked) logger.security("login_locked", { ip, minutes: env.LOGIN_LOCK_MINUTES });
    if (user) await audit({ actorId: user.id, action: "LOGIN_FAILED", targetType: "User", targetId: user.id, outcome: "DENIED", ipAddress: ip });
    if (user && locked) await audit({ actorId: user.id, action: "LOGIN_LOCKED", targetType: "User", targetId: user.id, outcome: "DENIED", after: { minutes: env.LOGIN_LOCK_MINUTES }, ipAddress: ip });
    throw new HttpError(401, "INVALID_CREDENTIALS", "Email or password is incorrect");
  }
  if (!user.isActive) {
    await audit({ actorId: user.id, action: "LOGIN_BLOCKED_DISABLED", targetType: "User", targetId: user.id, outcome: "DENIED", ipAddress: ip });
    throw new HttpError(403, "ACCOUNT_DISABLED", "This account is disabled. Contact an administrator.");
  }
  clearLoginFailures(input.email);
  await prisma.user.update({ where: { id: user.id }, data: { lastLoginAt: new Date() } });
  const session = await issueSession(user.id);
  return { user: publicUser(user), ...session };
}

export async function requestPasswordReset(email: string, ip?: string) {
  const user = await prisma.user.findUnique({ where: { email } });
  if (!user || !user.isActive) return {};
  await prisma.passwordResetToken.deleteMany({ where: { userId: user.id } });
  const token = createSessionToken();
  const expiresAt = new Date(Date.now() + env.PASSWORD_RESET_TTL_MINUTES * 60_000);
  await prisma.passwordResetToken.create({ data: { userId: user.id, tokenHash: hashSessionToken(token), expiresAt } });
  await audit({ actorId: user.id, action: "PASSWORD_RESET_REQUESTED", targetType: "User", targetId: user.id, ipAddress: ip });
  // OQ-02: no email delivery in the initial release. The token is only exposed in development.
  return env.NODE_ENV === "production" ? {} : { developmentResetToken: token, expiresAt };
}

export async function resetPassword(input: { token: string; password: string }, ip?: string) {
  const record = await prisma.passwordResetToken.findUnique({ where: { tokenHash: hashSessionToken(input.token) } });
  if (!record || record.usedAt || record.expiresAt <= new Date()) throw new HttpError(400, "INVALID_OR_EXPIRED_RESET_TOKEN", "Reset token is invalid or expired");
  const passwordHash = await argon2.hash(input.password, { type: argon2.argon2id });
  await prisma.$transaction([
    prisma.user.update({ where: { id: record.userId }, data: { passwordHash } }),
    prisma.passwordResetToken.update({ where: { id: record.id }, data: { usedAt: new Date() } }),
    prisma.session.deleteMany({ where: { userId: record.userId } }),
  ]);
  const owner = await prisma.user.findUnique({ where: { id: record.userId }, select: { email: true } });
  if (owner) clearLoginFailures(owner.email);
  await audit({ actorId: record.userId, action: "PASSWORD_RESET_COMPLETED", targetType: "User", targetId: record.userId, ipAddress: ip });
}

/** Delete the session behind a cookie token, if any (works for expired sessions too). */
export async function logoutToken(token: string) {
  await prisma.session.deleteMany({ where: { tokenHash: hashSessionToken(token) } });
}
export async function logoutAll(userId: string) {
  await prisma.session.deleteMany({ where: { userId } });
}
