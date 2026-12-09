import type { Prisma } from "@prisma/client";
import { prisma } from "../config/prisma.js";
import { HttpError } from "../utils/http-error.js";
import { paginate, paged } from "../utils/http.js";

type Tx = Prisma.TransactionClient | typeof prisma;

export const NotificationType = {
  MATCH_FOUND: "MATCH_FOUND",
  CLAIM_SUBMITTED: "CLAIM_SUBMITTED",
  CLAIM_RECEIVED: "CLAIM_RECEIVED",
  CLAIM_UNDER_REVIEW: "CLAIM_UNDER_REVIEW",
  CLAIM_APPROVED: "CLAIM_APPROVED",
  CLAIM_REJECTED: "CLAIM_REJECTED",
  CLAIM_MESSAGE: "CLAIM_MESSAGE",
  CLAIM_WITHDRAWN: "CLAIM_WITHDRAWN",
  ITEM_HANDED_OVER: "ITEM_HANDED_OVER",
  ITEM_RETURNED: "ITEM_RETURNED",
  REPORT_STATUS_CHANGED: "REPORT_STATUS_CHANGED",
} as const;
export type NotificationTypeValue = (typeof NotificationType)[keyof typeof NotificationType];

export type NotifyInput = {
  userId: string;
  type: NotificationTypeValue;
  title: string;
  message: string;
  entityType?: "REPORT" | "CLAIM" | "MATCH" | "RECOVERY";
  entityId?: string;
};

export async function notify(input: NotifyInput | NotifyInput[], tx: Tx = prisma) {
  const list = Array.isArray(input) ? input : [input];
  if (list.length === 0) return;
  await tx.notification.createMany({ data: list.map((n) => ({ ...n, entityType: n.entityType ?? null, entityId: n.entityId ?? null })) });
}

/** Notify every active Admin / Super Admin. */
export async function notifyAdmins(input: Omit<NotifyInput, "userId">, tx: Tx = prisma, excludeUserId?: string) {
  const admins = await tx.user.findMany({ where: { role: { in: ["ADMIN", "SUPER_ADMIN"] }, isActive: true, ...(excludeUserId ? { id: { not: excludeUserId } } : {}) }, select: { id: true } });
  await notify(admins.map((a) => ({ ...input, userId: a.id })), tx);
}

export async function listNotifications(userId: string, opts: { page: number; pageSize: number; unread?: boolean }) {
  const where: Prisma.NotificationWhereInput = { userId, ...(opts.unread ? { readAt: null } : {}) };
  const [items, total, unreadCount] = await prisma.$transaction([
    prisma.notification.findMany({ where, orderBy: { createdAt: "desc" }, ...paginate(opts.page, opts.pageSize) }),
    prisma.notification.count({ where }),
    prisma.notification.count({ where: { userId, readAt: null } }),
  ]);
  const result = paged(items, total, opts.page, opts.pageSize);
  return { ...result, meta: { ...result.meta, unreadCount } };
}

export const unreadCount = (userId: string) => prisma.notification.count({ where: { userId, readAt: null } });

export async function markRead(userId: string, id: string) {
  const n = await prisma.notification.findUnique({ where: { id } });
  if (!n || n.userId !== userId) throw new HttpError(404, "NOT_FOUND", "Notification not found");
  return prisma.notification.update({ where: { id }, data: { readAt: n.readAt ?? new Date() } });
}

export async function markUnread(userId: string, id: string) {
  const n = await prisma.notification.findUnique({ where: { id } });
  if (!n || n.userId !== userId) throw new HttpError(404, "NOT_FOUND", "Notification not found");
  return prisma.notification.update({ where: { id }, data: { readAt: null } });
}

export async function markAllRead(userId: string) {
  const r = await prisma.notification.updateMany({ where: { userId, readAt: null }, data: { readAt: new Date() } });
  return r.count;
}
