import type { ClaimStatus, Prisma } from "@prisma/client";
import type { z } from "zod";
import { prisma } from "../config/prisma.js";
import { env } from "../config/env.js";
import { HttpError } from "../utils/http-error.js";
import { claimRef, paginate, paged, reportRef } from "../utils/http.js";
import { isAdminRole } from "../utils/roles.js";
import { audit } from "./audit.service.js";
import { getSettings } from "./config.service.js";
import { notify, notifyAdmins, NotificationType } from "./notification.service.js";
import { removeStored, storeUploads } from "./storage.service.js";
import type { createClaimSchema, listClaimsQuery } from "../validators/claim.validators.js";

type Viewer = { id: string; role: string };
type Tx = Prisma.TransactionClient;
const isAdmin = (v: Viewer) => isAdminRole(v.role);

export const ACTIVE_CLAIM_STATUSES: ClaimStatus[] = ["PENDING", "UNDER_REVIEW", "APPROVED"];

/** Row-level lock on the found report – serialises concurrent claim decisions and recovery (PRD §13). */
export async function lockReport(tx: Tx, reportId: string) {
  await tx.$queryRaw`SELECT id FROM "ItemReport" WHERE id = ${reportId}::uuid FOR UPDATE`;
}

/** Recompute a found report's status from its claims. */
async function syncFoundStatus(tx: Tx, foundReportId: string) {
  const report = await tx.itemReport.findUniqueOrThrow({ where: { id: foundReportId } });
  if (!["OPEN", "UNDER_REVIEW", "AWAITING_HANDOVER"].includes(report.status)) return report.status;
  const claims = await tx.claim.findMany({ where: { foundReportId, status: { in: ACTIVE_CLAIM_STATUSES } }, select: { status: true } });
  const next = claims.some((c) => c.status === "APPROVED") ? "AWAITING_HANDOVER" : claims.length ? "UNDER_REVIEW" : "OPEN";
  if (next !== report.status) await tx.itemReport.update({ where: { id: foundReportId }, data: { status: next } });
  return next;
}

const claimInclude = {
  foundReport: { include: { category: true, location: true, creator: { select: { id: true, displayName: true } }, images: { where: { kind: "ITEM_IMAGE" as const }, select: { id: true }, orderBy: { createdAt: "asc" as const } } } },
  lostReport: { include: { category: true, location: true } },
  claimant: { select: { id: true, displayName: true, email: true, department: true, phone: true } },
  reviewer: { select: { id: true, displayName: true } },
  evidence: { select: { id: true, originalName: true, mimeType: true, sizeBytes: true, createdAt: true } },
  notes: { include: { author: { select: { id: true, displayName: true, role: true } } }, orderBy: { createdAt: "asc" as const } },
  recovery: { include: { verifier: { select: { id: true, displayName: true } } } },
} satisfies Prisma.ClaimInclude;
type ClaimRow = Prisma.ClaimGetPayload<{ include: typeof claimInclude }>;

