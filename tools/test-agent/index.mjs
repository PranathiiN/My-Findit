#!/usr/bin/env node
/**
 * FindIt test agent
 * -----------------
 * One command that checks the environment, runs every test suite, diagnoses common failures and writes a
 * report (HTML + Markdown + JSON) listing every test case with its result.
 *
 *   npm run test:agent                  # typecheck + backend + frontend
 *   npm run test:agent -- --e2e         # also run the Playwright end-to-end workflows
 *   npm run test:agent -- --only=frontend,backend --no-typecheck
 *
 * Options
 *   --e2e              include Playwright E2E (needs `npx playwright install chromium` once)
 *   --only=a,b         run only these stages: typecheck, backend, frontend, e2e
 *   --no-typecheck     skip the TypeScript checks
 *   --out=<dir>        report folder (default: test-reports/<timestamp>[-<commit>])
 *   --commit           label the run with the current git commit (used by the post-commit hook)
 *   --open             open the HTML report in the default browser when done
 *
 * Exit code: 0 when every stage that ran passed, 1 otherwise (usable in CI).
 */
import { execFileSync, spawn } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import net from "node:net";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { buildCatalog } from "./catalog.mjs";
import { writeReports } from "./report.mjs";
import { updateHistory } from "./history.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const args = parseArgs(process.argv.slice(2));
const startedAt = new Date();
const stamp = startedAt.toISOString().replace(/[:T]/g, "-").slice(0, 19);
const commit = args.commit ? gitCommit() : null;
const outDir = path.resolve(root, args.out ?? path.join("test-reports", commit ? `${stamp}-${commit.short}` : stamp));
mkdirSync(outDir, { recursive: true });

const ALL_STAGES = ["typecheck", "backend", "frontend", "e2e"];
const wanted = new Set(args.only ? args.only.split(",").map((s) => s.trim()) : ALL_STAGES.filter((s) => s !== "e2e" || args.e2e));
if (args["no-typecheck"]) wanted.delete("typecheck");

const color = (c, s) => (process.stdout.isTTY ? `\x1b[${c}m${s}\x1b[0m` : s);
const log = (s = "") => console.log(s);
const icon = { pass: color(32, "✔"), fail: color(31, "✖"), warn: color(33, "!"), skip: color(90, "–") };

log(color(1, "\nFindIt test agent"));
if (commit) log(color(90, `Commit ${commit.short} on ${commit.branch}: ${commit.subject}`));
log(color(90, `Report folder: ${path.relative(root, outDir)}\n`));

// ------------------------------------------------------------------ 1. preflight
const env = readDotEnv(path.join(root, "backend", ".env"));
const preflight = [];
const check = (name, status, detail, hint) => {
  preflight.push({ name, status, detail, hint });
  log(`  ${icon[status]} ${name}${detail ? color(90, ` – ${detail}`) : ""}`);
  if (hint && status !== "pass") log(color(90, `      → ${hint}`));
};

log(color(1, "Preflight"));
const nodeMajor = Number(process.versions.node.split(".")[0]);
check("Node.js 20+", nodeMajor >= 20 ? "pass" : "fail", `v${process.versions.node}`, "Install Node.js 20 or newer");
check("Dependencies installed", existsSync(path.join(root, "node_modules")) ? "pass" : "fail", null, "Run `npm install` in the project root");
const hasEnv = existsSync(path.join(root, "backend", ".env"));
check("backend/.env present", hasEnv ? "pass" : "fail", null, "Copy backend/.env.example to backend/.env");
const testDb = env.TEST_DATABASE_URL;
const dbOk = !!testDb && testDb !== env.DATABASE_URL;
check("TEST_DATABASE_URL configured", dbOk ? "pass" : "fail", testDb ? redact(testDb) : "missing", "Set TEST_DATABASE_URL (different from DATABASE_URL) in backend/.env");
if (testDb) {
  const { host, port } = dbHostPort(testDb);
  const dbReachable = host === "127.0.0.1" ? await localPortInUse(port) : await portOpen(host, port);
  check("Test database reachable", dbReachable ? "pass" : "fail", `${host}:${port}`, "Start PostgreSQL in another terminal: `npm run db`");
}
if (wanted.has("e2e")) {
  const busy = [];
  for (const p of [4100, 5174]) if (await localPortInUse(p)) busy.push(p);
  check("E2E ports 4100/5174 free", busy.length ? "fail" : "pass", busy.length ? `in use: ${busy.join(", ")}` : null,
    process.platform === "win32"
      ? `Stop whatever is using them (often a leftover Vite/API from a previous run). Find it with: netstat -ano | findstr :${busy[0] ?? 5174}  then  taskkill /PID <pid> /F`
      : `Stop whatever is using them (often a leftover Vite/API from a previous run). Find it with: lsof -i :${busy[0] ?? 5174}`);
}

