import "dotenv/config";
import { execSync } from "node:child_process";
import { rmSync } from "node:fs";

/** Apply migrations to the dedicated test database once per run. */
export default function setup() {
  const url = process.env.TEST_DATABASE_URL;
  if (!url) throw new Error("TEST_DATABASE_URL must be set in backend/.env for tests");
  if (url === process.env.DATABASE_URL) throw new Error("TEST_DATABASE_URL must differ from DATABASE_URL – tests truncate all tables");
  execSync("npx prisma migrate deploy", { env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
  return () => rmSync("./uploads-test", { recursive: true, force: true });
}
