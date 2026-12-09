import { z } from "zod";

/** Standard pagination query parameters: ?page=1&pageSize=12 */
export const paginationSchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(12),
});

export function paginate(page: number, pageSize: number) {
  return { skip: (page - 1) * pageSize, take: pageSize };
}

/** Consistent paginated response envelope. */
export function paged<T>(items: T[], total: number, page: number, pageSize: number) {
  return { data: items, meta: { page, pageSize, total, totalPages: Math.max(1, Math.ceil(total / pageSize)) } };
}

export const idParam = z.object({ id: z.string().uuid("Invalid identifier") });

/** Treat empty strings from forms as undefined. */
export const optionalText = (max: number) =>
  z.preprocess((v) => (typeof v === "string" && v.trim() === "" ? undefined : v), z.string().trim().max(max).optional());

export const nullableText = (max: number) =>
  z.preprocess((v) => (typeof v === "string" && v.trim() === "" ? null : v), z.string().trim().max(max).nullable().optional());

export function reportRef(type: "LOST" | "FOUND", refNo: number) {
  return `${type === "LOST" ? "L" : "F"}-${String(refNo).padStart(5, "0")}`;
}
export const claimRef = (refNo: number) => `C-${String(refNo).padStart(5, "0")}`;
export const recoveryRef = (refNo: number) => `R-${String(refNo).padStart(5, "0")}`;
