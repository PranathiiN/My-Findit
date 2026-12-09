import type { Request, Response } from "express";
import type { Prisma } from "@prisma/client";
import { z } from "zod";
import { prisma } from "../config/prisma.js";
import { env } from "../config/env.js";
import { HttpError } from "../utils/http-error.js";
import { idParam, nullableText, optionalText, paginate, paged, paginationSchema } from "../utils/http.js";
import * as reports from "../services/report.service.js";
import * as matches from "../services/matching/match.service.js";
import * as claims from "../services/claim.service.js";
import * as recovery from "../services/recovery.service.js";
import * as users from "../services/user.service.js";
import * as catalog from "../services/catalog.service.js";
import * as dashboard from "../services/dashboard.service.js";
import { audit } from "../services/audit.service.js";
import { getSettings, saveSettings, settingsSchema } from "../services/config.service.js";
import { getAiStatus } from "../services/ai.service.js";
import { adminFlagSchema, adminStatusSchema, adminUpdateReportSchema, listReportsQuery } from "../validators/report.validators.js";
import { decisionSchema, handoverSchema, listClaimsQuery, listRecoveriesQuery, rejectSchema } from "../validators/claim.validators.js";

const viewer = (req: Request) => req.auth!.user;
const id = (req: Request) => idParam.parse(req.params).id;

export const getDashboard = async (_req: Request, res: Response) => res.json({ data: await dashboard.adminDashboard() });

// Reports
export const listReports = async (req: Request, res: Response) => res.json(await reports.listReports(viewer(req), listReportsQuery.parse(req.query), "admin"));
export const getReport = async (req: Request, res: Response) => res.json({ data: await reports.adminGetReport(viewer(req), id(req)) });
export const updateReport = async (req: Request, res: Response) => res.json({ data: await reports.adminUpdateReport(viewer(req), id(req), adminUpdateReportSchema.parse(req.body), req.ip) });
export const changeReportStatus = async (req: Request, res: Response) => {
  const body = adminStatusSchema.parse(req.body);
  res.json({ data: await reports.adminChangeStatus(viewer(req), id(req), body.status, body.reason, req.ip) });
};
export const flagReport = async (req: Request, res: Response) => {
  const body = adminFlagSchema.parse(req.body);
  res.json({ data: await reports.adminFlagReport(viewer(req), id(req), body.flagged, body.reason, req.ip) });
};

// Matches
const matchQuery = paginationSchema.extend({
  status: z.enum(["SUGGESTED", "VIEWED", "DISMISSED", "CONFIRMED"]).optional(),
  minScore: z.coerce.number().int().min(0).max(100).optional(),
  maxScore: z.coerce.number().int().min(0).max(100).optional(),
  q: optionalText(120),
  activeOnly: z.preprocess((v) => v === "true", z.boolean()).optional(),
});
export const listMatches = async (req: Request, res: Response) => res.json(await matches.listMatchesAdmin(viewer(req), matchQuery.parse(req.query)));
export const refreshMatches = async (req: Request, res: Response) => res.status(202).json({ data: { queuedReports: await matches.refreshAllMatches(viewer(req).id) } });
export const refreshReportMatches = async (req: Request, res: Response) => {
  const reportId = id(req);
  await matches.enqueueMatching(reportId);
  await audit({ actorId: viewer(req).id, action: "MATCHES_REFRESHED", targetType: "ItemReport", targetId: reportId, ipAddress: req.ip });
  res.status(202).json({ data: { queued: true } });
};

// Claims
export const listClaims = async (req: Request, res: Response) => res.json(await claims.listClaimsAdmin(viewer(req), listClaimsQuery.parse(req.query)));
export const startReview = async (req: Request, res: Response) => res.json({ data: await claims.startReview(viewer(req), id(req), req.ip) });
export const approveClaim = async (req: Request, res: Response) => res.json({ data: await claims.approveClaim(viewer(req), id(req), decisionSchema.parse(req.body ?? {}).reason, req.ip) });
export const rejectClaim = async (req: Request, res: Response) => res.json({ data: await claims.rejectClaim(viewer(req), id(req), rejectSchema.parse(req.body).reason, req.ip) });

// Recovery
export const awaitingHandover = async (_req: Request, res: Response) => res.json({ data: await recovery.listAwaitingHandover() });
export const listRecoveries = async (req: Request, res: Response) => res.json(await recovery.listRecoveries(listRecoveriesQuery.parse(req.query)));
export const getRecovery = async (req: Request, res: Response) => res.json({ data: await recovery.getRecovery(id(req)) });
export const recordHandover = async (req: Request, res: Response) => res.status(201).json({ data: await recovery.recordHandover(viewer(req), handoverSchema.parse(req.body), req.ip) });

// Users
const userQuery = paginationSchema.extend({ q: optionalText(120), role: z.enum(["EMPLOYEE", "ADMIN", "SUPER_ADMIN"]).optional(), status: z.enum(["active", "disabled"]).optional() });
export const listUsers = async (req: Request, res: Response) => res.json(await users.listUsers(userQuery.parse(req.query)));
export const getUser = async (req: Request, res: Response) => res.json({ data: await users.getUser(id(req)) });
const userEditSchema = z.object({ displayName: z.string().trim().min(2).max(120).optional(), department: nullableText(120), phone: nullableText(30) });
export const updateUser = async (req: Request, res: Response) => res.json({ data: await users.adminUpdateUser(viewer(req), id(req), userEditSchema.parse(req.body), req.ip) });
const statusSchema = z.object({ isActive: z.boolean(), reason: optionalText(500) });
export const setUserStatus = async (req: Request, res: Response) => {
  const b = statusSchema.parse(req.body);
  res.json({ data: await users.setUserStatus(viewer(req), id(req), b.isActive, b.reason, req.ip) });
};
const roleSchema = z.object({ role: z.enum(["EMPLOYEE", "ADMIN", "SUPER_ADMIN"]), reason: optionalText(500) });
export const setUserRole = async (req: Request, res: Response) => {
  const b = roleSchema.parse(req.body);
  res.json({ data: await users.setUserRole(viewer(req), id(req), b.role, b.reason, req.ip) });
};
export const revokeSessions = async (req: Request, res: Response) => res.json({ data: await users.revokeUserSessions(viewer(req), id(req), req.ip) });

