/**
 * Run history: test-reports/history.json (one entry per run, newest first) and test-reports/index.html,
 * a page listing every run with its commit, verdict and counts, linking to each report.
 */
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";

const MAX_RUNS = 200;
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const fmtMs = (ms) => (ms < 60_000 ? `${Math.round(ms / 1000)} s` : `${Math.floor(ms / 60_000)} min ${Math.round((ms % 60_000) / 1000)} s`);

export function updateHistory(root, outDir, result) {
  const dir = path.join(root, "test-reports");
  const file = path.join(dir, "history.json");
  let runs = [];
  try { if (existsSync(file)) runs = JSON.parse(readFileSync(file, "utf8")); } catch { runs = []; }
  const reportDir = path.relative(dir, outDir).split(path.sep).join("/");
  runs = [{
    at: result.generatedAt, verdict: result.verdict, trigger: result.trigger, commit: result.commit,
    totals: result.totals, durationMs: result.durationMs, stages: result.options.stages, report: `${reportDir}/report.html`,
  }, ...runs.filter((r) => r.report !== `${reportDir}/report.html`)].slice(0, MAX_RUNS);
  writeFileSync(file, JSON.stringify(runs, null, 2));
  const page = path.join(dir, "index.html");
  writeFileSync(page, render(runs));
  return page;
}

function render(runs) {
  const rows = runs.map((r) => {
    const t = r.totals ?? {};
    const c = r.commit;
    return `<tr>
      <td class="nowrap">${esc(new Date(r.at).toLocaleString())}</td>
      <td>${c ? `<span class="mono">${esc(c.short)}</span> <span class="sub">${esc(c.branch)}</span><div>${esc(c.subject)}</div><div class="sub">${esc(c.author)}</div>` : `<span class="sub">Manual run</span>`}</td>
      <td><span class="pill ${r.verdict === "PASS" ? "pass" : "fail"}">${esc(r.verdict)}</span></td>
      <td class="num">${t.passed ?? 0}</td><td class="num ${t.failed ? "bad" : ""}">${t.failed ?? 0}</td><td class="num">${t["not run"] ?? 0}</td><td class="num">${t.total ?? 0}</td>
      <td class="num nowrap">${fmtMs(r.durationMs ?? 0)}</td>
      <td class="nowrap"><a href="${esc(r.report)}">Open report</a> · <a href="${esc(r.report.replace(/report\.html$/, "report.csv"))}" download>CSV</a> · <a href="${esc(r.report.replace(/report\.html$/, "report.md"))}" download>MD</a></td>
    </tr>`;
  }).join("");
  return `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>FindIt test runs</title>
<style>
  :root{--bg:#f7f8fa;--card:#fff;--text:#1b1f24;--muted:#5f6b7a;--line:#e3e7ec;--pass:#1a7f37;--passbg:#e6f4ea;--fail:#c62828;--failbg:#fdecea;--accent:#1769d2}
  @media (prefers-color-scheme:dark){:root{--bg:#111418;--card:#1a1e24;--text:#e7eaee;--muted:#9aa5b1;--line:#2a3038;--passbg:#163a22;--pass:#5fd07f;--failbg:#45191a;--fail:#ff8a80;--accent:#6aa8ff}}
  body{margin:0;font:14px/1.5 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;background:var(--bg);color:var(--text)}
  main{max-width:1200px;margin:0 auto;padding:28px 20px 60px}h1{font-size:22px;margin:0 0 4px}.lead{color:var(--muted);margin:0 0 18px}
  table{width:100%;border-collapse:collapse;background:var(--card);border:1px solid var(--line);border-radius:10px;overflow:hidden}
  th,td{text-align:left;padding:9px 10px;border-bottom:1px solid var(--line);vertical-align:top}th{font-size:12px;color:var(--muted);font-weight:600;background:var(--bg)}
  tr:last-child td{border-bottom:0}.num{text-align:right}.nowrap{white-space:nowrap}.mono{font-family:ui-monospace,Consolas,monospace;font-size:12px}
  .sub{color:var(--muted);font-size:12px}.bad{color:var(--fail);font-weight:600}a{color:var(--accent)}
  .pill{display:inline-block;padding:1px 9px;border-radius:999px;font-size:12px;font-weight:600}.pill.pass{background:var(--passbg);color:var(--pass)}.pill.fail{background:var(--failbg);color:var(--fail)}
</style></head><body><main>
<h1>FindIt test runs</h1>
<p class="lead">Every run of the test agent, newest first. Runs labelled with a commit were started automatically by <span class="mono">git commit</span>.</p>
<table><thead><tr><th>When</th><th>Commit</th><th>Result</th><th class="num">Passed</th><th class="num">Failed</th><th class="num">Not run</th><th class="num">Total</th><th class="num">Duration</th><th></th></tr></thead>
<tbody>${rows || `<tr><td colspan="9" class="sub">No runs yet.</td></tr>`}</tbody></table>
</main></body></html>`;
}
