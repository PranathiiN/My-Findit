/**
 * Cold backup / restore for the embedded local PostgreSQL + uploaded files (PRD NFR-11).
 *
 *   npm run backup                       -> backups/findit-<timestamp>/{pgdata,uploads}
 *   npm run restore -- <backup-folder>   -> replaces backend/.pgdata and backend/uploads
 *
 * PostgreSQL MUST be stopped (copying a live data directory is not a consistent backup).
 * For a hot logical backup with a system-installed PostgreSQL, use pg_dump instead (see docs/operations.md).
 */
import "dotenv/config";
import { existsSync } from "node:fs";
import fs from "node:fs/promises";
import net from "node:net";
import path from "node:path";
import { fileURLToPath } from "node:url";

const backend = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const pgdata = path.resolve(backend, process.env.EMBEDDED_PG_DATA_DIR ?? "./.pgdata");
const uploads = path.resolve(backend, process.env.UPLOAD_DIR ?? "./uploads");
const backupsRoot = path.resolve(backend, "..", "backups");
const port = Number(process.env.EMBEDDED_PG_PORT ?? 5433);

const running = () =>
  new Promise<boolean>((resolve) => {
    const s = net.connect({ host: "127.0.0.1", port }, () => { s.end(); resolve(true); });
    s.on("error", () => resolve(false));
  });

async function backup() {
  if (await running()) throw new Error(`PostgreSQL is running on port ${port}. Stop \`npm run db\` (Ctrl+C) before a cold backup.`);
  if (!existsSync(pgdata)) throw new Error(`No data directory at ${pgdata}`);
  const stamp = new Date().toISOString().replace(/[:.]/g, "-").slice(0, 19);
  const target = path.join(backupsRoot, `findit-${stamp}`);
  await fs.mkdir(target, { recursive: true });
  await fs.cp(pgdata, path.join(target, "pgdata"), { recursive: true });
  if (existsSync(uploads)) await fs.cp(uploads, path.join(target, "uploads"), { recursive: true });
  await fs.writeFile(path.join(target, "BACKUP.json"), JSON.stringify({ createdAt: new Date().toISOString(), pgdata, uploads }, null, 2));
  console.log(`[backup] Created ${target}`);
}

async function restore(source?: string) {
  if (!source) throw new Error("Usage: npm run restore -- <backup-folder>");
  const src = path.resolve(source);
  if (!existsSync(path.join(src, "pgdata", "PG_VERSION"))) throw new Error(`${src} is not a FindIt backup (pgdata/PG_VERSION missing)`);
  if (await running()) throw new Error(`PostgreSQL is running on port ${port}. Stop it before restoring.`);
  const safety = `${pgdata}.before-restore-${Date.now()}`;
  if (existsSync(pgdata)) await fs.rename(pgdata, safety);
  await fs.cp(path.join(src, "pgdata"), pgdata, { recursive: true });
  if (existsSync(path.join(src, "uploads"))) {
    await fs.rm(uploads, { recursive: true, force: true });
    await fs.cp(path.join(src, "uploads"), uploads, { recursive: true });
  }
  console.log(`[restore] Restored from ${src}. Previous data directory kept at ${safety} (delete it once verified).`);
}

const [cmd, arg] = process.argv.slice(2);
(cmd === "restore" ? restore(arg) : backup()).catch((e) => {
  console.error(`[${cmd ?? "backup"}] ${(e as Error).message}`);
  process.exit(1);
});
