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
  /** Per-account login lockout (always on; independent of the per-IP rate limit). */
  LOGIN_MAX_FAILURES: z.coerce.number().int().min(3).max(50).default(5),
  LOGIN_FAILURE_WINDOW_MINUTES: z.coerce.number().int().min(1).max(1440).default(15),
  LOGIN_LOCK_MINUTES: z.coerce.number().int().min(1).max(1440).default(15),
  /** Email notifications (off by default). See README → "Email notifications". */
  EMAIL_ENABLED: bool.default(false),
  /** smtp = send through SMTP_HOST · log = write a one-line summary to the log instead (no mail server needed) · memory = tests. */
  EMAIL_TRANSPORT: z.enum(["smtp", "log", "memory"]).default("smtp"),
  SMTP_HOST: z.string().default("localhost"),
  /** 1025 = Mailpit / MailHog for local testing; typically 587 (STARTTLS) or 465 (SMTP_SECURE=true) for a real server. */
  SMTP_PORT: z.coerce.number().int().min(1).max(65535).default(1025),
  SMTP_SECURE: bool.default(false),
  SMTP_USER: z.string().default(""),
  SMTP_PASSWORD: z.string().default(""),
  EMAIL_FROM: z.string().min(3).default("FindIt Lost & Found <findit@localhost>"),
  /** Base URL used for links in emails; defaults to FRONTEND_ORIGIN. */
  APP_BASE_URL: z.preprocess((v) => (v === "" ? undefined : v), z.string().url().optional()),
  EMAIL_WORKER_INTERVAL_MS: z.coerce.number().int().min(250).default(5000),
});

const parsed = schema.safeParse(process.env);
if (!parsed.success) {
  console.error("Invalid environment configuration", z.flattenError(parsed.error).fieldErrors);
  throw new Error("Invalid environment configuration");
}
export const env = parsed.data;
if (env.NODE_ENV === "production" && env.EMAIL_ENABLED && env.EMAIL_TRANSPORT === "memory") {
  throw new Error("EMAIL_TRANSPORT=memory is for tests only");
}
export const allowedEmailDomains = env.ALLOWED_EMAIL_DOMAINS.split(",").map((d) => d.trim().toLowerCase()).filter(Boolean);
