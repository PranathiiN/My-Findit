import type { Request, Response } from "express";
import { prisma } from "../config/prisma.js";
import { HttpError } from "../utils/http-error.js";
import { idParam } from "../utils/http.js";
import { logger } from "../utils/logger.js";
import { EMPLOYEE_VISIBLE } from "../services/report.service.js";
import { resolveStoragePath } from "../services/storage.service.js";
import { isAdminRole } from "../utils/roles.js";

/**
 * All uploads are served through this authorised endpoint – nothing is statically mounted.
 * - Item images: any signed-in user who can see the report (an image with no report: only its uploader).
 * - Claim evidence: ONLY the claimant and Admin/Super Admin (FR-CLAIM-02, NFR-02).
 */
export async function getFile(req: Request, res: Response) {
  const { id } = idParam.parse(req.params);
  const user = req.auth!.user;
  const admin = isAdminRole(user.role);
  const file = await prisma.fileAsset.findUnique({ where: { id }, include: { report: true, claim: true } });
  if (!file) throw new HttpError(404, "NOT_FOUND", "File not found");

  if (file.kind === "CLAIM_EVIDENCE") {
    if (!admin && file.claim?.claimantId !== user.id) {
      logger.security("evidence_access_denied", { fileId: id, userId: user.id });
      throw new HttpError(404, "NOT_FOUND", "File not found");
    }
  } else if (!admin) {
    const visible = file.report
      ? file.report.creatorId === user.id || EMPLOYEE_VISIBLE.includes(file.report.status)
      : file.uploaderId === user.id;
    if (!visible) throw new HttpError(404, "NOT_FOUND", "File not found");
  }

  res.setHeader("Content-Type", file.mimeType);
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("Cache-Control", "private, max-age=3600");
  res.setHeader("Content-Security-Policy", "default-src 'none'; img-src 'self'; style-src 'unsafe-inline'; sandbox");
  const disposition = file.mimeType === "application/pdf" || req.query.download === "1" ? "attachment" : "inline";
  res.setHeader("Content-Disposition", `${disposition}; filename="${file.originalName.replace(/"/g, "")}"`);
  res.sendFile(resolveStoragePath(file.kind, file.storageName), (err) => {
    if (err && !res.headersSent) res.status(404).json({ error: { code: "NOT_FOUND", message: "File not found" } });
  });
}
