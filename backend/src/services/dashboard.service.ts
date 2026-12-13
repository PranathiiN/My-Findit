import type { Prisma } from "@prisma/client";
import { prisma } from "../config/prisma.js";
import { env } from "../config/env.js";
import { claimRef, reportRef } from "../utils/http.js";
import { isAdminRole } from "../utils/roles.js";
import { getAiStatus } from "./ai.service.js";
import { ACTIVE_MATCH, MATCHABLE } from "./matching/match.service.js";

const dayKey = (d: Date) => new Intl.DateTimeFormat("en-CA", { timeZone: env.OFFICE_TIMEZONE, year: "numeric", month: "2-digit", day: "2-digit" }).format(d);

function lastNDays(n: number) {
  const days: string[] = [];
  for (let i = n - 1; i >= 0; i--) days.push(dayKey(new Date(Date.now() - i * 86_400_000)));
  return days;
}

const activeMatchWhere: Prisma.ItemMatchWhereInput = {
  status: { in: ACTIVE_MATCH },
  lostReport: { status: { in: MATCHABLE.LOST } },
  foundReport: { status: { in: MATCHABLE.FOUND } },
};

/** FR-DASH-01..04 – everything is scoped to the signed-in employee except the anonymous org-wide trend. */
export async function employeeDashboard(userId: string) {
  const since = new Date(Date.now() - 7 * 86_400_000);
  const myMatchWhere: Prisma.ItemMatchWhereInput = { ...activeMatchWhere, OR: [{ lostReport: { creatorId: userId } }, { foundReport: { creatorId: userId } }] };
  const [lostActive, foundTotal, potentialMatches, pendingClaims, returnedFound, completedClaims, recentReports, notifications, matches] = await Promise.all([
    prisma.itemReport.count({ where: { creatorId: userId, type: "LOST", status: "OPEN" } }),
    prisma.itemReport.count({ where: { creatorId: userId, type: "FOUND", status: { notIn: ["WITHDRAWN"] } } }),
    prisma.itemMatch.count({ where: myMatchWhere }),
    prisma.claim.count({ where: { claimantId: userId, status: { in: ["PENDING", "UNDER_REVIEW", "APPROVED"] } } }),
    prisma.itemReport.count({ where: { creatorId: userId, type: "FOUND", status: "RETURNED" } }),
    prisma.claim.count({ where: { claimantId: userId, status: "COMPLETED" } }),
    prisma.itemReport.findMany({ where: { createdAt: { gte: since } }, select: { type: true, createdAt: true } }),
    prisma.notification.findMany({ where: { userId }, orderBy: { createdAt: "desc" }, take: 6 }),
    prisma.itemMatch.findMany({
      where: myMatchWhere, orderBy: [{ score: "desc" }, { createdAt: "desc" }], take: 5,
      include: { lostReport: { select: { id: true, name: true, refNo: true, creatorId: true } }, foundReport: { select: { id: true, name: true, refNo: true, creatorId: true, images: { where: { kind: "ITEM_IMAGE" }, select: { id: true }, take: 1 } } } },
    }),
  ]);
  const days = lastNDays(7);
  const trend = days.map((day) => ({
    day,
    lost: recentReports.filter((r) => r.type === "LOST" && dayKey(r.createdAt) === day).length,
    found: recentReports.filter((r) => r.type === "FOUND" && dayKey(r.createdAt) === day).length,
  }));
  return {
    cards: { lostActive, foundTotal, potentialMatches, pendingClaims, returned: returnedFound + completedClaims },
    trend,
    recentActivity: notifications,
    recentMatches: matches.map((m) => ({
      id: m.id, score: m.score, status: m.status, reasons: m.reasons.slice(0, 3),
      lostReport: { id: m.lostReport.id, ref: reportRef("LOST", m.lostReport.refNo), name: m.lostReport.name },
      foundReport: { id: m.foundReport.id, ref: reportRef("FOUND", m.foundReport.refNo), name: m.foundReport.name, imageId: m.foundReport.images[0]?.id ?? null },
      mySide: m.lostReport.creatorId === userId ? "LOST" : "FOUND",
    })),
  };
}

