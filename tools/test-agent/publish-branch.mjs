#!/usr/bin/env node
/**
 * Copies a test-agent report into a checkout of the `test-reports` branch and rebuilds its README, so every CI
 * run's report can be read on GitHub at any time (Markdown renders in the browser, CSV shows as a table).
 *
 *   node tools/test-agent/publish-branch.mjs <report-dir> <branch-checkout-dir>
 *
 * Layout of the branch:
 *   README.md                 – list of every run (newest first) with links
 *   latest/                   – the most recent report
 *   runs/<date>_<commit>/     – report.md, report.csv, report.html, results.json
 *   runs.json                 – machine-readable index
 * Prints a one-line commit message on stdout.
 */
import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";

const [reportDir, branchDir] = process.argv.slice(2);
if (!reportDir || !branchDir) {
  console.error("usage: publish-branch.mjs <report-dir> <branch-checkout-dir>");
  process.exit(2);
}
const MAX_RUNS = 200;
const FILES = ["report.md", "report.csv", "report.html", "results.json"];

const result = JSON.parse(readFileSync(path.join(reportDir, "results.json"), "utf8"));
const sha = process.env.GITHUB_SHA ?? result.commit?.sha ?? "";
const short = sha.slice(0, 7) || "manual";
const at = new Date(result.generatedAt);
const pad = (n) => String(n).padStart(2, "0");
const id = `${at.getUTCFullYear()}-${pad(at.getUTCMonth() + 1)}-${pad(at.getUTCDate())}_${pad(at.getUTCHours())}${pad(at.getUTCMinutes())}_${short}`;
const ciUrl = process.env.GITHUB_RUN_ID ? `${process.env.GITHUB_SERVER_URL}/${process.env.GITHUB_REPOSITORY}/actions/runs/${process.env.GITHUB_RUN_ID}` : null;
const subject = process.env.COMMIT_SUBJECT || result.commit?.subject || "";

// Per-area totals for this run (shown on the branch page; email gets its own column).
const areas = [];
for (const c of result.cases ?? []) {
  let a = areas.find((x) => x.code === c.areaCode);
  if (!a) areas.push((a = { code: c.areaCode, name: c.area, total: 0, passed: 0, failed: 0 }));
  a.total++;
  if (c.status === "passed") a.passed++;
  else if (c.status === "failed") a.failed++;
}
const emailArea = areas.find((a) => a.code === "EMAIL");
const email = emailArea ? { passed: emailArea.passed, total: emailArea.total } : null;

// Copy this run, and replace latest/.
const runDir = path.join(branchDir, "runs", id);
for (const dir of [runDir, path.join(branchDir, "latest")]) {
  rmSync(dir, { recursive: true, force: true });
  mkdirSync(dir, { recursive: true });
  for (const f of FILES) if (existsSync(path.join(reportDir, f))) cpSync(path.join(reportDir, f), path.join(dir, f));
}

// Index: newest first, capped; old run folders are removed.
const indexFile = path.join(branchDir, "runs.json");
let runs = [];
try { if (existsSync(indexFile)) runs = JSON.parse(readFileSync(indexFile, "utf8")); } catch { runs = []; }
runs = [{ id, at: result.generatedAt, verdict: result.verdict, totals: result.totals, durationMs: result.durationMs, email, sha, subject, branch: process.env.GITHUB_REF_NAME ?? result.commit?.branch ?? "", ciUrl }, ...runs.filter((r) => r.id !== id)];
const kept = runs.slice(0, MAX_RUNS);
for (const old of runs.slice(MAX_RUNS)) rmSync(path.join(branchDir, "runs", old.id), { recursive: true, force: true });
const keep = new Set(kept.map((r) => r.id));
if (existsSync(path.join(branchDir, "runs"))) for (const d of readdirSync(path.join(branchDir, "runs"))) if (!keep.has(d)) rmSync(path.join(branchDir, "runs", d), { recursive: true, force: true });
writeFileSync(indexFile, JSON.stringify(kept, null, 2) + "\n");

// README rendered by GitHub.
const cell = (s) => String(s ?? "").replace(/\|/g, "\\|").replace(/\r?\n/g, " ");
const icon = (v) => (v === "PASS" ? "✅ PASS" : "❌ FAIL");
const when = (iso) => new Date(iso).toISOString().replace("T", " ").slice(0, 16) + " UTC";
const latest = kept[0];
// GitHub's heading anchors: lower-case, spaces → "-", most punctuation dropped.
const anchor = (h) => h.toLowerCase().replace(/[^\p{L}\p{N} _-]/gu, "").replace(/ /g, "-");
const lines = [
  "# FindIt test reports",
  "",
  "Every CI run of the [test agent](../main/tools/test-agent) on a push, newest first. Open **Report** for the full list of",
  "test cases (renders here on GitHub), **Excel** for the same list as a table, or **CI run** for the logs.",
  "",
  `**Latest:** ${icon(latest.verdict)} – ${latest.totals.passed ?? 0}/${latest.totals.total} passed – \`${latest.sha.slice(0, 7)}\` ${cell(latest.subject)} – ${when(latest.at)} · [report](latest/report.md) · [Excel](latest/report.csv)`,
  "",
  "## Latest run by feature",
  "",
  "| Feature | Passed | Failed | Total | Test cases |",
  "|---|---|---|---|---|",
  ...areas.map((a) => `| ${a.failed ? "❌" : "✅"} ${cell(a.name)} | ${a.passed} | ${a.failed} | ${a.total} | [open](latest/report.md#${anchor(a.name)}) |`),
  "",
  "## All runs",
  "",
  "| When | Commit | Result | Passed | Failed | Not run | Total | Email tests | Report | Excel | CI run |",
  "|---|---|---|---|---|---|---|---|---|---|---|",
  ...kept.map((r) => {
    const t = r.totals ?? {};
    return `| ${when(r.at)} | \`${r.sha.slice(0, 7)}\` ${cell(r.subject)} | ${icon(r.verdict)} | ${t.passed ?? 0} | ${t.failed ?? 0} | ${t["not run"] ?? 0} | ${t.total ?? 0} | ${r.email ? `${r.email.passed}/${r.email.total}` : "–"} | [report](runs/${r.id}/report.md) | [csv](runs/${r.id}/report.csv) | ${r.ciUrl ? `[logs](${r.ciUrl})` : "–"} |`;
  }),
  "",
  `_Showing the last ${MAX_RUNS} runs at most. The HTML version of each report (\`report.html\`, with PDF/Excel download buttons) is in the same folder – download it to view it in a browser._`,
  "",
];
writeFileSync(path.join(branchDir, "README.md"), lines.join("\n"));

process.stdout.write(`Test report ${short}: ${result.verdict} (${result.totals.passed ?? 0}/${result.totals.total} passed)`);