function serializeClaim(c: ClaimRow, viewer: Viewer, extra: Record<string, unknown> = {}) {
  const admin = isAdmin(viewer);
  const f = c.foundReport;
  return {
    id: c.id, ref: claimRef(c.refNo), status: c.status,
    explanation: c.explanation, supportingInfo: c.supportingInfo,
    decisionReason: c.decisionReason, decidedAt: c.decidedAt, reviewStartedAt: c.reviewStartedAt, withdrawnAt: c.withdrawnAt,
    createdAt: c.createdAt, updatedAt: c.updatedAt,
    claimant: admin ? c.claimant : { id: c.claimant.id, displayName: c.claimant.displayName },
    reviewer: c.reviewer,
    foundReport: {
      id: f.id, ref: reportRef("FOUND", f.refNo), name: f.name, description: f.description, status: f.status, brand: f.brand, color: f.color,
      identifyingMarks: admin ? f.identifyingMarks : undefined,
      eventDate: f.eventDate.toISOString().slice(0, 10), approximateTime: f.approximateTime,
      category: f.category.name, location: f.location.name, creator: admin ? f.creator : undefined,
      imageIds: f.images.map((i) => i.id),
    },
    lostReport: c.lostReport ? { id: c.lostReport.id, ref: reportRef("LOST", c.lostReport.refNo), name: c.lostReport.name, status: c.lostReport.status, eventDate: c.lostReport.eventDate.toISOString().slice(0, 10), location: c.lostReport.location.name, category: c.lostReport.category.name, identifyingMarks: c.lostReport.identifyingMarks, description: c.lostReport.description } : null,
    evidence: c.evidence.map((e) => ({ ...e, url: `/api/files/${e.id}` })),
    notes: c.notes.filter((n) => admin || n.visibleToClaimant).map((n) => ({ id: n.id, body: n.body, visibleToClaimant: n.visibleToClaimant, createdAt: n.createdAt, author: { id: n.author.id, displayName: n.author.displayName, isStaff: isAdminRole(n.author.role) } })),
    recovery: c.recovery ? { id: c.recovery.id, handedOverAt: c.recovery.handedOverAt, recipientName: c.recovery.recipientName, verifier: c.recovery.verifier } : null,
    permissions: {
      canWithdraw: c.claimantId === viewer.id && ["PENDING", "UNDER_REVIEW"].includes(c.status),
      canAddEvidence: c.claimantId === viewer.id && ["PENDING", "UNDER_REVIEW"].includes(c.status),
      canMessage: (c.claimantId === viewer.id || admin) && ["PENDING", "UNDER_REVIEW", "APPROVED"].includes(c.status),
      canStartReview: admin && c.status === "PENDING",
      canApprove: admin && ["PENDING", "UNDER_REVIEW"].includes(c.status),
      canReject: admin && ["PENDING", "UNDER_REVIEW", "APPROVED"].includes(c.status),
      canHandover: admin && c.status === "APPROVED",
    },
    ...extra,
  };
}

async function loadClaim(id: string) {
  const c = await prisma.claim.findUnique({ where: { id }, include: claimInclude });
  if (!c) throw new HttpError(404, "NOT_FOUND", "Claim not found");
  return c;
}

async function getVisibleClaim(viewer: Viewer, id: string) {
  const c = await loadClaim(id);
  // Evidence privacy: only the claimant and authorised reviewers may see a claim (FR-CLAIM-02).
  if (c.claimantId !== viewer.id && !isAdmin(viewer)) throw new HttpError(404, "NOT_FOUND", "Claim not found");
  return c;
}

export async function getClaim(viewer: Viewer, id: string) {
  const c = await getVisibleClaim(viewer, id);
  let extra: Record<string, unknown> = {};
  if (isAdmin(viewer)) {
    const competing = await prisma.claim.findMany({
      where: { foundReportId: c.foundReportId, id: { not: c.id } },
      orderBy: { createdAt: "asc" },
      include: { claimant: { select: { id: true, displayName: true } } },
    });
    const match = c.lostReportId ? await prisma.itemMatch.findUnique({ where: { lostReportId_foundReportId: { lostReportId: c.lostReportId, foundReportId: c.foundReportId } }, select: { id: true, score: true, reasons: true, differences: true } }) : null;
    const history = await prisma.auditLog.findMany({ where: { targetType: "Claim", targetId: c.id }, orderBy: { createdAt: "asc" }, include: { actor: { select: { id: true, displayName: true } } } });
    extra = {
      competingClaims: competing.map((x) => ({ id: x.id, ref: claimRef(x.refNo), status: x.status, createdAt: x.createdAt, claimant: x.claimant })),
      hasConflict: competing.some((x) => ACTIVE_CLAIM_STATUSES.includes(x.status)) && ACTIVE_CLAIM_STATUSES.includes(c.status),
      match,
      history,
    };
  }
  return serializeClaim(c, viewer, extra);
}

// ---------------------------------------------------------------- employee actions

