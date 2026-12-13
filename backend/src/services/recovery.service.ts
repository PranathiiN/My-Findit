import type { Prisma } from "@prisma/client";
import type { z } from "zod";
import { prisma } from "../config/prisma.js";
import { HttpError } from "../utils/http-error.js";
import { claimRef, paginate, paged, recoveryRef, reportRef } from "../utils/http.js";
import { isAdminRole } from "../utils/roles.js";
import { officeDateRange } from "../utils/dates.js";
import { audit } from "./audit.service.js";
import { notify, NotificationType } from "./notification.service.js";
import { ACTIVE_CLAIM_STATUSES, lockReport } from "./claim.service.js";
import { enqueueMatching } from "./matching/match.service.js";
import type { handoverSchema, listRecoveriesQuery } from "../validators/claim.validators.js";

type Viewer = { id: string; role: string };

const recoveryInclude = {
  foundReport: { include: { category: true, location: true, creator: { select: { id: true, displayName: true, email: true } } } },
  lostReport: { select: { id: true, refNo: true, name: true, status: true } },
  claim: { select: { id: true, refNo: true, status: true, decidedAt: true, createdAt: true, explanation: false } },
  recipient: { select: { id: true, displayName: true, email: true, department: true } },
  verifier: { select: { id: true, displayName: true, email: true } },
} satisfies Prisma.RecoveryRecordInclude;
type RecoveryRow = Prisma.RecoveryRecordGetPayload<{ include: typeof recoveryInclude }>;

function serialize(r: RecoveryRow) {
  return {
    id: r.id, ref: recoveryRef(r.refNo), handedOverAt: r.handedOverAt, recipientName: r.recipientName, notes: r.notes, createdAt: r.createdAt,
    foundReport: { id: r.foundReport.id, ref: reportRef("FOUND", r.foundReport.refNo), name: r.foundReport.name, status: r.foundReport.status, category: r.foundReport.category.name, location: r.foundReport.location.name, eventDate: r.foundReport.eventDate.toISOString().slice(0, 10), creator: r.foundReport.creator, createdAt: r.foundReport.createdAt },
    lostReport: r.lostReport ? { id: r.lostReport.id, ref: reportRef("LOST", r.lostReport.refNo), name: r.lostReport.name, status: r.lostReport.status } : null,
    claim: { id: r.claim.id, ref: claimRef(r.claim.refNo), status: r.claim.status, decidedAt: r.claim.decidedAt, createdAt: r.claim.createdAt },
    recipient: r.recipient,
    verifier: r.verifier,
  };
}

/**
 * FR-ADMIN-04/05: record the physical handover. In one transaction: create the recovery record,
 * complete the claim, mark the found item RETURNED, resolve the linked lost report, close competing
 * claims, notify and audit. The row lock + unique constraints make double completion impossible.
 */
export async function recordHandover(admin: Viewer, input: z.infer<typeof handoverSchema>, ip?: string) {
  const handedOverAt = new Date(input.handedOverAt);
  if (handedOverAt.getTime() > Date.now() + 5 * 60_000) throw new HttpError(400, "VALIDATION_ERROR", "Request validation failed", { handedOverAt: ["Handover time cannot be in the future"] });

  const recordId = await prisma.$transaction(async (tx) => {
    const claim = await tx.claim.findUnique({ where: { id: input.claimId } });
    if (!claim) throw new HttpError(404, "NOT_FOUND", "Claim not found");
    await lockReport(tx, claim.foundReportId);
    const fresh = await tx.claim.findUniqueOrThrow({ where: { id: claim.id }, include: { foundReport: true, claimant: true } });
    if (fresh.status !== "APPROVED") throw new HttpError(409, "CLAIM_NOT_APPROVED", "Only an approved claim can complete a handover");
    if (fresh.foundReport.status === "RETURNED") throw new HttpError(409, "ALREADY_RETURNED", "This item has already been returned");
    // Date-time pickers have minute precision – compare against the claim time truncated to the minute.
    const claimMinute = new Date(Math.floor(fresh.createdAt.getTime() / 60_000) * 60_000);
    if (handedOverAt < claimMinute) throw new HttpError(400, "VALIDATION_ERROR", "Request validation failed", { handedOverAt: ["Handover cannot be before the claim was submitted"] });

    const lostReportId = input.lostReportId ?? fresh.lostReportId ?? null;
    if (lostReportId) {
      const lost = await tx.itemReport.findUnique({ where: { id: lostReportId } });
      if (!lost || lost.type !== "LOST" || lost.creatorId !== fresh.claimantId) throw new HttpError(400, "VALIDATION_ERROR", "Request validation failed", { lostReportId: ["Must be a lost report created by the claimant"] });
    }

    const record = await tx.recoveryRecord.create({
      data: { foundReportId: fresh.foundReportId, claimId: fresh.id, lostReportId, recipientId: fresh.claimantId, recipientName: input.recipientName, verifierId: admin.id, handedOverAt, notes: input.notes ?? null },
    });
    await tx.claim.update({ where: { id: fresh.id }, data: { status: "COMPLETED", lostReportId } });
    await tx.itemReport.update({ where: { id: fresh.foundReportId }, data: { status: "RETURNED" } });
    if (lostReportId) await tx.itemReport.update({ where: { id: lostReportId }, data: { status: "RESOLVED" } });

    // OQ-05 default: competing claims stay open until handover, then are closed automatically.
    const competing = await tx.claim.findMany({ where: { foundReportId: fresh.foundReportId, id: { not: fresh.id }, status: { in: ACTIVE_CLAIM_STATUSES } } });
    const autoReason = "The item was returned to another claimant after ownership verification.";
    for (const other of competing) {
      await tx.claim.update({ where: { id: other.id }, data: { status: "REJECTED", decidedAt: new Date(), reviewerId: admin.id, decisionReason: autoReason } });
      await audit({ actorId: admin.id, action: "CLAIM_REJECTED", targetType: "Claim", targetId: other.id, before: { status: other.status }, after: { status: "REJECTED", reason: autoReason, automatic: true }, ipAddress: ip }, tx);
      await notify({ userId: other.claimantId, type: NotificationType.CLAIM_REJECTED, title: "Your claim was not approved", message: `${claimRef(other.refNo)} for "${fresh.foundReport.name}" was closed. Reason: ${autoReason}`, entityType: "CLAIM", entityId: other.id }, tx);
    }

    await audit({ actorId: admin.id, action: "RECOVERY_RECORDED", targetType: "RecoveryRecord", targetId: record.id, after: { claimId: fresh.id, foundReportId: fresh.foundReportId, lostReportId, recipientName: input.recipientName, handedOverAt, competingClaimsClosed: competing.length }, ipAddress: ip }, tx);
    await audit({ actorId: admin.id, action: "CLAIM_COMPLETED", targetType: "Claim", targetId: fresh.id, before: { status: "APPROVED" }, after: { status: "COMPLETED" }, ipAddress: ip }, tx);
    await audit({ actorId: admin.id, action: "REPORT_STATUS_CHANGED", targetType: "ItemReport", targetId: fresh.foundReportId, before: { status: fresh.foundReport.status }, after: { status: "RETURNED", via: "handover" }, ipAddress: ip }, tx);

    await notify({ userId: fresh.claimantId, type: NotificationType.ITEM_HANDED_OVER, title: "Item handed over", message: `"${fresh.foundReport.name}" was handed over to ${input.recipientName}. Your claim ${claimRef(fresh.refNo)} is now completed.`, entityType: "CLAIM", entityId: fresh.id }, tx);
    if (fresh.foundReport.creatorId !== fresh.claimantId) {
      await notify({ userId: fresh.foundReport.creatorId, type: NotificationType.ITEM_RETURNED, title: "An item you found was returned", message: `Thanks to your report, "${fresh.foundReport.name}" (${reportRef("FOUND", fresh.foundReport.refNo)}) has been returned to its owner.`, entityType: "REPORT", entityId: fresh.foundReportId }, tx);
    }
    await enqueueMatching(fresh.foundReportId, tx);
    if (lostReportId) await enqueueMatching(lostReportId, tx);
    return record.id;
  });
  return getRecovery(recordId);
}

