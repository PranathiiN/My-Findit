import { createApp } from "./app.js";
import { env } from "./config/env.js";
import { prisma } from "./config/prisma.js";
import { startMatchWorker, stopMatchWorker } from "./services/matching/match.service.js";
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
  const shutdown = async () => {
    stopMatchWorker();
    server.close();
    await prisma.$disconnect();
    process.exit(0);
  };
  process.on("SIGINT", shutdown);
  process.on("SIGTERM", shutdown);
}

main().catch((error) => {
  logger.error("Failed to start", { error });
  process.exit(1);
});