// ------------------------------------------------------------------ 2. stages
const stages = [];
const raw = {}; // stage → parsed JSON results
const blockedBy = (reqs) => reqs.filter((r) => preflight.find((p) => p.name === r)?.status === "fail");

async function stage(id, label, { cwd, command, requires = [], jsonFile, parse }) {
  if (!wanted.has(id.split(":")[0])) return;
  const s = { id, label, command: command.split(outDir).join(path.relative(root, outDir)), status: "skipped", durationMs: 0, log: `${id.replace(":", "-")}.log`, counts: null, diagnosis: [] };
  stages.push(s);
  const blocked = blockedBy(["Dependencies installed", ...requires]);
  if (blocked.length) {
    s.status = "blocked";
    s.diagnosis.push(`Not run – preflight failed: ${blocked.join(", ")}`);
    log(`  ${icon.skip} ${label} ${color(90, "(blocked: " + blocked.join(", ") + ")")}`);
    return;
  }
  if (process.stdout.isTTY) process.stdout.write(`  … ${label}`);
  const t0 = Date.now();
  const { code, output } = await run(command, cwd);
  s.durationMs = Date.now() - t0;
  writeFileSync(path.join(outDir, s.log), stripAnsi(output));
  if (jsonFile && existsSync(jsonFile)) {
    try { raw[id] = parse(JSON.parse(readFileSync(jsonFile, "utf8"))); } catch (e) { s.diagnosis.push(`Could not read results file: ${e.message}`); }
  }
  s.counts = raw[id]?.counts ?? (id.startsWith("typecheck") ? { errors: (output.match(/error TS\d+/g) ?? []).length } : null);
  s.status = code === 0 ? "passed" : "failed";
  s.diagnosis.push(...diagnose(output));
  const summary = s.counts ? summarizeCounts(s.counts) : "";
  process.stdout.write(`${process.stdout.isTTY ? "\r" : ""}  ${s.status === "passed" ? icon.pass : icon.fail} ${label} ${color(90, `${summary} (${(s.durationMs / 1000).toFixed(1)}s)`)}\n`);
  for (const d of s.diagnosis) log(color(33, `      → ${d}`));
}

log(color(1, "\nStages"));
await stage("typecheck:backend", "Typecheck – backend", { cwd: "backend", command: "npx tsc -p tsconfig.json --noEmit" });
await stage("typecheck:frontend", "Typecheck – frontend", { cwd: "frontend", command: "npx tsc -p tsconfig.json --noEmit" });
const beJson = path.join(outDir, "backend-results.json");
await stage("backend", "Backend API & engine tests (Vitest + Supertest)", {
  cwd: "backend", requires: ["backend/.env present", "TEST_DATABASE_URL configured", "Test database reachable"],
  command: `npx vitest run --reporter=default --reporter=json --outputFile.json=${q(beJson)}`, jsonFile: beJson, parse: parseVitest,
});
const feJson = path.join(outDir, "frontend-results.json");
await stage("frontend", "Frontend component tests (Vitest + RTL)", {
  cwd: "frontend", command: `npx vitest run --reporter=default --reporter=json --outputFile.json=${q(feJson)}`, jsonFile: feJson, parse: parseVitest,
});
const e2eJson = path.join(outDir, "e2e-results.json");
process.env.PLAYWRIGHT_JSON_OUTPUT_FILE = e2eJson;
process.env.PLAYWRIGHT_JSON_OUTPUT_NAME = e2eJson;
await stage("e2e", "End-to-end workflows (Playwright)", {
  cwd: ".", requires: ["Test database reachable", "E2E ports 4100/5174 free"],
  command: "npx playwright test --reporter=list,json", jsonFile: e2eJson, parse: parsePlaywright,
});

// ------------------------------------------------------------------ 3. test case list
const cases = buildCatalog(root, raw, stages);
const totals = cases.reduce((t, c) => ((t[c.status] = (t[c.status] ?? 0) + 1), t), { total: cases.length });
const ok = stages.every((s) => s.status === "passed" || s.status === "skipped");

