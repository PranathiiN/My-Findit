/**
 * Builds the full list of test cases: every `it()` / `test()` found in the test files (static scan), merged
 * with the results of the stages that actually ran. A case whose stage did not run is still listed as
 * "not run" with the reason, so the report is always a complete inventory.
 */
import { readdirSync, readFileSync, existsSync } from "node:fs";
import path from "node:path";

/** Functional areas, in report order. `match` is tested against the test file's name. */
export const AREAS = [
  { code: "AUTH", name: "Authentication & accounts", match: /^auth\./ },
  { code: "REP", name: "Lost & found reporting", match: /^reports\./ },
  { code: "SRCH", name: "Search & browse", match: /^search\./ },
  { code: "MATCH", name: "Matching engine", match: /^matching\./ },
  { code: "AI", name: "AI assistance", match: /^ai[.-]/ },
  { code: "CLM", name: "Claims & recovery", match: /^claims\./ },
  { code: "EMAIL", name: "Email notifications", match: /^email\./ },
  { code: "ADM", name: "In-app notifications & administration", match: /^notifications|^admin/ },
  { code: "SIM", name: "Similar found items (Report Lost)", match: /^similar-found\./ },
  { code: "SEC", name: "Security & concurrency", match: /hardening|security|concurrency/ },
  // Frontend tests that belong to a feature go with that feature, not under "Frontend UI".
  { code: "AI", name: "AI assistance", match: /^photoSuggestions\./, scope: "frontend" },
  { code: "SIM", name: "Similar found items (Report Lost)", match: /^similarFoundPanel\./, scope: "frontend" },
  { code: "UI", name: "Frontend UI", match: /\.test\.tsx?$/, scope: "frontend" },
  { code: "E2E", name: "End-to-end workflows", match: /\.spec\.ts$/, scope: "e2e" },
  { code: "OTHER", name: "Other", match: /./ },
];

const SOURCES = [
  { stage: "backend", dir: "backend/tests", pattern: /\.test\.ts$/, layer: (f) => (/\.api\./.test(f) ? "API integration" : "Unit") },
  { stage: "frontend", dir: "frontend/src/test", pattern: /\.test\.tsx?$/, layer: () => "Component / unit" },
  { stage: "e2e", dir: "e2e", pattern: /\.spec\.ts$/, layer: () => "End-to-end (browser)" },
];

function areaFor(scope, file) {
  const base = path.basename(file);
  return AREAS.find((a) => (!a.scope || a.scope === scope) && a.match.test(base) && (a.scope || scope === "backend")) ?? AREAS[AREAS.length - 1];
}

