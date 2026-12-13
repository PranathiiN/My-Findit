import type { Prisma, ReportStatus, ReportType } from "@prisma/client";
import type { z } from "zod";
import { prisma } from "../config/prisma.js";
import { HttpError } from "../utils/http-error.js";
import { paginate, paged, reportRef } from "../utils/http.js";
import { isAdminRole } from "../utils/roles.js";
import { audit, diff, pick } from "./audit.service.js";
import { getSettings } from "./config.service.js";
import { env } from "../config/env.js";
import { notify, NotificationType } from "./notification.service.js";
import { deleteStoredFile, removeStored, storeUploads } from "./storage.service.js";
import { ACTIVE_MATCH, enqueueMatching, MATCHABLE, reportFingerprint } from "./matching/match.service.js";
import { lockReport } from "./claim.service.js";
import type { adminUpdateReportSchema, createReportSchema, listReportsQuery, updateReportSchema } from "../validators/report.validators.js";

type Viewer = { id: string; role: string };
type Tx = Prisma.TransactionClient;
type ReportWithImages = Prisma.ItemReportGetPayload<{ include: { images: true } }>;
const isAdmin = (v: Viewer) => isAdminRole(v.role);

/** Statuses that other employees may browse (own reports are always visible to their creator). */
export const EMPLOYEE_VISIBLE: ReportStatus[] = ["OPEN", "UNDER_REVIEW", "AWAITING_HANDOVER", "RETURNED", "RESOLVED"];
const ACTIVE_CLAIM = ["PENDING", "UNDER_REVIEW", "APPROVED"] as const;

const detailInclude = {
  category: true,
  location: true,
  creator: { select: { id: true, displayName: true, email: true, department: true } },
  images: { where: { kind: "ITEM_IMAGE" as const }, orderBy: { createdAt: "asc" as const }, select: { id: true, originalName: true, sizeBytes: true, mimeType: true, createdAt: true } },
  recovery: { select: { id: true, refNo: true, handedOverAt: true } },
} satisfies Prisma.ItemReportInclude;
type DetailRow = Prisma.ItemReportGetPayload<{ include: typeof detailInclude }>;

function parseDate(s: string) {
  return new Date(`${s}T00:00:00.000Z`);
}