export async function getRecovery(id: string) {
  const r = await prisma.recoveryRecord.findUnique({ where: { id }, include: recoveryInclude });
  if (!r) throw new HttpError(404, "NOT_FOUND", "Recovery record not found");
  return serialize(r);
}

export async function listRecoveries(q: z.infer<typeof listRecoveriesQuery>) {
  const and: Prisma.RecoveryRecordWhereInput[] = [];
  if (q.q) and.push({ OR: [{ foundReport: { name: { contains: q.q, mode: "insensitive" } } }, { recipientName: { contains: q.q, mode: "insensitive" } }, { recipient: { displayName: { contains: q.q, mode: "insensitive" } } }] });
  // Dates are office-local calendar days (OFFICE_TIMEZONE), not UTC days.
  const handedOverAt = officeDateRange(q.dateFrom, q.dateTo);
  if (handedOverAt) and.push({ handedOverAt });
  const where = { AND: and };
  const [rows, total] = await prisma.$transaction([
    prisma.recoveryRecord.findMany({ where, include: recoveryInclude, orderBy: { handedOverAt: "desc" }, ...paginate(q.page, q.pageSize) }),
    prisma.recoveryRecord.count({ where }),
  ]);
  return paged(rows.map(serialize), total, q.page, q.pageSize);
}

/** Approved claims awaiting physical handover. */
export async function listAwaitingHandover() {
  const claims = await prisma.claim.findMany({
    where: { status: "APPROVED" },
    orderBy: { decidedAt: "asc" },
    include: {
      foundReport: { include: { location: true, images: { where: { kind: "ITEM_IMAGE" }, select: { id: true }, take: 1 } } },
      lostReport: { select: { id: true, refNo: true, name: true } },
      claimant: { select: { id: true, displayName: true, email: true, department: true } },
      reviewer: { select: { id: true, displayName: true } },
    },
  });
  return claims.map((c) => ({
    id: c.id, ref: claimRef(c.refNo), decidedAt: c.decidedAt, decisionReason: c.decisionReason, claimant: c.claimant, reviewer: c.reviewer,
    foundReport: { id: c.foundReport.id, ref: reportRef("FOUND", c.foundReport.refNo), name: c.foundReport.name, location: c.foundReport.location.name, imageId: c.foundReport.images[0]?.id ?? null },
    lostReport: c.lostReport ? { id: c.lostReport.id, ref: reportRef("LOST", c.lostReport.refNo), name: c.lostReport.name } : null,
  }));
}

/** Employee-visible recovery summary (own claims / own found reports). */
export async function getRecoveryForViewer(viewer: Viewer, id: string) {
  const r = await prisma.recoveryRecord.findUnique({ where: { id }, include: recoveryInclude });
  if (!r) throw new HttpError(404, "NOT_FOUND", "Recovery record not found");
  const admin = isAdminRole(viewer.role);
  if (!admin && r.recipientId !== viewer.id && r.foundReport.creatorId !== viewer.id) throw new HttpError(404, "NOT_FOUND", "Recovery record not found");
  const s = serialize(r);
  return admin ? s : { ...s, verifier: { id: s.verifier.id, displayName: s.verifier.displayName }, recipient: { id: s.recipient.id, displayName: s.recipient.displayName }, notes: r.recipientId === viewer.id ? s.notes : null };
}
