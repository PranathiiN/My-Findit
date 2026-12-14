import { Router } from "express";
import rateLimit from "express-rate-limit";
import { env } from "../config/env.js";
import { asyncHandler as h } from "../utils/async-handler.js";
import { requireAdmin, requireAuth, requireSuperAdmin } from "../middleware/auth.middleware.js";
import { parseMultipartData } from "../middleware/validate.middleware.js";
import { evidenceUpload, itemImageUpload } from "../services/storage.service.js";
import * as e from "../controllers/employee.controller.js";
import * as a from "../controllers/admin.controller.js";
import { getFile } from "../controllers/file.controller.js";

const uploadLimiter = rateLimit({ windowMs: 15 * 60_000, limit: 60, standardHeaders: true, legacyHeaders: false, skip: () => !env.RATE_LIMIT_ENABLED, message: { error: { code: "RATE_LIMITED", message: "Too many uploads. Please try again later." } } });
const images = [uploadLimiter, itemImageUpload.array("images"), parseMultipartData];
const evidence = [uploadLimiter, evidenceUpload.array("evidence"), parseMultipartData];

/** Employee-facing API (every signed-in role). */
export const apiRouter = Router();
apiRouter.use(requireAuth);

apiRouter.get("/dashboard", h(e.getDashboard));
apiRouter.get("/categories", h(e.getCategories));
apiRouter.get("/locations", h(e.getLocations));

apiRouter.get("/reports", h(e.listReports));
apiRouter.post("/reports/lost", ...images, h(e.createLost));
apiRouter.post("/reports/found", ...images, h(e.createFound));
apiRouter.get("/reports/similar-found", h(e.similarFound)); // before /reports/:id
apiRouter.get("/reports/:id", h(e.getReport));
apiRouter.patch("/reports/:id", ...images, h(e.updateReport));
apiRouter.post("/reports/:id/withdraw", h(e.withdrawReport));

apiRouter.get("/ai/status", h(e.getAiAssistStatus));
apiRouter.post("/ai/photo-suggestions", uploadLimiter, itemImageUpload.single("image"), h(e.suggestFromPhoto));

apiRouter.get("/matches", h(e.listMyMatches));
apiRouter.get("/matches/:id", h(e.getMatch));
apiRouter.post("/matches/:id/review", h(e.reviewMatch));

apiRouter.post("/claims", ...evidence, h(e.createClaim));
apiRouter.get("/claims", h(e.listMyClaims));
apiRouter.get("/claims/:id", h(e.getClaim));
apiRouter.post("/claims/:id/withdraw", h(e.withdrawClaim));
apiRouter.post("/claims/:id/evidence", ...evidence, h(e.addEvidence));
apiRouter.post("/claims/:id/notes", h(e.addNote));

apiRouter.get("/recoveries/:id", h(e.getRecovery));

apiRouter.get("/notifications", h(e.listNotifications));
apiRouter.get("/notifications/unread-count", h(e.unreadCount));
apiRouter.post("/notifications/read-all", h(e.markAllRead));
apiRouter.patch("/notifications/:id/read", h(e.markRead));
apiRouter.patch("/notifications/:id/unread", h(e.markUnread));

apiRouter.get("/files/:id", h(getFile));

/** Admin API – role enforced on the server for every route (FR-AUTH-06). */
export const adminRouter = Router();
adminRouter.use(requireAuth, requireAdmin);

adminRouter.get("/dashboard", h(a.getDashboard));

adminRouter.get("/reports", h(a.listReports));
adminRouter.get("/reports/:id", h(a.getReport));
adminRouter.patch("/reports/:id", h(a.updateReport));
adminRouter.post("/reports/:id/status", h(a.changeReportStatus));
adminRouter.post("/reports/:id/flag", h(a.flagReport));
adminRouter.post("/reports/:id/refresh-matches", h(a.refreshReportMatches));

adminRouter.get("/matches", h(a.listMatches));
adminRouter.post("/matches/refresh", h(a.refreshMatches));

adminRouter.get("/claims", h(a.listClaims));
adminRouter.post("/claims/:id/start-review", h(a.startReview));
adminRouter.post("/claims/:id/approve", h(a.approveClaim));
adminRouter.post("/claims/:id/reject", h(a.rejectClaim));

adminRouter.get("/recoveries", h(a.listRecoveries));
adminRouter.get("/recoveries/awaiting", h(a.awaitingHandover));
adminRouter.get("/recoveries/:id", h(a.getRecovery));
adminRouter.post("/recoveries", h(a.recordHandover));

adminRouter.get("/users", h(a.listUsers));
adminRouter.get("/users/:id", h(a.getUser));
adminRouter.patch("/users/:id", h(a.updateUser));
adminRouter.patch("/users/:id/status", h(a.setUserStatus));
adminRouter.patch("/users/:id/role", requireSuperAdmin, h(a.setUserRole));
adminRouter.post("/users/:id/revoke-sessions", h(a.revokeSessions));

adminRouter.get("/categories", h(a.listCategories));
adminRouter.post("/categories", h(a.createCategory));
adminRouter.patch("/categories/:id", h(a.updateCategory));
adminRouter.delete("/categories/:id", h(a.deleteCategory));
adminRouter.get("/locations", h(a.listLocations));
adminRouter.post("/locations", h(a.createLocation));
adminRouter.patch("/locations/:id", h(a.updateLocation));
adminRouter.delete("/locations/:id", h(a.deleteLocation));

adminRouter.get("/audit-logs", h(a.listAudit));
adminRouter.get("/audit-logs/:id", h(a.getAudit));

adminRouter.get("/settings", h(a.getSettingsHandler));
adminRouter.put("/settings", requireSuperAdmin, h(a.updateSettings));