const DESCRIBE = /^(\s*)(?:test\.)?describe(?:\.(?:only|skip|serial|parallel))?\(\s*(["'`])((?:\\.|(?!\2).)*)\2/;
const CASE = /^(\s*)(?:it|test)(?:\.(skip|only|todo|fails|fixme))?\(\s*(["'`])((?:\\.|(?!\3).)*)\3/;

/** Static scan: titles, nesting by indentation (good enough for this codebase's formatting). */
export function scanFile(file) {
  const out = [];
  const stack = [];
  readFileSync(file, "utf8").split(/\r?\n/).forEach((line, i) => {
    const d = DESCRIBE.exec(line);
    const c = d ? null : CASE.exec(line);
    const m = d ?? c;
    if (!m) return;
    const indent = m[1].length;
    while (stack.length && stack[stack.length - 1].indent >= indent) stack.pop();
    if (d) stack.push({ indent, title: unescape(d[3]) });
    else out.push({ line: i + 1, suite: stack.map((s) => s.title).join(" › "), title: unescape(c[4]), modifier: c[2] ?? null });
  });
  return out;
}
const unescape = (s) => s.replace(/\\(["'`\\])/g, "$1");

/** Titles written as template literals (`gives up after ${MAX} attempts`) match their run-time form ("gives up after 5 attempts"). */
function titleMatcher(title) {
  if (!title.includes("${")) return (t) => t === title;
  const re = new RegExp(`^${title.split(/\$\{[^}]*\}/).map((p) => p.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join(".+?")}$`);
  return (t) => re.test(t);
}

export function buildCatalog(root, raw, stages) {
  const rel = (f) => path.relative(root, f).split(path.sep).join("/");
  const stageInfo = Object.fromEntries(stages.map((s) => [s.id, s]));
  const cases = [];

  for (const src of SOURCES) {
    const dir = path.join(root, src.dir);
    if (!existsSync(dir)) continue;
    const executed = raw[src.stage]?.results ?? [];
    const byFile = new Map();
    for (const r of executed) {
      const k = rel(r.file);
      if (!byFile.has(k)) byFile.set(k, []);
      byFile.get(k).push({ ...r, used: false });
    }
    const failedFiles = new Set((raw[src.stage]?.fileErrors ?? []).map((e) => rel(e.file)));
    const st = stageInfo[src.stage];

    const files = readdirSync(dir).filter((f) => src.pattern.test(f)).sort();
    for (const name of files) {
      const file = path.join(dir, name);
      const fileRel = rel(file);
      const area = areaFor(src.stage, name);
      const pool = byFile.get(fileRel) ?? [];
      for (const s of scanFile(file)) {
        const same = titleMatcher(s.title);
        const hit = pool.find((r) => !r.used && same(r.title));
        if (hit) hit.used = true;
        cases.push({
          area: area.name, areaCode: area.code, layer: src.layer(name), file: fileRel, line: s.line,
          suite: hit?.suite || s.suite, title: s.title,
          status: hit ? hit.status : "not run",
          durationMs: hit?.durationMs ?? null, flaky: hit?.flaky ?? false, error: hit?.error ?? null,
          note: hit ? null : notRunReason(st, src.stage, failedFiles.has(fileRel), s.modifier),
        });
      }
      // Results the static scan could not see (e.g. it.each / generated titles).
      for (const r of pool.filter((x) => !x.used)) {
        cases.push({ area: area.name, areaCode: area.code, layer: src.layer(name), file: fileRel, line: null, suite: r.suite, title: r.title, status: r.status, durationMs: r.durationMs, flaky: r.flaky ?? false, error: r.error, note: null });
      }
    }
    // File-level failures (a test file that crashed before running its tests).
    for (const e of raw[src.stage]?.fileErrors ?? []) {
      cases.push({ area: "Test infrastructure", areaCode: "INFRA", layer: src.layer(e.file), file: rel(e.file), line: null, suite: "", title: "Test file loads and runs", status: "failed", durationMs: null, flaky: false, error: e.message.slice(0, 4000), note: null });
    }
  }

  const order = (code) => { const i = AREAS.findIndex((a) => a.code === code); return i < 0 ? 99 : i; };
  cases.sort((a, b) => order(a.areaCode) - order(b.areaCode) || a.file.localeCompare(b.file) || (a.line ?? 1e9) - (b.line ?? 1e9));
  const counters = {};
  for (const c of cases) {
    counters[c.areaCode] = (counters[c.areaCode] ?? 0) + 1;
    c.id = `TC-${c.areaCode}-${String(counters[c.areaCode]).padStart(3, "0")}`;
  }
  return cases;
}

function notRunReason(stage, stageId, fileFailed, modifier) {
  if (modifier === "skip" || modifier === "todo" || modifier === "fixme") return `Marked .${modifier} in the test file`;
  if (!stage) return stageId === "e2e" ? "E2E stage not selected (run with --e2e)" : "Stage not selected";
  if (stage.status === "blocked") return stage.diagnosis[0] ?? "Stage blocked by preflight";
  if (fileFailed) return "Test file failed to load (see Test infrastructure)";
  if (stage.status === "failed") return "Stage failed before this test reported a result";
  return "No result reported";
}
