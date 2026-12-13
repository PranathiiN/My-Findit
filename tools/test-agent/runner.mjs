#!/usr/bin/env node
/**
 * Background runner for the post-commit hook. Runs the test agent for the latest commit and opens the report.
 * Only one run at a time: if you commit again while a run is in progress, a single follow-up run is queued
 * and tests the newest commit when the current run finishes (intermediate commits are not re-tested).
 */
import { spawnSync } from "node:child_process";
import { existsSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, "..", "..");
const lock = path.join(root, "test-reports", ".agent.lock");
const pending = path.join(root, "test-reports", ".agent.pending");
const stamp = () => new Date().toLocaleString();

function alive(pid) {
  try { process.kill(pid, 0); return true; } catch (e) { return e.code === "EPERM"; }
}

function acquire() {
  try {
    writeFileSync(lock, String(process.pid), { flag: "wx" });
    return true;
  } catch {
    const holder = Number(readFileSync(lock, "utf8")) || 0;
    if (holder && alive(holder)) return false;
    rmSync(lock, { force: true }); // stale lock from a crashed run
    return acquire();
  }
}

if (!acquire()) {
  writeFileSync(pending, new Date().toISOString());
  console.log(`[${stamp()}] A test run is already in progress – queued one more run for the newest commit.`);
  process.exit(0);
}

try {
  do {
    rmSync(pending, { force: true });
    const args = [path.join(here, "index.mjs"), "--commit", "--open"];
    if (!/^(0|false|no)$/i.test(process.env.FINDIT_HOOK_E2E ?? "")) args.push("--e2e");
    console.log(`\n[${stamp()}] Running: node ${args.map((a) => path.relative(root, a) || a).join(" ")}`);
    const r = spawnSync(process.execPath, args, { cwd: root, stdio: "inherit", windowsHide: true, env: { ...process.env, FORCE_COLOR: "0" } });
    console.log(`[${stamp()}] Finished with exit code ${r.status}`);
  } while (existsSync(pending));
} finally {
  rmSync(lock, { force: true });
}
