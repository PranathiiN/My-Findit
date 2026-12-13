import argon2 from "argon2";
import type { Prisma, Role } from "@prisma/client";
import { prisma } from "../config/prisma.js";
import { HttpError } from "../utils/http-error.js";
import { paginate, paged } from "../utils/http.js";
import { isAdminRole } from "../utils/roles.js";
import { audit, diff, pick } from "./audit.service.js";

type Viewer = { id: string; role: Role | string; sessionId?: string };

const publicFields = { id: true, email: true, displayName: true, department: true, phone: true, role: true, isActive: true, notifyMatches: true, notifyClaims: true, emailNotifications: true, lastLoginAt: true, createdAt: true, updatedAt: true } satisfies Prisma.UserSelect;

// ---------------------------------------------------------------- profile (self-service)

export async function getProfile(userId: string) {
  return prisma.user.findUniqueOrThrow({ where: { id: userId }, select: publicFields });
}

export async function updateProfile(userId: string, input: { displayName?: string; department?: string | null; phone?: string | null }, ip?: string) {
  const before = await prisma.user.findUniqueOrThrow({ where: { id: userId }, select: publicFields });
  const after = await prisma.user.update({ where: { id: userId }, data: input, select: publicFields });
  const d = diff(pick(before, ["displayName", "department", "phone"]), pick(after, ["displayName", "department", "phone"]));
  if (d.changed) await audit({ actorId: userId, action: "PROFILE_UPDATED", targetType: "User", targetId: userId, before: d.before, after: d.after, ipAddress: ip });
  return after;
}

export async function updatePreferences(userId: string, input: { notifyMatches?: boolean; notifyClaims?: boolean; emailNotifications?: boolean }) {
  return prisma.user.update({ where: { id: userId }, data: input, select: publicFields });
}

export async function changePassword(viewer: Viewer, currentPassword: string, newPassword: string, ip?: string) {
  const user = await prisma.user.findUniqueOrThrow({ where: { id: viewer.id } });
  if (!(await argon2.verify(user.passwordHash, currentPassword))) {
    await audit({ actorId: viewer.id, action: "PASSWORD_CHANGE_FAILED", targetType: "User", targetId: viewer.id, outcome: "DENIED", ipAddress: ip });
    throw new HttpError(400, "VALIDATION_ERROR", "Request validation failed", { currentPassword: ["Current password is incorrect"] });
  }
  if (currentPassword === newPassword) throw new HttpError(400, "VALIDATION_ERROR", "Request validation failed", { newPassword: ["New password must be different"] });
  const passwordHash = await argon2.hash(newPassword, { type: argon2.argon2id });
  await prisma.$transaction([
    prisma.user.update({ where: { id: viewer.id }, data: { passwordHash } }),
    // Sign out all other sessions after a password change.
    prisma.session.deleteMany({ where: { userId: viewer.id, ...(viewer.sessionId ? { id: { not: viewer.sessionId } } : {}) } }),
  ]);
  await audit({ actorId: viewer.id, action: "PASSWORD_CHANGED", targetType: "User", targetId: viewer.id, ipAddress: ip });
}

// ---------------------------------------------------------------- administration

export async function listUsers(q: { page: number; pageSize: number; q?: string; role?: Role; status?: "active" | "disabled" }) {
  const where: Prisma.UserWhereInput = {
    ...(q.role ? { role: q.role } : {}),
    ...(q.status ? { isActive: q.status === "active" } : {}),
    ...(q.q ? { OR: [{ displayName: { contains: q.q, mode: "insensitive" } }, { email: { contains: q.q, mode: "insensitive" } }, { department: { contains: q.q, mode: "insensitive" } }] } : {}),
  };
  const [rows, total] = await prisma.$transaction([
    prisma.user.findMany({ where, select: { ...publicFields, _count: { select: { reports: true, claims: true } } }, orderBy: [{ createdAt: "desc" }], ...paginate(q.page, q.pageSize) }),
    prisma.user.count({ where }),
  ]);
  return paged(rows, total, q.page, q.pageSize);
}

export async function getUser(id: string) {
  const user = await prisma.user.findUnique({ where: { id }, select: publicFields });
  if (!user) throw new HttpError(404, "NOT_FOUND", "User not found");
  const [lost, found, claims, activeSessions, history] = await Promise.all([
    prisma.itemReport.count({ where: { creatorId: id, type: "LOST" } }),
    prisma.itemReport.count({ where: { creatorId: id, type: "FOUND" } }),
    prisma.claim.groupBy({ by: ["status"], where: { claimantId: id }, _count: { _all: true } }),
    prisma.session.count({ where: { userId: id, expiresAt: { gt: new Date() } } }),
    prisma.auditLog.findMany({ where: { OR: [{ targetType: "User", targetId: id }, { actorId: id }] }, orderBy: { createdAt: "desc" }, take: 20, include: { actor: { select: { id: true, displayName: true } } } }),
  ]);
  return { ...user, stats: { lostReports: lost, foundReports: found, claims: Object.fromEntries(claims.map((c) => [c.status, c._count._all])), activeSessions }, history };
}