// Categories & locations
const categorySchema = z.object({ name: z.string().trim().min(2).max(60), description: nullableText(300), isActive: z.boolean().optional() });
const locationSchema = z.object({ name: z.string().trim().min(2).max(80), building: nullableText(80), floor: nullableText(40), isActive: z.boolean().optional() });
export const listCategories = async (_req: Request, res: Response) => res.json({ data: await catalog.listCategories(true) });
export const createCategory = async (req: Request, res: Response) => res.status(201).json({ data: await catalog.createCategory(viewer(req), categorySchema.parse(req.body), req.ip) });
export const updateCategory = async (req: Request, res: Response) => res.json({ data: await catalog.updateCategory(viewer(req), id(req), categorySchema.partial().parse(req.body), req.ip) });
export const deleteCategory = async (req: Request, res: Response) => {
  await catalog.deleteCategory(viewer(req), id(req), req.ip);
  res.status(204).send();
};
export const listLocations = async (_req: Request, res: Response) => res.json({ data: await catalog.listLocations(true) });
export const createLocation = async (req: Request, res: Response) => res.status(201).json({ data: await catalog.createLocation(viewer(req), locationSchema.parse(req.body), req.ip) });
export const updateLocation = async (req: Request, res: Response) => res.json({ data: await catalog.updateLocation(viewer(req), id(req), locationSchema.partial().parse(req.body), req.ip) });
export const deleteLocation = async (req: Request, res: Response) => {
  await catalog.deleteLocation(viewer(req), id(req), req.ip);
  res.status(204).send();
};

// Audit logs
const auditQuery = paginationSchema.extend({
  q: optionalText(120),
  action: optionalText(80),
  targetType: optionalText(40),
  targetId: optionalText(60),
  actorId: z.string().uuid().optional(),
  outcome: z.enum(["SUCCESS", "DENIED", "FAILED"]).optional(),
  dateFrom: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  dateTo: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
});
export const listAudit = async (req: Request, res: Response) => {
  const q = auditQuery.parse(req.query);
  const where: Prisma.AuditLogWhereInput = {
    ...(q.action ? { action: q.action } : {}),
    ...(q.targetType ? { targetType: q.targetType } : {}),
    ...(q.targetId ? { targetId: q.targetId } : {}),
    ...(q.actorId ? { actorId: q.actorId } : {}),
    ...(q.outcome ? { outcome: q.outcome } : {}),
    createdAt: { ...(q.dateFrom ? { gte: new Date(`${q.dateFrom}T00:00:00Z`) } : {}), ...(q.dateTo ? { lte: new Date(`${q.dateTo}T23:59:59Z`) } : {}) },
    ...(q.q ? { OR: [{ action: { contains: q.q, mode: "insensitive" } }, { actor: { displayName: { contains: q.q, mode: "insensitive" } } }, { targetId: { contains: q.q } }] } : {}),
  };
  const [rows, total, actions] = await prisma.$transaction([
    prisma.auditLog.findMany({ where, orderBy: { createdAt: "desc" }, include: { actor: { select: { id: true, displayName: true, email: true } } }, ...paginate(q.page, q.pageSize) }),
    prisma.auditLog.count({ where }),
    prisma.auditLog.findMany({ distinct: ["action"], select: { action: true }, orderBy: { action: "asc" } }),
  ]);
  const result = paged(rows, total, q.page, q.pageSize);
  res.json({ ...result, meta: { ...result.meta, actions: actions.map((a) => a.action) } });
};
export const getAudit = async (req: Request, res: Response) => {
  const row = await prisma.auditLog.findUnique({ where: { id: id(req) }, include: { actor: { select: { id: true, displayName: true, email: true, role: true } } } });
  if (!row) throw new HttpError(404, "NOT_FOUND", "Audit entry not found");
  res.json({ data: row });
};

// Settings (view: admins; edit: Super Admin only)
export const getSettingsHandler = async (_req: Request, res: Response) =>
  res.json({
    data: {
      settings: await getSettings(),
      system: {
        aiEnabled: env.AI_ENABLED, ai: await getAiStatus(true), officeTimezone: env.OFFICE_TIMEZONE,
        maxItemImageBytes: env.MAX_ITEM_IMAGE_BYTES, maxEvidenceBytes: env.MAX_EVIDENCE_BYTES, maxItemImages: env.MAX_ITEM_IMAGES, maxEvidenceFiles: env.MAX_EVIDENCE_FILES,
        sessionTtlDays: env.SESSION_TTL_DAYS, environment: env.NODE_ENV,
      },
    },
  });
export const updateSettings = async (req: Request, res: Response) => {
  const before = await getSettings();
  const value = await saveSettings(settingsSchema.parse(req.body), viewer(req).id);
  await audit({ actorId: viewer(req).id, action: "SETTINGS_UPDATED", targetType: "AppConfig", targetId: "settings", before, after: value, ipAddress: req.ip });
  res.json({ data: value });
};