export async function createClaim(user: Viewer, input: z.infer<typeof createClaimSchema>, files: Express.Multer.File[] | undefined, ip?: string) {
  const settings = await getSettings();
  if ((files?.length ?? 0) > env.MAX_EVIDENCE_FILES) throw new HttpError(400, "TOO_MANY_FILES", `You can attach up to ${env.MAX_EVIDENCE_FILES} evidence files`);
  const stored = await storeUploads(files, "CLAIM_EVIDENCE");
  try {
    const claim = await prisma.$transaction(async (tx) => {
      await lockReport(tx, input.foundReportId);
      const found = await tx.itemReport.findUnique({ where: { id: input.foundReportId } });
      if (!found || found.type !== "FOUND") throw new HttpError(404, "NOT_FOUND", "Found item not found");
      if (!["OPEN", "UNDER_REVIEW"].includes(found.status)) throw new HttpError(409, "NOT_CLAIMABLE", "This item is not open for claims");
      if (found.creatorId === user.id && !settings.privacy.allowSelfClaim) throw new HttpError(409, "SELF_CLAIM_NOT_ALLOWED", "You cannot claim an item you reported as found");
      const duplicate = await tx.claim.findFirst({ where: { foundReportId: found.id, claimantId: user.id, status: { in: ACTIVE_CLAIM_STATUSES } } });
      if (duplicate) throw new HttpError(409, "DUPLICATE_CLAIM", "You already have an active claim for this item");
      if (input.lostReportId) {
        const lost = await tx.itemReport.findUnique({ where: { id: input.lostReportId } });
        if (!lost || lost.type !== "LOST" || lost.creatorId !== user.id) throw new HttpError(400, "VALIDATION_ERROR", "Request validation failed", { lostReportId: ["Select one of your own lost reports"] });
      }
      const created = await tx.claim.create({
        data: {
          foundReportId: found.id, claimantId: user.id, lostReportId: input.lostReportId ?? null,
          explanation: input.explanation, supportingInfo: input.supportingInfo ?? null,
          evidence: { create: stored.map((s) => ({ kind: "CLAIM_EVIDENCE" as const, uploaderId: user.id, storageName: s.storageName, originalName: s.originalName, mimeType: s.mimeType, sizeBytes: s.sizeBytes, sha256: s.sha256 })) },
        },
      });
      await syncFoundStatus(tx, found.id);
      if (input.lostReportId) {
        await tx.itemMatch.updateMany({ where: { lostReportId: input.lostReportId, foundReportId: found.id, status: { in: ["SUGGESTED", "VIEWED"] } }, data: { status: "CONFIRMED", reviewedAt: new Date(), reviewedById: user.id } });
      }
      const others = await tx.claim.count({ where: { foundReportId: found.id, status: { in: ACTIVE_CLAIM_STATUSES }, id: { not: created.id } } });
      await audit({ actorId: user.id, action: "CLAIM_SUBMITTED", targetType: "Claim", targetId: created.id, after: { foundReportId: found.id, lostReportId: input.lostReportId, evidenceCount: stored.length, competingClaims: others }, ipAddress: ip }, tx);
      await notifyAdmins({
        type: NotificationType.CLAIM_SUBMITTED,
        title: others ? "New claim requires review (conflicting claims)" : "New claim requires review",
        message: `${claimRef(created.refNo)} was submitted for "${found.name}" (${reportRef("FOUND", found.refNo)}).${others ? ` This item now has ${others + 1} active claims.` : ""}`,
        entityType: "CLAIM", entityId: created.id,
      }, tx, user.id);
      const finder = await tx.user.findUnique({ where: { id: found.creatorId } });
      if (finder && finder.id !== user.id && finder.notifyClaims) {
        await notify({ userId: finder.id, type: NotificationType.CLAIM_RECEIVED, title: "Someone claimed an item you found", message: `A claim was submitted for "${found.name}". An administrator will verify ownership.`, entityType: "REPORT", entityId: found.id }, tx);
      }
      return created;
    });
    return getClaim(user, claim.id);
  } catch (error) {
    await removeStored(stored);
    throw error;
  }
}

export async function listMyClaims(user: Viewer, q: z.infer<typeof listClaimsQuery>) {
  const where: Prisma.ClaimWhereInput = { claimantId: user.id, ...(q.status ? { status: q.status } : {}) };
  const [rows, total] = await prisma.$transaction([
    prisma.claim.findMany({ where, include: claimInclude, orderBy: { createdAt: q.sort === "oldest" ? "asc" : "desc" }, ...paginate(q.page, q.pageSize) }),
    prisma.claim.count({ where }),
  ]);
  return paged(rows.map((r) => serializeClaim(r, user)), total, q.page, q.pageSize);
}

