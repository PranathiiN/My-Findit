import cookieParser from "cookie-parser";
import cors from "cors";
import express from "express";
import helmet from "helmet";
import rateLimit from "express-rate-limit";
import swaggerUi from "swagger-ui-express";
import { env } from "./config/env.js";
import { prisma } from "./config/prisma.js";
import { errorHandler, notFound } from "./middleware/error.middleware.js";
import { authRouter, profileRouter } from "./routes/auth.routes.js";
import { adminRouter, apiRouter } from "./routes/api.routes.js";
import { openApiSpec } from "./docs/openapi.js";

export function createApp() {
  const app = express();
  app.disable("x-powered-by");
  app.set("trust proxy", "loopback");
  app.use(helmet({ crossOriginResourcePolicy: { policy: "same-site" } }));
  app.use(cors({ origin: env.FRONTEND_ORIGIN, credentials: true }));
  app.use(express.json({ limit: "1mb" }));
  app.use(cookieParser());

  // CSRF defence-in-depth: state-changing requests must come from the configured frontend origin
  // (in addition to SameSite=Lax cookies).
  app.use((req, res, next) => {
    if (["GET", "HEAD", "OPTIONS"].includes(req.method)) return next();
    const origin = req.get("origin");
    const localDev = env.NODE_ENV !== "production" && !!origin && /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin);
    if (origin && origin !== env.FRONTEND_ORIGIN && !localDev) {
      return res.status(403).json({ error: { code: "INVALID_ORIGIN", message: "Request origin not allowed" } });
    }
    next();
  });

  app.use("/api", rateLimit({ windowMs: 15 * 60_000, limit: 1500, standardHeaders: true, legacyHeaders: false, skip: () => !env.RATE_LIMIT_ENABLED }));

  app.get("/api/health", async (_req, res) => {
    const db = await prisma.$queryRaw`SELECT 1`.then(() => "ok").catch(() => "unavailable");
    res.status(db === "ok" ? 200 : 503).json({ data: { status: db === "ok" ? "ok" : "degraded", database: db, aiEnabled: env.AI_ENABLED } });
  });
  app.get("/api/openapi.json", (_req, res) => res.json(openApiSpec));
  app.use("/api/docs", helmet({ contentSecurityPolicy: false }), swaggerUi.serve, swaggerUi.setup(openApiSpec, { customSiteTitle: "FindIt API" }));

  app.use("/api/auth", authRouter);
  app.use("/api/profile", profileRouter);
  app.use("/api/admin", adminRouter);
  app.use("/api", apiRouter);
  app.use(notFound);
  app.use(errorHandler);
  return app;
}
