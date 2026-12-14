import { z } from "zod";
import { nullableText, optionalText, paginationSchema } from "../utils/http.js";

const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Use the format YYYY-MM-DD").refine((s) => !Number.isNaN(Date.parse(`${s}T00:00:00Z`)), "Invalid date");
const time = z.preprocess((v) => (v === "" ? null : v), z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Use the format HH:MM").nullable().optional());

export const reportFieldsSchema = z.object({
  name: z.string().trim().min(2, "Item name must be at least 2 characters").max(120),
  categoryId: z.string().uuid("Select a category"),
  description: z.string().trim().min(10, "Description must be at least 10 characters").max(2000),
  brand: nullableText(80),
  color: nullableText(60),
  identifyingMarks: nullableText(500),
  locationId: z.string().uuid("Select a location"),
  eventDate: isoDate,
  approximateTime: time,
  additionalInfo: nullableText(1000),
});

export const createReportSchema = reportFieldsSchema;

/** What has been typed so far on Report Lost – everything but the item name is optional. */
export const similarFoundQuery = z.object({
  name: z.string().trim().min(3, "Type at least 3 characters").max(120),
  categoryId: z.preprocess((v) => (v === "" ? undefined : v), z.string().uuid().optional()),
  locationId: z.preprocess((v) => (v === "" ? undefined : v), z.string().uuid().optional()),
  eventDate: z.preprocess((v) => (v === "" ? undefined : v), isoDate.optional()),
  description: optionalText(2000),
  brand: optionalText(80),
  color: optionalText(60),
});
export const updateReportSchema = reportFieldsSchema.partial().extend({
  removeImageIds: z.array(z.string().uuid()).max(10).optional(),
});

export const reportStatusValues = ["OPEN", "UNDER_REVIEW", "AWAITING_HANDOVER", "RETURNED", "RESOLVED", "CLOSED", "WITHDRAWN", "ARCHIVED"] as const;

export const listReportsQuery = paginationSchema.extend({
  type: z.enum(["LOST", "FOUND"]).optional(),
  q: optionalText(120),
  categoryId: z.string().uuid().optional(),
  locationId: z.string().uuid().optional(),
  status: z.enum(reportStatusValues).optional(),
  dateFrom: isoDate.optional(),
  dateTo: isoDate.optional(),
  sort: z.enum(["newest", "oldest", "eventDesc", "eventAsc", "name"]).default("newest"),
  mine: z.preprocess((v) => v === "true" || v === true, z.boolean()).optional(),
  flagged: z.preprocess((v) => v === "true" || v === true, z.boolean()).optional(),
  creatorId: z.string().uuid().optional(),
});

export const withdrawSchema = z.object({ reason: optionalText(500) });

export const adminUpdateReportSchema = reportFieldsSchema.partial().extend({
  internalNote: nullableText(2000),
});

export const adminStatusSchema = z.object({
  status: z.enum(reportStatusValues),
  reason: z.string().trim().min(3, "Please provide a reason").max(500),
});

export const adminFlagSchema = z.object({
  flagged: z.boolean(),
  reason: optionalText(500),
});