export async function withdrawClaim(user: Viewer, id: string, ip?: string) {
  await prisma.$transaction(async (tx) => {
    const c = await tx.claim.findUnique({ where: { id } });
    if (!c || c.claimantId !== user.id) throw new HttpError(404, "NOT_FOUND", "Claim not found");
    await lockReport(tx, c.foundReportId);
    const fresh = await tx.claim.findUniqueOrThrow({ where: { id } });
    if (!["PENDING", "UNDER_REVIEW"].includes(fresh.status)) throw new HttpError(409, "INVALID_TRANSITION", "Only pending or in-review claims can be withdrawn");
    await tx.claim.update({ where: { id }, data: { status: "WITHDRAWN", withdrawnAt: new Date() } });
    await syncFoundStatus(tx, c.foundReportId);
    await audit({ actorId: user.id, action: "CLAIM_WITHDRAWN", targetType: "Claim", targetId: id, before: { status: fresh.status }, after: { status: "WITHDRAWN" }, ipAddress: ip }, tx);
    if (fresh.reviewerId) await notify({ userId: fresh.reviewerId, type: NotificationType.CLAIM_WITHDRAWN, title: "A claim was withdrawn", message: `${claimRef(fresh.refNo)} was withdrawn by the claimant.`, entityType: "CLAIM", entityId: id }, tx);
  });
  return getClaim(user, id);
}

export async function addEvidence(user: Viewer, id: string, files: Express.Multer.File[] | undefined, ip?: string) {
  const c = await prisma.claim.findUnique({ where: { id }, include: { evidence: true } });
  if (!c || c.claimantId !== user.id) throw new HttpError(404, "NOT_FOUND", "Claim not found");
  if (!["PENDING", "UNDER_REVIEW"].includes(c.status)) throw new HttpError(409, "INVALID_TRANSITION", "Evidence can only be added while the claim is pending or under review");
  if (!files?.length) throw new HttpError(400, "VALIDATION_ERROR", "Attach at least one file");
  if (c.evidence.length + files.length > env.MAX_EVIDENCE_FILES) throw new HttpError(400, "TOO_MANY_FILES", `A claim can have at most ${env.MAX_EVIDENCE_FILES} evidence files`);
  const stored = await storeUploads(files, "CLAIM_EVIDENCE");
  try {
    await prisma.$transaction(async (tx) => {
      // Same lock as withdraw/approve/reject, so the status and the file count are re-checked race-free.
      await lockReport(tx, c.foundReportId);
      const fresh = await tx.claim.findUniqueOrThrow({ where: { id }, select: { status: true, _count: { select: { evidence: true } } } });
      if (!["PENDING", "UNDER_REVIEW"].includes(fresh.status)) throw new HttpError(409, "INVALID_TRANSITION", "Evidence can only be added while the claim is pending or under review");
      if (fresh._count.evidence + stored.length > env.MAX_EVIDENCE_FILES) throw new HttpError(400, "TOO_MANY_FILES", `A claim can have at most ${env.MAX_EVIDENCE_FILES} evidence files`);
      await tx.fileAsset.createMany({ data: stored.map((s) => ({ kind: "CLAIM_EVIDENCE" as const, claimId: id, uploaderId: user.id, storageName: s.storageName, originalName: s.originalName, mimeType: s.mimeType, sizeBytes: s.sizeBytes, sha256: s.sha256 })) });
      await audit({ actorId: user.id, action: "CLAIM_EVIDENCE_ADDED", targetType: "Claim", targetId: id, after: { files: stored.length }, ipAddress: ip }, tx);
    });
  } catch (error) {
    await removeStored(stored);
    throw error;
  }
  return getClaim(user, id);
}