/** FR-ADMIN-01 / FR-ADMIN-09 – all figures come from database records. */
export async function adminDashboard() {
  const since = new Date(Date.now() - 14 * 86_400_000);
  const [lostTotal, foundTotal, statusGroups, pendingClaims, potentialMatches, returned, users, recentAudit, queue, created14, recoveries14, recoveryDurations, decisionDurations, flagged, awaitingHandover] = await Promise.all([
    prisma.itemReport.count({ where: { type: "LOST" } }),
    prisma.itemReport.count({ where: { type: "FOUND" } }),
    prisma.itemReport.groupBy({ by: ["type", "status"], _count: { _all: true } }),
    prisma.claim.count({ where: { status: { in: ["PENDING", "UNDER_REVIEW"] } } }),
    prisma.itemMatch.count({ where: activeMatchWhere }),
    prisma.itemReport.count({ where: { type: "FOUND", status: "RETURNED" } }),
    prisma.user.groupBy({ by: ["role", "isActive"], _count: { _all: true } }),
    prisma.auditLog.findMany({ orderBy: { createdAt: "desc" }, take: 8, include: { actor: { select: { id: true, displayName: true } } } }),
    prisma.claim.findMany({ where: { status: { in: ["PENDING", "UNDER_REVIEW"] } }, orderBy: { createdAt: "asc" }, take: 6, include: { foundReport: { select: { id: true, name: true, refNo: true } }, claimant: { select: { id: true, displayName: true } } } }),
    prisma.itemReport.findMany({ where: { createdAt: { gte: since } }, select: { type: true, createdAt: true } }),
    prisma.recoveryRecord.findMany({ where: { handedOverAt: { gte: since } }, select: { handedOverAt: true } }),
    prisma.recoveryRecord.findMany({ select: { handedOverAt: true, foundReport: { select: { createdAt: true } } }, orderBy: { handedOverAt: "desc" }, take: 500 }),
    prisma.claim.findMany({ where: { decidedAt: { not: null } }, select: { createdAt: true, decidedAt: true }, orderBy: { decidedAt: "desc" }, take: 500 }),
    prisma.itemReport.count({ where: { isFlagged: true } }),
    prisma.claim.count({ where: { status: "APPROVED" } }),
  ]);
  const count = (type: "LOST" | "FOUND", statuses: string[]) => statusGroups.filter((g) => g.type === type && statuses.includes(g.status)).reduce((s, g) => s + g._count._all, 0);
  const days = lastNDays(14);
  const avg = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null);
  return {
    cards: {
      lostTotal, foundTotal, pendingClaims, potentialMatches, returned,
      openReports: count("LOST", ["OPEN"]) + count("FOUND", ["OPEN", "UNDER_REVIEW"]),
      awaitingHandover, flagged,
    },
    statusBreakdown: [
      { key: "lostOpen", label: "Lost – open", value: count("LOST", ["OPEN"]) },
      { key: "foundOpen", label: "Found – open", value: count("FOUND", ["OPEN"]) },
      { key: "underReview", label: "Under review", value: count("FOUND", ["UNDER_REVIEW"]) },
      { key: "awaiting", label: "Awaiting handover", value: count("FOUND", ["AWAITING_HANDOVER"]) },
      { key: "returned", label: "Returned / resolved", value: count("FOUND", ["RETURNED"]) + count("LOST", ["RESOLVED"]) },
      { key: "closed", label: "Closed / withdrawn / archived", value: count("LOST", ["CLOSED", "WITHDRAWN", "ARCHIVED"]) + count("FOUND", ["CLOSED", "WITHDRAWN", "ARCHIVED"]) },
    ],
    trend: days.map((day) => ({
      day,
      lost: created14.filter((r) => r.type === "LOST" && dayKey(r.createdAt) === day).length,
      found: created14.filter((r) => r.type === "FOUND" && dayKey(r.createdAt) === day).length,
      returned: recoveries14.filter((r) => dayKey(r.handedOverAt) === day).length,
    })),
    kpis: {
      // Measured from found-report creation to recorded handover (definition pending management confirmation – PRD §15).
      avgHoursToRecovery: avg(recoveryDurations.map((r) => (r.handedOverAt.getTime() - r.foundReport.createdAt.getTime()) / 3_600_000)),
      avgHoursToClaimDecision: avg(decisionDurations.map((c) => (c.decidedAt!.getTime() - c.createdAt.getTime()) / 3_600_000)),
    },
    users: {
      total: users.reduce((s, u) => s + u._count._all, 0),
      active: users.filter((u) => u.isActive).reduce((s, u) => s + u._count._all, 0),
      admins: users.filter((u) => isAdminRole(u.role)).reduce((s, u) => s + u._count._all, 0),
    },
    recentActivity: recentAudit.map((a) => ({ id: a.id, action: a.action, targetType: a.targetType, targetId: a.targetId, createdAt: a.createdAt, actor: a.actor, outcome: a.outcome })),
    pendingQueue: queue.map((c) => ({ id: c.id, ref: claimRef(c.refNo), status: c.status, createdAt: c.createdAt, claimant: c.claimant, foundReport: { id: c.foundReport.id, ref: reportRef("FOUND", c.foundReport.refNo), name: c.foundReport.name } })),
    ai: await getAiStatus(),
  };
}
