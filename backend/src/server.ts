import { createApp } from "./app.js";
import { env } from "./config/env.js";
import { prisma } from "./config/prisma.js";
import { startMatchWorker, stopMatchWorker } from "./services/matching/match.service.js";
import { startEmailWorker, stopEmailWorker } from "./services/email/email.service.js";
import { logger } from "./utils/logger.js";

async function waitForDatabase(attempts = 30) {
  for (let i = 1; i <= attempts; i++) {
    try {
      await prisma.$queryRaw`SELECT 1`;
      return;
    } catch {
      if (i === 1) logger.warn("Waiting for PostgreSQL… (start it with `npm run db`)");
      await new Promise((r) => setTimeout(r, 1000));
    }
  }
  throw new Error("PostgreSQL is not reachable. Check DATABASE_URL and that the database is running.");
}

async function main() {
  await waitForDatabase();
  const server = createApp().listen(env.PORT, () => logger.info(`FindIt API listening on http://localhost:${env.PORT} (docs: /api/docs)`));
  startMatchWorker();
  startEmailWorker();
  let stopping = false;
  const shutdown = async (signal: string) => {
    if (stopping) return;
    stopping = true;
    logger.info("Shutting down", { signal });
    // Hard deadline so a stuck request or job can never keep the process alive forever.
    setTimeout(() => {
      logger.error("Shutdown timed out – forcing exit");
      process.exit(1);
    }, 15_000).unref();
    // 1. Stop accepting connections and let in-flight requests finish.
    const closed = new Promise<void>((resolve) => server.close(() => resolve()));
    server.closeIdleConnections();
    await closed;
    // 2. Let a matching batch that is already running finish (it is retried later if cut short).
    if (!(await stopMatchWorker())) logger.warn("Matching batch still running at shutdown; it will be retried on next start");
    if (!(await stopEmailWorker())) logger.warn("Email batch still sending at shutdown; unsent emails are retried on next start");
    // 3. Close the database pool.
    await prisma.$disconnect();
    process.exit(0);
  };
  process.on("SIGINT", () => void shutdown("SIGINT"));
  process.on("SIGTERM", () => void shutdown("SIGTERM"));
}

main().catch((error) => {
  logger.error("Failed to start", { error });
  process.exit(1);
});
