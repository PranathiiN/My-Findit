import { z } from "zod";
import { nullableText, optionalText, paginationSchema } from "../utils/http.js";

export const claimStatusValues = ["PENDING", "UNDER_REVIEW", "APPROVED", "REJECTED", "COMPLETED", "WITHDRAWN"] as const;

export const createClaimSchema = z.object({
  foundReportId: z.string().uuid(),
  lostReportId: z.preprocess((v) => (v === "" ? undefined : v), z.string().uuid().optional()),
  explanation: z.string().trim().min(20, "Please explain in at least 20 characters why this item is yours").max(3000),
  supportingInfo: nullableText(2000),
  declaration: z.literal(true, { error: "You must confirm the information is accurate" }),
});

export const listClaimsQuery = paginationSchema.extend({
  status: z.enum(claimStatusValues).optional(),
  q: optionalText(120),
  foundReportId: z.string().uuid().optional(),
  sort: z.enum(["newest", "oldest"]).default("newest"),
  conflictsOnly: z.preprocess((v) => v === "true" || v === true, z.boolean()).optional(),
});

export const decisionSchema = z.object({ reason: optionalText(1000) });
export const rejectSchema = z.object({ reason: z.string().trim().min(5, "A rejection reason is required (min 5 characters)").max(1000) });
export const noteSchema = z.object({
  body: z.string().trim().min(2).max(2000),
  visibleToClaimant: z.boolean().default(false),
});

export const handoverSchema = z.object({
  claimId: z.string().uuid(),
  handedOverAt: z.string().datetime({ offset: true, message: "Provide a valid date and time" }),
  recipientName: z.string().trim().min(2).max(120),
  identityVerified: z.literal(true, { error: "Confirm that the recipient's identity was verified" }),
  notes: nullableText(2000),
  lostReportId: z.preprocess((v) => (v === "" ? undefined : v), z.string().uuid().optional()),
});

export const listRecoveriesQuery = paginationSchema.extend({
  q: optionalText(120),
  dateFrom: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  dateTo: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
});