const result = {
  generatedAt: new Date().toISOString(), startedAt: startedAt.toISOString(), durationMs: Date.now() - startedAt.getTime(),
  machine: { os: `${os.type()} ${os.release()}`, node: process.versions.node }, options: { stages: [...wanted] },
  verdict: ok ? "PASS" : "FAIL", trigger: commit ? "commit" : "manual", commit, preflight, stages, totals, cases,
};
writeFileSync(path.join(outDir, "results.json"), JSON.stringify(result, null, 2));
const files = writeReports(outDir, result);
mkdirSync(path.join(root, "test-reports"), { recursive: true });
// latest-report.* live one folder up from the run folder, so fix the "All runs" and log links for them.
for (const f of ["report.html", "report.md", "report.csv"]) {
  const rel = path.relative(path.join(root, "test-reports"), outDir).split(path.sep).join("/");
  const body = readFileSync(path.join(outDir, f), "utf8").replaceAll('href="../index.html"', 'href="index.html"').replace(/href="([\w.-]+\.log)"/g, `href="${rel}/$1"`);
  writeFileSync(path.join(root, "test-reports", `latest-${f}`), body);
}
const historyPage = updateHistory(root, outDir, result);

log(color(1, "\nResult"));
log(`  ${ok ? color(32, "PASS") : color(31, "FAIL")}  ${totals.total} test cases – ${["passed", "failed", "skipped", "not run"].filter((k) => totals[k]).map((k) => `${totals[k]} ${k}`).join(", ")}`);
log(`  Report: ${path.relative(root, files.html)}`);
log(`          ${path.relative(root, files.md)}`);
log(`          ${path.relative(root, files.csv)}  (Excel)`);
log(`  History: ${path.relative(root, historyPage)}\n`);
if (args.open) openInBrowser(files.html);
process.exit(ok ? 0 : 1);

// ------------------------------------------------------------------ helpers
function parseArgs(list) {
  const out = {};
  for (const a of list) {
    const m = /^--([^=]+)(?:=(.*))?$/.exec(a);
    if (m) out[m[1]] = m[2] ?? true;
  }
  return out;
}

