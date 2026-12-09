import type { NextFunction, Request, Response } from "express";
import multer from "multer";
import { Prisma } from "@prisma/client";
import { z } from "zod";
import { HttpError } from "../utils/http-error.js";
import { logger } from "../utils/logger.js";

export function notFound(_req: Request, res: Response) {
  res.status(404).json({ error: { code: "NOT_FOUND", message: "Resource not found" } });
}

export function errorHandler(error: unknown, req: Request, res: Response, _next: NextFunction) {
  if (error instanceof HttpError) {
    if (error.status === 403) logger.security("forbidden", { path: req.path, method: req.method, userId: req.auth?.user.id });
    return res.status(error.status).json({ error: { code: error.code, message: error.message, details: error.details } });
  }
  if (error instanceof z.ZodError) {
    return res.status(400).json({ error: { code: "VALIDATION_ERROR", message: "Request validation failed", details: z.flattenError(error).fieldErrors } });
  }
  if (error instanceof multer.MulterError) {
    const message = error.code === "LIMIT_FILE_SIZE" ? "File is larger than the allowed maximum size"
      : error.code === "LIMIT_FILE_COUNT" || error.code === "LIMIT_UNEXPECTED_FILE" ? "Too many files or unexpected file field"
      : "File upload failed";
    return res.status(400).json({ error: { code: "UPLOAD_REJECTED", message } });
  }
  if (error instanceof SyntaxError && "body" in (error as object)) {
    return res.status(400).json({ error: { code: "MALFORMED_JSON", message: "Request body is not valid JSON" } });
  }
  if (error instanceof Prisma.PrismaClientKnownRequestError) {
    if (error.code === "P2002") return res.status(409).json({ error: { code: "DUPLICATE", message: "A record with these details already exists" } });
    if (error.code === "P2025") return res.status(404).json({ error: { code: "NOT_FOUND", message: "Resource not found" } });
    if (error.code === "P2003") return res.status(409).json({ error: { code: "IN_USE", message: "This record is referenced by other records" } });
  }
  logger.error("Unhandled error", { path: req.path, method: req.method, error });
  res.status(500).json({ error: { code: "INTERNAL_ERROR", message: "An unexpected error occurred" } });
}
