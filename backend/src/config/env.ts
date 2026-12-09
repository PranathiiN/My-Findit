import "dotenv/config";
import { z } from "zod";

const bool = z.preprocess((v) => (typeof v === "string" ? ["1", "true", "yes", "on"].includes(v.toLowerCase()) : v), z.boolean());

const schema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  PORT: z.coerce.number().int().min(1).max(65535).default(4000),
  DATABASE_URL: z.string().regex(/^postgres(ql)?:\/\//, "DATABASE_URL must be a PostgreSQL connection string"),
  FRONTEND_ORIGIN: z.string().url().default("http://localhost:5173"),
  SESSION_COOKIE_NAME: z.string().min(1).default("findit_session"),
  SESSION_TTL_DAYS: z.coerce.number().int().min(1).max(30).default(7),
  PASSWORD_RESET_TTL_MINUTES: z.coerce.number().int().min(5).max(60).default(30),
  UPLOAD_DIR: z.string().default("./uploads"),
  MAX_ITEM_IMAGE_BYTES: z.coerce.number().int().positive().default(5 * 1024 * 1024),
  MAX_EVIDENCE_BYTES: z.coerce.number().int().positive().default(10 * 1024 * 1024),
  MAX_ITEM_IMAGES: z.coerce.number().int().min(1).max(10).default(3),
  MAX_EVIDENCE_FILES: z.coerce.number().int().min(1).max(10).default(5),
  OFFICE_TIMEZONE: z.string().default("UTC"),
  ALLOWED_EMAIL_DOMAINS: z.string().default(""),
  AI_ENABLED: bool.default(false),
  AI_SERVICE_URL: z.string().url().default("http://127.0.0.1:8001"),
  AI_TIMEOUT_MS: z.coerce.number().int().positive().default(8000),
  MATCH_THRESHOLD: z.coerce.number().int().min(1).max(100).default(55),
  MATCH_WORKER_INTERVAL_MS: z.coerce.number().int().min(250).default(3000),
  MATCH_WORKER_ENABLED: bool.default(true),
  RATE_LIMIT_ENABLED: bool.default(true),
});

const parsed = schema.safeParse(process.env);
if (!parsed.success) {
  console.error("Invalid environment configuration", z.flattenError(parsed.error).fieldErrors);
  throw new Error("Invalid environment configuration");
}
export const env = parsed.data;
export const allowedEmailDomains = env.ALLOWED_EMAIL_DOMAINS.split(",").map((d) => d.trim().toLowerCase()).filter(Boolean);