/** Today's date in the configured office timezone (YYYY-MM-DD). */
export function officeToday() {
  return new Intl.DateTimeFormat("en-CA", { timeZone: env.OFFICE_TIMEZONE, year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
}

async function assertCatalog(categoryId?: string, locationId?: string, current?: { categoryId: string; locationId: string }) {
  if (categoryId && categoryId !== current?.categoryId) {
    const c = await prisma.category.findUnique({ where: { id: categoryId } });
    if (!c || !c.isActive) throw new HttpError(400, "VALIDATION_ERROR", "Request validation failed", { categoryId: ["Select a valid, active category"] });
  }
  if (locationId && locationId !== current?.locationId) {
    const l = await prisma.location.findUnique({ where: { id: locationId } });
    if (!l || !l.isActive) throw new HttpError(400, "VALIDATION_ERROR", "Request validation failed", { locationId: ["Select a valid, active location"] });
  }
}

function assertDate(eventDate?: string) {
  if (eventDate && eventDate > officeToday()) throw new HttpError(400, "VALIDATION_ERROR", "Request validation failed", { eventDate: ["Date cannot be in the future"] });
  if (eventDate && eventDate < "2000-01-01") throw new HttpError(400, "VALIDATION_ERROR", "Request validation failed", { eventDate: ["Date is too far in the past"] });
}

export async function serializeReport(r: DetailRow, viewer: Viewer, extra: Record<string, unknown> = {}) {
  const settings = await getSettings();
  const owner = r.creatorId === viewer.id;
  const admin = isAdmin(viewer);
  const hideMarks = r.type === "FOUND" && settings.privacy.hideFoundIdentifyingMarks && !owner && !admin;
  const showReporter = owner || admin || settings.privacy.showReporterName;
  return {
    id: r.id, ref: reportRef(r.type, r.refNo), refNo: r.refNo, type: r.type, name: r.name, description: r.description,
    brand: r.brand, color: r.color,
    identifyingMarks: hideMarks ? null : r.identifyingMarks,
    identifyingMarksHidden: hideMarks && !!r.identifyingMarks,
    additionalInfo: r.additionalInfo,
    eventDate: r.eventDate.toISOString().slice(0, 10), approximateTime: r.approximateTime, status: r.status,
    category: { id: r.category.id, name: r.category.name },
    location: { id: r.location.id, name: r.location.name, building: r.location.building, floor: r.location.floor },
    creator: showReporter ? { id: r.creator.id, displayName: r.creator.displayName, ...(admin ? { email: r.creator.email, department: r.creator.department } : {}) } : null,
    images: r.images.map((i) => ({ id: i.id, url: `/api/files/${i.id}`, originalName: i.originalName, sizeBytes: i.sizeBytes })),
    isFlagged: admin ? r.isFlagged : undefined, flagReason: admin ? r.flagReason : undefined, internalNote: admin ? r.internalNote : undefined,
    recovery: r.recovery && (admin || owner) ? { id: r.recovery.id, handedOverAt: r.recovery.handedOverAt } : null,
    isOwner: owner,
    createdAt: r.createdAt, updatedAt: r.updatedAt,
    ...extra,
  };
}

async function loadDetail(id: string) {
  const r = await prisma.itemReport.findUnique({ where: { id }, include: detailInclude });
  if (!r) throw new HttpError(404, "NOT_FOUND", "Report not found");
  return r;
}

// ---------------------------------------------------------------- create / update / withdraw

export async function createReport(user: Viewer, type: ReportType, input: z.infer<typeof createReportSchema>, files: Express.Multer.File[] | undefined, ip?: string) {
  assertDate(input.eventDate);
  await assertCatalog(input.categoryId, input.locationId);
  if ((files?.length ?? 0) > env.MAX_ITEM_IMAGES) throw new HttpError(400, "TOO_MANY_FILES", `You can attach up to ${env.MAX_ITEM_IMAGES} images`);
  const stored = await storeUploads(files, "ITEM_IMAGE");
  try {
    const eventDate = parseDate(input.eventDate);
    const data = {
      type, creatorId: user.id, name: input.name, categoryId: input.categoryId, description: input.description,
      brand: input.brand ?? null, color: input.color ?? null, identifyingMarks: input.identifyingMarks ?? null,
      additionalInfo: type === "FOUND" ? input.additionalInfo ?? null : null,
      locationId: input.locationId, eventDate, approximateTime: input.approximateTime ?? null,
    };
    const report = await prisma.$transaction(async (tx) => {
      const created = await tx.itemReport.create({
        data: { ...data, matchFingerprint: reportFingerprint({ ...data, imageShas: stored.map((s) => s.sha256) }), images: { create: stored.map((s) => ({ kind: "ITEM_IMAGE" as const, uploaderId: user.id, storageName: s.storageName, originalName: s.originalName, mimeType: s.mimeType, sizeBytes: s.sizeBytes, sha256: s.sha256, perceptualHash: s.perceptualHash })) } },
      });
      await audit({ actorId: user.id, action: `${type}_REPORT_CREATED`, targetType: "ItemReport", targetId: created.id, after: pick(created, ["name", "type", "categoryId", "locationId", "eventDate", "status"]), ipAddress: ip }, tx);
      // Matching runs asynchronously after commit so report creation is never blocked (PRD §13).
      await enqueueMatching(created.id, tx);
      return created;
    });
    return serializeReport(await loadDetail(report.id), user);
  } catch (error) {
    await removeStored(stored);
    throw error;
  }
}

async function activeClaimCount(reportId: string, db: Tx | typeof prisma = prisma) {
  return db.claim.count({ where: { foundReportId: reportId, status: { in: [...ACTIVE_CLAIM] } } });
}

export async function updateReport(user: Viewer, id: string, input: z.infer<typeof updateReportSchema>, files: Express.Multer.File[] | undefined, ip?: string) {
  const existing = await prisma.itemReport.findUnique({ where: { id }, include: { images: { where: { kind: "ITEM_IMAGE" } } } });
  if (!existing) throw new HttpError(404, "NOT_FOUND", "Report not found");
  if (existing.creatorId !== user.id) throw new HttpError(403, "FORBIDDEN", "You can only edit your own reports");
  if (existing.status !== "OPEN") throw new HttpError(409, "NOT_EDITABLE", "This report can no longer be edited in its current status");
  if (existing.type === "FOUND" && (await activeClaimCount(id)) > 0) throw new HttpError(409, "LOCKED_BY_CLAIM", "This report has an active claim and is locked for editing");
  const row = await applyReportUpdate(user, existing, input, files, ip, "REPORT_UPDATED", async (fresh, tx) => {
    // Re-check under the row lock: a claim or status change may have committed since the pre-check above.
    if (fresh.status !== "OPEN") throw new HttpError(409, "NOT_EDITABLE", "This report can no longer be edited in its current status");
    if (fresh.type === "FOUND" && (await activeClaimCount(fresh.id, tx)) > 0) throw new HttpError(409, "LOCKED_BY_CLAIM", "This report has an active claim and is locked for editing");
  });
  return serializeReport(row, user);
}

/**
 * Shared edit path for owners and admins. Cheap validation runs first (before files are written), then the
 * report row is locked and everything is re-checked against the fresh row, so a concurrent claim, status
 * change or edit cannot slip in between the check and the write (same pattern as the claims workflow).
 */
async function applyReportUpdate(
  actor: Viewer,
  existing: ReportWithImages,
  input: z.infer<typeof updateReportSchema> & { internalNote?: string | null },
  files: Express.Multer.File[] | undefined,
  ip: string | undefined,
  action: string,
  guard?: (fresh: ReportWithImages, tx: Tx) => Promise<void>,
) {
  assertDate(input.eventDate);
  await assertCatalog(input.categoryId, input.locationId, existing);
  const removeIds = new Set(input.removeImageIds ?? []);
  const unknownImage = () => new HttpError(400, "VALIDATION_ERROR", "Request validation failed", { removeImageIds: ["Unknown image"] });
  const tooMany = () => new HttpError(400, "TOO_MANY_FILES", `A report can have at most ${env.MAX_ITEM_IMAGES} images`);
  if (existing.images.filter((i) => removeIds.has(i.id)).length !== removeIds.size) throw unknownImage();
  if (existing.images.length - removeIds.size + (files?.length ?? 0) > env.MAX_ITEM_IMAGES) throw tooMany();

  const stored = await storeUploads(files, "ITEM_IMAGE");
  try {
    const data: Prisma.ItemReportUncheckedUpdateInput = {};
    const fields = ["name", "categoryId", "description", "brand", "color", "identifyingMarks", "locationId", "approximateTime"] as const;
    for (const f of fields) if (input[f] !== undefined) (data as Record<string, unknown>)[f] = input[f];
    if (input.additionalInfo !== undefined && existing.type === "FOUND") data.additionalInfo = input.additionalInfo;
    if (input.eventDate) data.eventDate = parseDate(input.eventDate);
    if (input.internalNote !== undefined) data.internalNote = input.internalNote;

    const removed = await prisma.$transaction(async (tx) => {
      await lockReport(tx, existing.id);
      const fresh = await tx.itemReport.findUnique({ where: { id: existing.id }, include: { images: { where: { kind: "ITEM_IMAGE" } } } });
      if (!fresh) throw new HttpError(404, "NOT_FOUND", "Report not found");
      if (guard) await guard(fresh, tx);
      const toRemove = fresh.images.filter((i) => removeIds.has(i.id));
      if (toRemove.length !== removeIds.size) throw unknownImage();
      if (fresh.images.length - toRemove.length + stored.length > env.MAX_ITEM_IMAGES) throw tooMany();

      const keptShas = fresh.images.filter((i) => !removeIds.has(i.id)).map((i) => i.sha256);
      const merged = { ...fresh, ...(data as object) } as typeof fresh;
      const fingerprint = reportFingerprint({ ...merged, imageShas: [...keptShas, ...stored.map((s) => s.sha256)] });
      const material = fingerprint !== fresh.matchFingerprint;

      const updated = await tx.itemReport.update({
        where: { id: fresh.id },
        data: {
          ...data,
          matchFingerprint: fingerprint,
          images: {
            deleteMany: toRemove.length ? { id: { in: toRemove.map((i) => i.id) } } : undefined,
            create: stored.map((s) => ({ kind: "ITEM_IMAGE" as const, uploaderId: actor.id, storageName: s.storageName, originalName: s.originalName, mimeType: s.mimeType, sizeBytes: s.sizeBytes, sha256: s.sha256, perceptualHash: s.perceptualHash })),
          },
        },
      });
      const keys = [...fields, "additionalInfo", "eventDate", "internalNote"] as const;
      const d = diff(pick(fresh, [...keys]) as Record<string, unknown>, pick(updated, [...keys]) as Record<string, unknown>);
      if (toRemove.length) d.after.imagesRemoved = toRemove.length;
      if (stored.length) d.after.imagesAdded = stored.length;
      await audit({ actorId: actor.id, action, targetType: "ItemReport", targetId: fresh.id, before: d.before, after: d.after, ipAddress: ip }, tx);
      if (material) await enqueueMatching(fresh.id, tx); // FR-MATCH-01 / FR-MATCH-05: refresh on material change
      return toRemove;
    });
    await Promise.all(removed.map((i) => deleteStoredFile("ITEM_IMAGE", i.storageName)));
    return loadDetail(existing.id);
  } catch (error) {
    await removeStored(stored);
    throw error;
  }
}

export async function withdrawReport(user: Viewer, id: string, reason: string | undefined, ip?: string) {
  await prisma.$transaction(async (tx) => {
    // Lock first so a concurrent claim cannot be submitted between the checks and the status change.
    await lockReport(tx, id);
    const existing = await tx.itemReport.findUnique({ where: { id } });
    if (!existing) throw new HttpError(404, "NOT_FOUND", "Report not found");
    if (existing.creatorId !== user.id) throw new HttpError(403, "FORBIDDEN", "You can only withdraw your own reports");
    if (existing.status !== "OPEN") throw new HttpError(409, "NOT_WITHDRAWABLE", "Only open reports can be withdrawn");
    if (existing.type === "FOUND" && (await activeClaimCount(id, tx)) > 0) throw new HttpError(409, "LOCKED_BY_CLAIM", "This report has an active claim and cannot be withdrawn");
    await tx.itemReport.update({ where: { id }, data: { status: "WITHDRAWN" } });
    await audit({ actorId: user.id, action: "REPORT_WITHDRAWN", targetType: "ItemReport", targetId: id, before: { status: existing.status }, after: { status: "WITHDRAWN", reason }, ipAddress: ip }, tx);
    await enqueueMatching(id, tx); // clears unreviewed suggestions
  });
  return serializeReport(await loadDetail(id), user);
}

// ---------------------------------------------------------------- queries

export async function getReport(viewer: Viewer, id: string) {
  const r = await loadDetail(id);
  const owner = r.creatorId === viewer.id;
  if (!owner && !isAdmin(viewer) && !EMPLOYEE_VISIBLE.includes(r.status)) throw new HttpError(404, "NOT_FOUND", "Report not found");

  const [matchCount, myClaim, claimCount] = await Promise.all([
    owner || isAdmin(viewer)
      ? prisma.itemMatch.count({ where: { [r.type === "LOST" ? "lostReportId" : "foundReportId"]: id, status: { in: ACTIVE_MATCH } } })
      : Promise.resolve(0),
    r.type === "FOUND" ? prisma.claim.findFirst({ where: { foundReportId: id, claimantId: viewer.id }, orderBy: { createdAt: "desc" }, select: { id: true, refNo: true, status: true } }) : Promise.resolve(null),
    r.type === "FOUND" && (isAdmin(viewer) || owner) ? activeClaimCount(id) : Promise.resolve(0),
  ]);
  const settings = await getSettings();
  const activeOwnClaim = myClaim && ["PENDING", "UNDER_REVIEW", "APPROVED"].includes(myClaim.status);
  const canClaim = r.type === "FOUND" && ["OPEN", "UNDER_REVIEW"].includes(r.status) && !activeOwnClaim && (!owner || settings.privacy.allowSelfClaim);
  const editable = owner && r.status === "OPEN" && claimCount === 0;
  return serializeReport(r, viewer, {
    matchCount,
    activeClaimCount: isAdmin(viewer) || owner ? claimCount : undefined,
    myClaim: myClaim ? { id: myClaim.id, status: myClaim.status } : null,
    permissions: { canEdit: editable, canWithdraw: editable, canClaim, canViewMatches: owner || isAdmin(viewer), canManage: isAdmin(viewer) },
  });
}

export async function listReports(viewer: Viewer, q: z.infer<typeof listReportsQuery>, scope: "browse" | "admin") {
  const and: Prisma.ItemReportWhereInput[] = [];
  if (q.type) and.push({ type: q.type });
  if (q.mine) and.push({ creatorId: viewer.id });
  if (scope === "admin" && q.creatorId) and.push({ creatorId: q.creatorId });
  if (scope === "admin" && q.flagged) and.push({ isFlagged: true });
  if (q.categoryId) and.push({ categoryId: q.categoryId });
  if (q.locationId) and.push({ locationId: q.locationId });
  if (q.status) and.push({ status: q.status });
  if (q.dateFrom) and.push({ eventDate: { gte: parseDate(q.dateFrom) } });
  if (q.dateTo) and.push({ eventDate: { lte: parseDate(q.dateTo) } });
  if (scope === "browse" && !q.mine) and.push({ OR: [{ status: { in: EMPLOYEE_VISIBLE } }, { creatorId: viewer.id }] });
  if (q.q) {
    const ref = /^[LF]-?0*(\d+)$/i.exec(q.q.trim());
    const text: Prisma.ItemReportWhereInput[] = [
      { name: { contains: q.q, mode: "insensitive" } },
      { description: { contains: q.q, mode: "insensitive" } },
      { brand: { contains: q.q, mode: "insensitive" } },
      { color: { contains: q.q, mode: "insensitive" } },
      { additionalInfo: { contains: q.q, mode: "insensitive" } },
      // Identifying marks are searchable only where they are visible (lost reports, or admins).
      scope === "admin" ? { identifyingMarks: { contains: q.q, mode: "insensitive" } } : { type: "LOST", identifyingMarks: { contains: q.q, mode: "insensitive" } },
    ];
    if (ref) text.push({ refNo: Number(ref[1]) });
    and.push({ OR: text });
  }
  const where: Prisma.ItemReportWhereInput = { AND: and };
  const orderBy: Prisma.ItemReportOrderByWithRelationInput[] =
    q.sort === "oldest" ? [{ createdAt: "asc" }] : q.sort === "eventDesc" ? [{ eventDate: "desc" }, { createdAt: "desc" }] : q.sort === "eventAsc" ? [{ eventDate: "asc" }, { createdAt: "asc" }] : q.sort === "name" ? [{ name: "asc" }] : [{ createdAt: "desc" }];

  const typeCountWhere = (t: ReportType): Prisma.ItemReportWhereInput => ({ AND: [...and.filter((c) => !("type" in c)), { type: t }] });
  const [rows, total, lostTotal, foundTotal] = await prisma.$transaction([
    prisma.itemReport.findMany({ where, include: detailInclude, orderBy, ...paginate(q.page, q.pageSize) }),
    prisma.itemReport.count({ where }),
    prisma.itemReport.count({ where: typeCountWhere("LOST") }),
    prisma.itemReport.count({ where: typeCountWhere("FOUND") }),
  ]);

  // Match indicator: best active match between each result and the viewer's own opposite reports.
  const ids = rows.map((r) => r.id);
  const matches = ids.length
    ? await prisma.itemMatch.findMany({
        where: {
          status: { in: ACTIVE_MATCH },
          lostReport: { status: { in: MATCHABLE.LOST } }, foundReport: { status: { in: MATCHABLE.FOUND } },
          OR: [
            { foundReportId: { in: ids }, lostReport: { creatorId: viewer.id } },
            { lostReportId: { in: ids }, lostReport: { creatorId: viewer.id } },
            { foundReportId: { in: ids }, foundReport: { creatorId: viewer.id } },
            ...(scope === "admin" ? [{ lostReportId: { in: ids } }, { foundReportId: { in: ids } }] : []),
          ],
        },
        select: { lostReportId: true, foundReportId: true, score: true },
      })
    : [];
  const items = await Promise.all(
    rows.map((r) => {
      const own = r.type === "LOST" ? matches.filter((m) => m.lostReportId === r.id) : matches.filter((m) => m.foundReportId === r.id);
      return serializeReport(r, viewer, { matchScore: own.length ? Math.max(...own.map((m) => m.score)) : null, matchCount: own.length });
    }),
  );
  const result = paged(items, total, q.page, q.pageSize);
  return { ...result, meta: { ...result.meta, counts: { all: lostTotal + foundTotal, lost: lostTotal, found: foundTotal } } };
}

// ---------------------------------------------------------------- admin moderation

const ADMIN_TRANSITIONS: Record<ReportType, Partial<Record<ReportStatus, ReportStatus[]>>> = {
  LOST: {
    OPEN: ["RESOLVED", "CLOSED", "ARCHIVED"],
    RESOLVED: ["OPEN", "ARCHIVED"],
    CLOSED: ["OPEN", "ARCHIVED"],
    WITHDRAWN: ["OPEN", "ARCHIVED"],
    ARCHIVED: ["OPEN"],
  },
  FOUND: {
    OPEN: ["CLOSED", "ARCHIVED"],
    CLOSED: ["OPEN", "ARCHIVED"],
    WITHDRAWN: ["OPEN", "ARCHIVED"],
    RETURNED: ["ARCHIVED"],
    ARCHIVED: ["OPEN"],
    // UNDER_REVIEW / AWAITING_HANDOVER are driven by the claims workflow and cannot be changed manually.
  },
};

export function allowedTransitions(type: ReportType, status: ReportStatus) {
  return ADMIN_TRANSITIONS[type][status] ?? [];
}

export async function adminGetReport(viewer: Viewer, id: string) {
  const detail = await getReport(viewer, id);
  const r = await prisma.itemReport.findUniqueOrThrow({ where: { id } });
  const [claims, history] = await Promise.all([
    r.type === "FOUND"
      ? prisma.claim.findMany({ where: { foundReportId: id }, orderBy: { createdAt: "desc" }, include: { claimant: { select: { id: true, displayName: true, email: true } } } })
      : prisma.claim.findMany({ where: { lostReportId: id }, orderBy: { createdAt: "desc" }, include: { claimant: { select: { id: true, displayName: true, email: true } } } }),
    prisma.auditLog.findMany({ where: { targetType: "ItemReport", targetId: id }, orderBy: { createdAt: "desc" }, take: 50, include: { actor: { select: { id: true, displayName: true } } } }),
  ]);
  return {
    ...detail,
    allowedTransitions: allowedTransitions(r.type, r.status),
    claims: claims.map((c) => ({ id: c.id, refNo: c.refNo, status: c.status, createdAt: c.createdAt, claimant: c.claimant })),
    history,
  };
}

export async function adminUpdateReport(admin: Viewer, id: string, input: z.infer<typeof adminUpdateReportSchema>, ip?: string) {
  const existing = await prisma.itemReport.findUnique({ where: { id }, include: { images: { where: { kind: "ITEM_IMAGE" } } } });
  if (!existing) throw new HttpError(404, "NOT_FOUND", "Report not found");
  await applyReportUpdate(admin, existing, input, undefined, ip, "ADMIN_REPORT_UPDATED");
  return adminGetReport(admin, id);
}

export async function adminChangeStatus(admin: Viewer, id: string, status: ReportStatus, reason: string, ip?: string) {
  await prisma.$transaction(async (tx) => {
    await lockReport(tx, id);
    const r = await tx.itemReport.findUnique({ where: { id } });
    if (!r) throw new HttpError(404, "NOT_FOUND", "Report not found");
    if (!allowedTransitions(r.type, r.status).includes(status)) {
      throw new HttpError(409, "INVALID_TRANSITION", `A ${r.type.toLowerCase()} report cannot move from ${r.status} to ${status}`);
    }
    if (r.type === "FOUND" && (await activeClaimCount(id, tx)) > 0) throw new HttpError(409, "LOCKED_BY_CLAIM", "Resolve the active claims on this item first");
    await tx.itemReport.update({ where: { id }, data: { status } });
    await audit({ actorId: admin.id, action: "REPORT_STATUS_CHANGED", targetType: "ItemReport", targetId: id, before: { status: r.status }, after: { status, reason }, ipAddress: ip }, tx);
    if (r.creatorId !== admin.id) {
      await notify({ userId: r.creatorId, type: NotificationType.REPORT_STATUS_CHANGED, title: "Your report status was updated", message: `${reportRef(r.type, r.refNo)} "${r.name}" is now ${status.replace("_", " ").toLowerCase()}. Reason: ${reason}`, entityType: "REPORT", entityId: id }, tx);
    }
    await enqueueMatching(id, tx);
  });
  return adminGetReport(admin, id);
}

export async function adminFlagReport(admin: Viewer, id: string, flagged: boolean, reason: string | undefined, ip?: string) {
  const r = await prisma.itemReport.findUnique({ where: { id } });
  if (!r) throw new HttpError(404, "NOT_FOUND", "Report not found");
  await prisma.$transaction(async (tx) => {
    await tx.itemReport.update({ where: { id }, data: { isFlagged: flagged, flagReason: flagged ? reason ?? null : null } });
    await audit({ actorId: admin.id, action: flagged ? "REPORT_FLAGGED" : "REPORT_UNFLAGGED", targetType: "ItemReport", targetId: id, before: { isFlagged: r.isFlagged }, after: { isFlagged: flagged, reason }, ipAddress: ip }, tx);
  });
  return adminGetReport(admin, id);
}