function readDotEnv(file) {
  const out = {};
  if (!existsSync(file)) return out;
  for (const line of readFileSync(file, "utf8").split(/\r?\n/)) {
    const m = /^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/.exec(line);
    if (m) out[m[1]] = m[2].replace(/^["']|["']$/g, "");
  }
  return { ...out, ...pick(process.env, ["TEST_DATABASE_URL", "DATABASE_URL"]) };
}
function pick(o, keys) { return Object.fromEntries(keys.filter((k) => o[k]).map((k) => [k, o[k]])); }

function dbHostPort(url) {
  try { const u = new URL(url); return { host: u.hostname === "localhost" ? "127.0.0.1" : u.hostname, port: Number(u.port || 5432) }; }
  catch { return { host: "127.0.0.1", port: 5432 }; }
}
function redact(url) { return url.replace(/\/\/([^:@/]+):[^@]*@/, "//$1:***@"); }

/**
 * Is anything listening on this local port? Checks IPv4 AND IPv6: on Windows (and Node 17+) "localhost" often
 * resolves to ::1, so a dev server bound only to ::1 is invisible to a 127.0.0.1-only check.
 */
async function localPortInUse(port) {
  return (await portOpen("127.0.0.1", port)) || (await portOpen("::1", port));
}

function portOpen(host, port) {
  return new Promise((resolve) => {
    const socket = net.connect({ host, port });
    socket.setTimeout(1500);
    socket.once("connect", () => { socket.end(); resolve(true); });
    socket.once("timeout", () => { socket.destroy(); resolve(false); });
    socket.once("error", () => resolve(false));
  });
}

function q(p) { return `"${p}"`; }

function run(command, cwd) {
  return new Promise((resolve) => {
    const child = spawn(command, { cwd: path.join(root, cwd), shell: true, env: { ...process.env, FORCE_COLOR: "0", CI: "1" } });
    let output = "";
    child.stdout.on("data", (d) => (output += d));
    child.stderr.on("data", (d) => (output += d));
    child.on("close", (code) => resolve({ code: code ?? 1, output }));
    child.on("error", (e) => resolve({ code: 1, output: output + String(e) }));
  });
}

// eslint-disable-next-line no-control-regex -- matching ANSI colour codes is the point
function stripAnsi(s) { return String(s).replace(/\x1b\[[0-9;]*m/g, ""); }

/** Strip ANSI codes and framework stack frames so the report shows the assertion and the test's own frames. */
function cleanError(s) {
  return stripAnsi(s).split(/\r?\n/).filter((l) => !/node_modules|node:internal|^\s*at new Promise|^\s*at async Promise/.test(l)).join("\n").slice(0, 4000);
}

/** Turn common failure signatures into a plain next step. */
function diagnose(output) {
  const rules = [
    [/ECONNREFUSED.*543\d|Can't reach database server|P1001/, "PostgreSQL is not running – start it with `npm run db`"],
    [/P3009|P3018|migrate found failed migrations/, "A database migration failed – inspect with `npx prisma migrate status` in backend/"],
    [/Executable doesn't exist|browserType\.launch/, "Playwright browser missing – run `npx playwright install chromium`"],
    [/EADDRINUSE/, "A port is already in use – stop the other dev server or previous test run"],
    [/TEST_DATABASE_URL must/, "TEST_DATABASE_URL is missing or equals DATABASE_URL in backend/.env"],
    [/Cannot find module '@prisma\/client'|did you run "prisma generate"|has not been initialized yet/, "Prisma client not generated – run `npm run prisma:generate`"],
    [/Timed out waiting .* from config\.webServer/, "E2E servers did not start in time – check e2e-*.log for API/web startup errors"],
  ];
  return rules.filter(([re]) => re.test(output)).map(([, msg]) => msg);
}

function summarizeCounts(c) {
  if ("errors" in c) return c.errors ? `${c.errors} type errors` : "no type errors";
  return ["passed", "failed", "skipped"].filter((k) => c[k]).map((k) => `${c[k]} ${k}`).join(", ") || "no tests";
}

function parseVitest(json) {
  const results = [];
  const fileErrors = [];
  for (const file of json.testResults ?? []) {
    if (!file.assertionResults?.length && file.status === "failed") fileErrors.push({ file: file.name, message: stripAnsi(file.message ?? "Test file failed to load") });
    for (const a of file.assertionResults ?? []) {
      results.push({
        file: file.name, suite: (a.ancestorTitles ?? []).join(" › "), title: a.title,
        status: a.status === "passed" ? "passed" : a.status === "failed" ? "failed" : "skipped",
        durationMs: Math.round(a.duration ?? 0), error: a.failureMessages?.length ? cleanError(a.failureMessages.join("\n")) : null,
      });
    }
  }
  const counts = { passed: 0, failed: 0, skipped: 0 };
  for (const r of results) counts[r.status]++;
  counts.failed += fileErrors.length;
  return { results, fileErrors, counts };
}

function parsePlaywright(json) {
  const results = [];
  const walk = (suite, trail, file) => {
    const f = suite.file ?? file;
    const t = suite.title && suite.title !== f && !f?.endsWith(suite.title) ? [...trail, suite.title] : trail;
    for (const spec of suite.specs ?? []) {
      for (const test of spec.tests ?? []) {
        const last = test.results?.[test.results.length - 1];
        const status = test.status === "skipped" ? "skipped" : test.status === "unexpected" ? "failed" : "passed";
        const err = last?.error?.message ?? last?.errors?.map((e) => e.message).join("\n");
        results.push({ file: path.join(root, "e2e", spec.file ?? f ?? ""), suite: t.join(" › "), title: spec.title, status, flaky: test.status === "flaky", durationMs: Math.round(last?.duration ?? 0), error: err ? cleanError(err) : null });
      }
    }
    for (const child of suite.suites ?? []) walk(child, t, f);
  };
  for (const s of json.suites ?? []) walk(s, [], s.file);
  const counts = { passed: 0, failed: 0, skipped: 0 };
  for (const r of results) counts[r.status]++;
  const fileErrors = (json.errors ?? []).map((e) => ({ file: "e2e", message: stripAnsi(e.message ?? String(e)) }));
  counts.failed += fileErrors.length;
  return { results, fileErrors, counts };
}

/** The commit being tested (HEAD). Null outside a git checkout. */
function gitCommit() {
  try {
    const git = (...a) => execFileSync("git", a, { cwd: root, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim();
    const [sha, short, subject, author, date] = git("log", "-1", "--format=%H%x1f%h%x1f%s%x1f%an%x1f%aI").split("\x1f");
    return { sha, short, subject, author, date, branch: git("rev-parse", "--abbrev-ref", "HEAD") };
  } catch {
    return null;
  }
}

/** Open a file in the default browser (Windows, macOS, Linux). Best effort. */
function openInBrowser(file) {
  const cmd = process.platform === "win32" ? ["cmd", ["/c", "start", "", file]] : process.platform === "darwin" ? ["open", [file]] : ["xdg-open", [file]];
  try {
    const child = spawn(cmd[0], cmd[1], { detached: true, stdio: "ignore", windowsHide: true });
    child.on("error", () => undefined); // no opener installed (e.g. CI) – the path is printed above
    child.unref();
  } catch {
    /* no browser available – the path is printed above */
  }
}
