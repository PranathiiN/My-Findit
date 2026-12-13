#!/usr/bin/env node
/**
 * Called by .githooks/post-commit. Starts the test agent in a detached background process and returns at
 * once, so `git commit` is never slowed down. The background runner opens the report when it finishes.
 */
import { spawn, execFileSync } from "node:child_process";
import { existsSync, mkdirSync, openSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, "..", "..");

if (/^(1|true|yes)$/i.test(process.env.FINDIT_SKIP_TESTS ?? "")) process.exit(0);

// Don't test every intermediate commit of a rebase, merge, cherry-pick or revert sequence.
try {
  const gitDir = path.resolve(root, execFileSync("git", ["rev-parse", "--git-dir"], { cwd: root, encoding: "utf8" }).trim());
  if (["rebase-merge", "rebase-apply", "MERGE_HEAD", "CHERRY_PICK_HEAD", "REVERT_HEAD"].some((f) => existsSync(path.join(gitDir, f)))) process.exit(0);
} catch {
  process.exit(0); // not a git checkout
}

mkdirSync(path.join(root, "test-reports"), { recursive: true });
const log = openSync(path.join(root, "test-reports", "hook.log"), "a");
const child = spawn(process.execPath, [path.join(here, "runner.mjs")], { cwd: root, detached: true, stdio: ["ignore", log, log], windowsHide: true, env: process.env });
child.unref();
console.log("FindIt test agent started in the background – the report opens in your browser when it's done (about 3–4 minutes).");
console.log("  Progress: test-reports/hook.log   ·   All runs: test-reports/index.html");
