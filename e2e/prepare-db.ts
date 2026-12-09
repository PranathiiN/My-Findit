/**
 * Creates (if needed) and resets the isolated `findit_e2e` database, then seeds only the
 * Super Admin + reference catalog. Run by the E2E API web server before it starts.
 */
import { execSync } from "node:child_process";
import path from "node:path";
import pg from "pg";
import { E2E } from "./e2e.config";

const backend = path.resolve(__dirname, "..", "backend");

async function main() {
const admin = new pg.Client({ connectionString: E2E.db.replace("/findit_e2e", "/postgres") });
await admin.connect();
const exists = await admin.query("SELECT 1 FROM pg_database WHERE datname = 'findit_e2e'");
if (exists.rowCount === 0) await admin.query('CREATE DATABASE "findit_e2e"');
await admin.end();
const env = { ...process.env, DATABASE_URL: E2E.db, SUPER_ADMIN_EMAIL: E2E.adminEmail, SUPER_ADMIN_PASSWORD: E2E.adminPassword, SEED_DEMO_DATA: "false", NODE_ENV: "development" };
execSync("npx prisma migrate reset --force --skip-seed --skip-generate", { cwd: backend, env, stdio: "inherit" });
execSync("npx tsx prisma/seed.ts", { cwd: backend, env, stdio: "inherit" });
console.log("[e2e] database ready");
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