/** Claim messages: reviewer notes (optionally visible to the claimant) and claimant responses (OQ-10 provisional). */
export async function addNote(viewer: Viewer, id: string, body: string, visibleToClaimant: boolean, ip?: string) {
  const c = await getVisibleClaim(viewer, id);
  const admin = isAdmin(viewer);
  if (!["PENDING", "UNDER_REVIEW", "APPROVED"].includes(c.status)) throw new HttpError(409, "INVALID_TRANSITION", "Messages can only be added to active claims");
  const visible = admin ? visibleToClaimant : true;
  await prisma.$transaction(async (tx) => {
    await tx.claimNote.create({ data: { claimId: id, authorId: viewer.id, body, visibleToClaimant: visible } });
    await audit({ actorId: viewer.id, action: admin ? (visible ? "CLAIM_MESSAGE_TO_CLAIMANT" : "CLAIM_INTERNAL_NOTE") : "CLAIM_CLAIMANT_RESPONSE", targetType: "Claim", targetId: id, ipAddress: ip }, tx);
    if (admin && visible) {
      await notify({ userId: c.claimantId, type: NotificationType.CLAIM_MESSAGE, title: "A reviewer sent you a message", message: `New message on ${claimRef(c.refNo)} for "${c.foundReport.name}". Open the claim to respond.`, entityType: "CLAIM", entityId: id }, tx);
    } else if (!admin) {
      const payload = { type: NotificationType.CLAIM_MESSAGE, title: "Claimant responded", message: `${c.claimant.displayName} added a message to ${claimRef(c.refNo)}.`, entityType: "CLAIM" as const, entityId: id };
      if (c.reviewerId) await notify({ ...payload, userId: c.reviewerId }, tx);
      else await notifyAdmins(payload, tx);
    }
  });
  return getClaim(viewer, id);
}

// ---------------------------------------------------------------- admin review

export async function listClaimsAdmin(viewer: Viewer, q: z.infer<typeof listClaimsQuery>) {
  const and: Prisma.ClaimWhereInput[] = [];
  if (q.status) and.push({ status: q.status });
  if (q.foundReportId) and.push({ foundReportId: q.foundReportId });
  if (q.q) {
    const ref = /^C-?0*(\d+)$/i.exec(q.q.trim());
    and.push({ OR: [{ foundReport: { name: { contains: q.q, mode: "insensitive" } } }, { claimant: { displayName: { contains: q.q, mode: "insensitive" } } }, { claimant: { email: { contains: q.q, mode: "insensitive" } } }, ...(ref ? [{ refNo: Number(ref[1]) }] : [])] });
  }
  if (q.conflictsOnly) {
    const conflicted = await prisma.claim.groupBy({ by: ["foundReportId"], where: { status: { in: ACTIVE_CLAIM_STATUSES } }, _count: { _all: true }, having: { foundReportId: { _count: { gt: 1 } } } });
    and.push({ foundReportId: { in: conflicted.map((x) => x.foundReportId) }, status: { in: ACTIVE_CLAIM_STATUSES } });
  }
  const where: Prisma.ClaimWhereInput = { AND: and };
  const [rows, total] = await prisma.$transaction([
    prisma.claim.findMany({ where, include: claimInclude, orderBy: { createdAt: q.sort === "oldest" ? "asc" : "desc" }, ...paginate(q.page, q.pageSize) }),
    prisma.claim.count({ where }),
  ]);
  const activeCounts = rows.length
    ? await prisma.claim.groupBy({ by: ["foundReportId"], where: { foundReportId: { in: rows.map((r) => r.foundReportId) }, status: { in: ACTIVE_CLAIM_STATUSES } }, _count: { _all: true } })
    : [];
  const countMap = new Map(activeCounts.map((a) => [a.foundReportId, a._count._all]));
  return paged(rows.map((r) => serializeClaim(r, viewer, { activeClaimsOnItem: countMap.get(r.foundReportId) ?? 0, hasConflict: (countMap.get(r.foundReportId) ?? 0) > 1 && ACTIVE_CLAIM_STATUSES.includes(r.status) })), total, q.page, q.pageSize);
}

export async function startReview(admin: Viewer, id: string, ip?: string) {
  await prisma.$transaction(async (tx) => {
    const c = await tx.claim.findUnique({ where: { id }, include: { foundReport: true } });
    if (!c) throw new HttpError(404, "NOT_FOUND", "Claim not found");
    await lockReport(tx, c.foundReportId);
    const fresh = await tx.claim.findUniqueOrThrow({ where: { id } });
    if (fresh.status !== "PENDING") throw new HttpError(409, "INVALID_TRANSITION", "Only pending claims can be moved to review");
    await tx.claim.update({ where: { id }, data: { status: "UNDER_REVIEW", reviewerId: admin.id, reviewStartedAt: new Date() } });
    await audit({ actorId: admin.id, action: "CLAIM_REVIEW_STARTED", targetType: "Claim", targetId: id, before: { status: "PENDING" }, after: { status: "UNDER_REVIEW" }, ipAddress: ip }, tx);
    await notify({ userId: c.claimantId, type: NotificationType.CLAIM_UNDER_REVIEW, title: "Your claim is under review", message: `An administrator started reviewing ${claimRef(c.refNo)} for "${c.foundReport.name}".`, entityType: "CLAIM", entityId: id }, tx);
  });
  return getClaim(admin, id);
}