const isElevated = (role: Role) => isAdminRole(role);

async function assertNotLastSuperAdmin(userId: string) {
  const target = await prisma.user.findUniqueOrThrow({ where: { id: userId } });
  if (target.role !== "SUPER_ADMIN" || !target.isActive) return;
  const others = await prisma.user.count({ where: { role: "SUPER_ADMIN", isActive: true, id: { not: userId } } });
  if (others === 0) throw new HttpError(409, "LAST_SUPER_ADMIN", "At least one active Super Admin must remain");
}

/** Admins may manage Employees; only Super Admins may manage Admin / Super Admin accounts. */
function assertCanManage(actor: Viewer, target: { id: string; role: Role }) {
  if (actor.id === target.id) throw new HttpError(409, "SELF_MODIFICATION", "You cannot change your own account status or role here");
  if (isElevated(target.role) && actor.role !== "SUPER_ADMIN") throw new HttpError(403, "FORBIDDEN", "Only a Super Admin can manage administrator accounts");
}

export async function setUserStatus(actor: Viewer, id: string, isActive: boolean, reason: string | undefined, ip?: string) {
  const target = await prisma.user.findUnique({ where: { id } });
  if (!target) throw new HttpError(404, "NOT_FOUND", "User not found");
  assertCanManage(actor, target);
  if (!isActive) await assertNotLastSuperAdmin(id);
  await prisma.$transaction(async (tx) => {
    await tx.user.update({ where: { id }, data: { isActive } });
    if (!isActive) await tx.session.deleteMany({ where: { userId: id } }); // FR-AUTH-07: disabled accounts are signed out immediately
    await audit({ actorId: actor.id, action: isActive ? "USER_ACTIVATED" : "USER_DEACTIVATED", targetType: "User", targetId: id, before: { isActive: target.isActive }, after: { isActive, reason }, ipAddress: ip }, tx);
  });
  return getUser(id);
}

export async function setUserRole(actor: Viewer, id: string, role: Role, reason: string | undefined, ip?: string) {
  if (actor.role !== "SUPER_ADMIN") throw new HttpError(403, "FORBIDDEN", "Only a Super Admin can change roles");
  const target = await prisma.user.findUnique({ where: { id } });
  if (!target) throw new HttpError(404, "NOT_FOUND", "User not found");
  assertCanManage(actor, target);
  if (target.role === role) return getUser(id);
  if (target.role === "SUPER_ADMIN") await assertNotLastSuperAdmin(id);
  await prisma.$transaction(async (tx) => {
    await tx.user.update({ where: { id }, data: { role } });
    await tx.session.deleteMany({ where: { userId: id } }); // force re-authentication with the new role
    await audit({ actorId: actor.id, action: "USER_ROLE_CHANGED", targetType: "User", targetId: id, before: { role: target.role }, after: { role, reason }, ipAddress: ip }, tx);
  });
  return getUser(id);
}

export async function adminUpdateUser(actor: Viewer, id: string, input: { displayName?: string; department?: string | null; phone?: string | null }, ip?: string) {
  const target = await prisma.user.findUnique({ where: { id } });
  if (!target) throw new HttpError(404, "NOT_FOUND", "User not found");
  if (target.id !== actor.id && isElevated(target.role) && actor.role !== "SUPER_ADMIN") throw new HttpError(403, "FORBIDDEN", "Only a Super Admin can edit administrator accounts");
  const updated = await prisma.user.update({ where: { id }, data: input });
  const d = diff(pick(target, ["displayName", "department", "phone"]), pick(updated, ["displayName", "department", "phone"]));
  if (d.changed) await audit({ actorId: actor.id, action: "USER_UPDATED", targetType: "User", targetId: id, before: d.before, after: d.after, ipAddress: ip });
  return getUser(id);
}

export async function revokeUserSessions(actor: Viewer, id: string, ip?: string) {
  const target = await prisma.user.findUnique({ where: { id } });
  if (!target) throw new HttpError(404, "NOT_FOUND", "User not found");
  assertCanManage(actor, target);
  const r = await prisma.session.deleteMany({ where: { userId: id } });
  await audit({ actorId: actor.id, action: "USER_SESSIONS_REVOKED", targetType: "User", targetId: id, after: { sessions: r.count }, ipAddress: ip });
  return { revoked: r.count };
}
