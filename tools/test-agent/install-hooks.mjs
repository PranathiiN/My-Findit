#!/usr/bin/env node
/**
 * Points git at the versioned .githooks folder so the post-commit test run is active for this checkout.
 * Runs automatically on `npm install` (the "prepare" script) and can be re-run with `npm run hooks:install`.
 * Does nothing outside a git checkout or when FINDIT_NO_HOOKS=1 (e.g. CI).
 */
import { execFileSync } from "node:child_process";
import { chmodSync, existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const quiet = process.argv.includes("--quiet");
if (process.env.CI || /^(1|true)$/i.test(process.env.FINDIT_NO_HOOKS ?? "")) process.exit(0);
if (!existsSync(path.join(root, ".git"))) process.exit(0);
try {
  execFileSync("git", ["config", "core.hooksPath", ".githooks"], { cwd: root, stdio: "ignore" });
  if (process.platform !== "win32") chmodSync(path.join(root, ".githooks", "post-commit"), 0o755);
  if (!quiet) console.log("Git hooks installed: every commit now runs the FindIt test agent in the background.\nTurn off with: git config --unset core.hooksPath");
} catch (error) {
  if (!quiet) console.warn(`Could not install git hooks: ${error.message}`);
}
