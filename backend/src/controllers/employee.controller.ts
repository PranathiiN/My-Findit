import type { Request, Response } from "express";
import { z } from "zod";
import { idParam, paginationSchema } from "../utils/http.js";
import * as reports from "../services/report.service.js";
import * as matches from "../services/matching/match.service.js";
import * as claims from "../services/claim.service.js";
import * as notifications from "../services/notification.service.js";
import * as catalog from "../services/catalog.service.js";
import * as dashboard from "../services/dashboard.service.js";
import * as recovery from "../services/recovery.service.js";
import * as ai from "../services/ai.service.js";
import * as storage from "../services/storage.service.js";
import { HttpError } from "../utils/http-error.js";
import { createReportSchema, listReportsQuery, similarFoundQuery, updateReportSchema, withdrawSchema } from "../validators/report.validators.js";
import * as similar from "../services/similar.service.js";
import { createClaimSchema, listClaimsQuery, noteSchema } from "../validators/claim.validators.js";

const viewer = (req: Request) => req.auth!.user;
const files = (req: Request) => (req.files as Express.Multer.File[] | undefined) ?? [];
const id = (req: Request) => idParam.parse(req.params).id;

// Dashboard
export const getDashboard = async (req: Request, res: Response) => res.json({ data: await dashboard.employeeDashboard(viewer(req).id) });

// Catalog (active entries for forms)
export const getCategories = async (_req: Request, res: Response) => res.json({ data: await catalog.listCategories(false) });
export const getLocations = async (_req: Request, res: Response) => res.json({ data: await catalog.listLocations(false) });

// Reports
/** "Is it one of these?" – found items resembling a lost report that is still being written. */
export const similarFound = async (req: Request, res: Response) => res.json({ data: await similar.findSimilarFound(viewer(req), similarFoundQuery.parse(req.query)) });
export const createLost = async (req: Request, res: Response) =>
  res.status(201).json({ data: await reports.createReport(viewer(req), "LOST", createReportSchema.parse(req.body), files(req), req.ip) });
export const createFound = async (req: Request, res: Response) =>
  res.status(201).json({ data: await reports.createReport(viewer(req), "FOUND", createReportSchema.parse(req.body), files(req), req.ip) });
export const listReports = async (req: Request, res: Response) => res.json(await reports.listReports(viewer(req), listReportsQuery.parse(req.query), "browse"));
export const getReport = async (req: Request, res: Response) => res.json({ data: await reports.getReport(viewer(req), id(req)) });
export const updateReport = async (req: Request, res: Response) =>
  res.json({ data: await reports.updateReport(viewer(req), id(req), updateReportSchema.parse(req.body), files(req), req.ip) });
export const withdrawReport = async (req: Request, res: Response) =>
  res.json({ data: await reports.withdrawReport(viewer(req), id(req), withdrawSchema.parse(req.body ?? {}).reason, req.ip) });

// Matches
const myMatchesQuery = paginationSchema.extend({ reportId: z.string().uuid().optional(), includeDismissed: z.preprocess((v) => v === "true", z.boolean()).optional() });
export const listMyMatches = async (req: Request, res: Response) => res.json(await matches.listMatchesForUser(viewer(req), myMatchesQuery.parse(req.query)));
export const getMatch = async (req: Request, res: Response) => res.json({ data: await matches.getMatch(viewer(req), id(req)) });
const reviewSchema = z.object({ action: z.enum(["DISMISS", "RESTORE", "CONFIRM"]), note: z.string().trim().max(500).optional() });
export const reviewMatch = async (req: Request, res: Response) => {
  const body = reviewSchema.parse(req.body);
  await matches.reviewMatch(viewer(req), id(req), body.action, body.note, req.ip);
  res.json({ data: await matches.getMatch(viewer(req), id(req)) });
};

// Claims
export const createClaim = async (req: Request, res: Response) =>
  res.status(201).json({ data: await claims.createClaim(viewer(req), createClaimSchema.parse(req.body), files(req), req.ip) });
export const listMyClaims = async (req: Request, res: Response) => res.json(await claims.listMyClaims(viewer(req), listClaimsQuery.parse(req.query)));
export const getClaim = async (req: Request, res: Response) => res.json({ data: await claims.getClaim(viewer(req), id(req)) });
export const withdrawClaim = async (req: Request, res: Response) => res.json({ data: await claims.withdrawClaim(viewer(req), id(req), req.ip) });
export const addEvidence = async (req: Request, res: Response) => res.json({ data: await claims.addEvidence(viewer(req), id(req), files(req), req.ip) });
export const addNote = async (req: Request, res: Response) => {
  const body = noteSchema.parse(req.body);
  res.status(201).json({ data: await claims.addNote(viewer(req), id(req), body.body, body.visibleToClaimant, req.ip) });
};

// Recovery (employee view of own recoveries)
export const getRecovery = async (req: Request, res: Response) => res.json({ data: await recovery.getRecoveryForViewer(viewer(req), id(req)) });

// Notifications
const notifQuery = paginationSchema.extend({ unread: z.preprocess((v) => v === "true", z.boolean()).optional() });
export const listNotifications = async (req: Request, res: Response) => res.json(await notifications.listNotifications(viewer(req).id, notifQuery.parse(req.query)));
export const unreadCount = async (req: Request, res: Response) => res.json({ data: { count: await notifications.unreadCount(viewer(req).id) } });
export const markRead = async (req: Request, res: Response) => res.json({ data: await notifications.markRead(viewer(req).id, id(req)) });
export const markUnread = async (req: Request, res: Response) => res.json({ data: await notifications.markUnread(viewer(req).id, id(req)) });
export const markAllRead = async (req: Request, res: Response) => res.json({ data: { updated: await notifications.markAllRead(viewer(req).id) } });

// AI pre-fill for the report forms (optional; never required to submit a report)
export const getAiAssistStatus = async (_req: Request, res: Response) => {
  const status = await ai.getAiStatus();
  res.json({ data: { photoSuggestions: status.enabled && status.reachable } });
};
export const suggestFromPhoto = async (req: Request, res: Response) => {
  if (!req.file) throw new HttpError(400, "VALIDATION_ERROR", "Attach one photo in the 'image' field");
  const image = await storage.prepareImageForAnalysis(req.file);
  res.json({ data: await ai.suggestFromPhoto(image) });
};
