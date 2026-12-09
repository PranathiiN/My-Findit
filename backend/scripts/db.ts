/**
 * Local PostgreSQL manager for development and tests.
 *
 * Uses the open-source `embedded-postgres` package, which runs real PostgreSQL
 * binaries from inside the project (no system install, no admin rights, no cloud).
 * If you prefer a system-installed PostgreSQL, skip this script and point
 * DATABASE_URL in backend/.env at your own server instead.
 *
 * Usage:
 *   tsx scripts/db.ts start   -> initialise (first run), start, create databases, keep running
 *   tsx scripts/db.ts status  -> report whether the server accepts connections
 */
import "dotenv/config";
import { existsSync } from "node:fs";
import net from "node:net";
import path from "node:path";
import { fileURLToPath } from "node:url";
import EmbeddedPostgres from "embedded-postgres";

const here = path.dirname(fileURLToPath(import.meta.url));
const dataDir = path.resolve(here, "..", process.env.EMBEDDED_PG_DATA_DIR ?? "./.pgdata");
const port = Number(process.env.EMBEDDED_PG_PORT ?? 5433);
const user = process.env.EMBEDDED_PG_USER ?? "findit";
const password = process.env.EMBEDDED_PG_PASSWORD ?? "findit_local_dev";
const databases = (process.env.EMBEDDED_PG_DATABASES ?? "findit,findit_test,findit_e2e").split(",").map((d) => d.trim()).filter(Boolean);

function portOpen(): Promise<boolean> {
  return new Promise((resolve) => {
    const socket = net.connect({ host: "127.0.0.1", port }, () => { socket.end(); resolve(true); });
    socket.on("error", () => resolve(false));
  });
}

async function start() {
  if (await portOpen()) {
    console.log(`[db] Something is already listening on port ${port}; assuming PostgreSQL is already running.`);
    // Stay alive so `concurrently -k` in `npm run dev` doesn't stop the API/web when this process exits.
    setInterval(() => {}, 1 << 30);
    return;
  }
  const pg = new EmbeddedPostgres({ databaseDir: dataDir, user, password, port, persistent: true, onLog: () => {}, onError: (e) => console.error("[db]", String(e)) });
  if (!existsSync(path.join(dataDir, "PG_VERSION"))) {
    console.log(`[db] Initialising new PostgreSQL cluster in ${dataDir}`);
    await pg.initialise();
  }
  await pg.start();
  const client = pg.getPgClient();
  await client.connect();
  for (const db of databases) {
    const exists = await client.query("SELECT 1 FROM pg_database WHERE datname = $1", [db]);
    if (exists.rowCount === 0) {
      await client.query(`CREATE DATABASE "${db.replace(/"/g, "")}"`);
      console.log(`[db] Created database ${db}`);
    }
  }
  await client.end();
  console.log(`[db] PostgreSQL ready on postgresql://${user}:***@localhost:${port} (databases: ${databases.join(", ")})`);
  const stop = async () => { console.log("[db] Stopping PostgreSQL…"); await pg.stop(); process.exit(0); };
  process.on("SIGINT", stop);
  process.on("SIGTERM", stop);
  // Keep the process alive while PostgreSQL runs.
  setInterval(() => {}, 1 << 30);
}

async function status() {
  const open = await portOpen();
  console.log(open ? `[db] PostgreSQL is accepting connections on ${port}` : `[db] PostgreSQL is NOT running on ${port}`);
  process.exit(open ? 0 : 1);
}

const command = process.argv[2] ?? "start";
(command === "status" ? status() : start()).catch((error) => { console.error("[db] Failed:", error); process.exit(1); });
