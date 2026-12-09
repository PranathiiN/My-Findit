import type { NextFunction, Request, Response } from "express";
import { z, type ZodType } from "zod";
import { HttpError } from "../utils/http-error.js";

export const validateBody = (schema: ZodType) => (req: Request, _res: Response, next: NextFunction) => {
  const result = schema.safeParse(req.body);
  if (!result.success) return next(new HttpError(400, "VALIDATION_ERROR", "Request validation failed", z.flattenError(result.error).fieldErrors));
  req.body = result.data;
  next();
};

/** Multipart forms send structured fields as a JSON string in the `data` field. */
export const parseMultipartData = (req: Request, _res: Response, next: NextFunction) => {
  if (typeof req.body?.data === "string") {
    try {
      req.body = JSON.parse(req.body.data);
    } catch {
      return next(new HttpError(400, "MALFORMED_JSON", "The data field must be valid JSON"));
    }
  }
  next();
};