/** FR-CLAIM-04/06/08: only admins approve; never automatic; one approved claim per found item. */
export async function approveClaim(admin: Viewer, id: string, reason: string | undefined, ip?: string) {
  await prisma.$transaction(async (tx) => {
    const c = await tx.claim.findUnique({ where: { id }, include: { foundReport: true } });
    if (!c) throw new HttpError(404, "NOT_FOUND", "Claim not found");
    await lockReport(tx, c.foundReportId);
    const fresh = await tx.claim.findUniqueOrThrow({ where: { id } });
    if (!["PENDING", "UNDER_REVIEW"].includes(fresh.status)) throw new HttpError(409, "INVALID_TRANSITION", `A ${fresh.status.toLowerCase()} claim cannot be approved`);
    const conflicting = await tx.claim.findFirst({ where: { foundReportId: c.foundReportId, id: { not: id }, status: { in: ["APPROVED", "COMPLETED"] } } });
    if (conflicting) throw new HttpError(409, "CONFLICTING_APPROVAL", `Another claim (${claimRef(conflicting.refNo)}) has already been approved for this item. Reject it first if this claim should take precedence.`);
    const found = await tx.itemReport.findUniqueOrThrow({ where: { id: c.foundReportId } });
    if (!["OPEN", "UNDER_REVIEW"].includes(found.status)) throw new HttpError(409, "NOT_CLAIMABLE", "This item is no longer available for claim approval");
    await tx.claim.update({ where: { id }, data: { status: "APPROVED", reviewerId: admin.id, decidedAt: new Date(), decisionReason: reason ?? null, reviewStartedAt: fresh.reviewStartedAt ?? new Date() } });
    await syncFoundStatus(tx, c.foundReportId);
    await audit({ actorId: admin.id, action: "CLAIM_APPROVED", targetType: "Claim", targetId: id, before: { status: fresh.status }, after: { status: "APPROVED", reason }, ipAddress: ip }, tx);
    await notify({ userId: c.claimantId, type: NotificationType.CLAIM_APPROVED, title: "Your claim has been approved", message: `${claimRef(c.refNo)} for "${c.foundReport.name}" was approved. Please collect the item from the lost & found desk; the handover will be recorded by an administrator.${reason ? ` Note: ${reason}` : ""}`, entityType: "CLAIM", entityId: id }, tx);
  });
  return getClaim(admin, id);
}

export async function rejectClaim(admin: Viewer, id: string, reason: string, ip?: string) {
  await prisma.$transaction(async (tx) => {
    const c = await tx.claim.findUnique({ where: { id }, include: { foundReport: true } });
    if (!c) throw new HttpError(404, "NOT_FOUND", "Claim not found");
    await lockReport(tx, c.foundReportId);
    const fresh = await tx.claim.findUniqueOrThrow({ where: { id } });
    if (!["PENDING", "UNDER_REVIEW", "APPROVED"].includes(fresh.status)) throw new HttpError(409, "INVALID_TRANSITION", `A ${fresh.status.toLowerCase()} claim cannot be rejected`);
    await tx.claim.update({ where: { id }, data: { status: "REJECTED", reviewerId: admin.id, decidedAt: new Date(), decisionReason: reason } });
    await syncFoundStatus(tx, c.foundReportId);
    await audit({ actorId: admin.id, action: fresh.status === "APPROVED" ? "CLAIM_APPROVAL_REVOKED" : "CLAIM_REJECTED", targetType: "Claim", targetId: id, before: { status: fresh.status }, after: { status: "REJECTED", reason }, ipAddress: ip }, tx);
    await notify({ userId: c.claimantId, type: NotificationType.CLAIM_REJECTED, title: "Your claim was not approved", message: `${claimRef(c.refNo)} for "${c.foundReport.name}" was rejected. Reason: ${reason}`, entityType: "CLAIM", entityId: id }, tx);
  });
  return getClaim(admin, id);
}
