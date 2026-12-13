/** Writes report.md and report.html (self-contained, filterable) from the agent's result object. */
import { writeFileSync } from "node:fs";
import path from "node:path";

const STATUS_LABEL = { pass: "Pass", fail: "Fail", warn: "Warning", passed: "Passed", failed: "Failed", skipped: "Skipped", "not run": "Not run", blocked: "Blocked" };
const fmtMs = (ms) => (ms == null ? "–" : ms < 1000 ? `${ms} ms` : `${(ms / 1000).toFixed(1)} s`);
const loc = (c) => (c.line ? `${c.file}:${c.line}` : c.file);

function byArea(cases) {
  const map = new Map();
  for (const c of cases) {
    if (!map.has(c.area)) map.set(c.area, []);
    map.get(c.area).push(c);
  }
  return [...map.entries()].map(([area, list]) => ({
    area, list, total: list.length,
    passed: list.filter((c) => c.status === "passed").length,
    failed: list.filter((c) => c.status === "failed").length,
    skipped: list.filter((c) => c.status === "skipped").length,
    notRun: list.filter((c) => c.status === "not run").length,
  }));
}

function stageResult(s) {
  if (!s.counts) return s.status === "blocked" ? "Not run" : "–";
  if ("errors" in s.counts) return s.counts.errors ? `${s.counts.errors} type errors` : "No type errors";
  return ["passed", "failed", "skipped"].filter((k) => s.counts[k]).map((k) => `${s.counts[k]} ${k}`).join(", ") || "No tests";
}

// ------------------------------------------------------------------ Markdown
function markdown(r) {
  const cell = (s) => String(s ?? "").replace(/\|/g, "\\|").replace(/\r?\n/g, " ");
  const areas = byArea(r.cases);
  const failed = r.cases.filter((c) => c.status === "failed");
  const L = [];
  L.push(`# FindIt test report`, "");
  if (r.commit) L.push(`**Commit:** \`${r.commit.short}\` on \`${r.commit.branch}\` – ${cell(r.commit.subject)} (${cell(r.commit.author)})`, "");
  L.push(`**Verdict: ${r.verdict === "PASS" ? "✅ PASS" : "❌ FAIL"}** · ${new Date(r.generatedAt).toLocaleString()} · ${fmtMs(r.durationMs)} · ${r.machine.os}, Node ${r.machine.node}`, "");
  L.push(`| Total | Passed | Failed | Skipped | Not run |`, `|---|---|---|---|---|`);
  L.push(`| ${r.totals.total} | ${r.totals.passed ?? 0} | ${r.totals.failed ?? 0} | ${r.totals.skipped ?? 0} | ${r.totals["not run"] ?? 0} |`, "");
  L.push(`## Preflight checks`, "", `| Check | Result | Detail |`, `|---|---|---|`);
  for (const p of r.preflight) L.push(`| ${cell(p.name)} | ${p.status === "pass" ? "✅" : p.status === "warn" ? "⚠️" : "❌"} | ${cell(p.detail ?? "")}${p.status !== "pass" && p.hint ? ` – ${cell(p.hint)}` : ""} |`);
  L.push("", `## Stages`, "", `| Stage | Status | Result | Duration | Log | Notes |`, `|---|---|---|---|---|---|`);
  for (const s of r.stages) L.push(`| ${cell(s.label)} | ${STATUS_LABEL[s.status] ?? s.status} | ${cell(stageResult(s))} | ${fmtMs(s.durationMs)} | ${s.status === "blocked" ? "–" : s.log} | ${cell(s.diagnosis.join("; "))} |`);
  if (failed.length) {
    L.push("", `## Failures (${failed.length})`, "");
    for (const c of failed) {
      L.push(`### ${c.id} – ${c.title}`, "", `${c.area} · ${c.layer} · \`${loc(c)}\``, "");
      if (c.error) L.push("```", c.error.split(/\r?\n/).slice(0, 40).join("\n"), "```", "");
    }
  }
  L.push("", `## Coverage by area`, "", `| Area | Cases | Passed | Failed | Skipped | Not run |`, `|---|---|---|---|---|---|`);
  for (const a of areas) L.push(`| ${cell(a.area)} | ${a.total} | ${a.passed} | ${a.failed} | ${a.skipped} | ${a.notRun} |`);
  L.push("", `## Test cases`, "");
  for (const a of areas) {
    L.push(`### ${a.area}`, "", `| ID | Test case | Suite | Layer | Status | Duration | Location |`, `|---|---|---|---|---|---|---|`);
    for (const c of a.list) L.push(`| ${c.id} | ${cell(c.title)} | ${cell(c.suite)} | ${c.layer} | ${STATUS_LABEL[c.status]}${c.flaky ? " (flaky)" : ""}${c.note ? ` – ${cell(c.note)}` : ""} | ${fmtMs(c.durationMs)} | \`${loc(c)}\` |`);
    L.push("");
  }
  return L.join("\n");
}

// ------------------------------------------------------------------ CSV (opens in Excel)
function csv(r) {
  const q = (v) => {
    const s = String(v ?? "");
    return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const header = ["ID", "Area", "Layer", "Suite", "Test case", "Status", "Duration (ms)", "File", "Line", "Note", "Error"];
  const lines = r.cases.map((c) => [c.id, c.area, c.layer, c.suite, c.title, STATUS_LABEL[c.status] ?? c.status, c.durationMs ?? "", c.file, c.line ?? "", c.note ?? "", (c.error ?? "").split(/\r?\n/)[0]].map(q).join(","));
  // BOM so Excel reads UTF-8 (arrows, en dashes) correctly; CRLF line endings for Excel on Windows.
  return "\ufeff" + [header.join(","), ...lines].join("\r\n") + "\r\n";
}

// ------------------------------------------------------------------ HTML
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[ch]);
const pill = (status, extra = "") => `<span class="pill ${status.replace(" ", "-")}">${esc(STATUS_LABEL[status] ?? status)}${extra}</span>`;

/** Data embedded for the Download buttons; "<" escaped so the JSON can't close the <script> tag. */
const embed = (v) => JSON.stringify(v).replace(/</g, "\\u003c");

function html(r, downloads) {
  const areas = byArea(r.cases);
  const failed = r.cases.filter((c) => c.status === "failed");
  const t = r.totals;
  const pct = t.total ? Math.round(((t.passed ?? 0) / t.total) * 100) : 0;
  const stat = (label, value, cls = "") => `<div class="stat ${cls}"><div class="v">${value}</div><div class="l">${label}</div></div>`;
  const rows = r.cases.map((c) => `
      <tr data-status="${esc(c.status)}" data-area="${esc(c.areaCode)}" data-text="${esc(`${c.id} ${c.title} ${c.suite} ${c.file}`.toLowerCase())}">
        <td class="mono">${esc(c.id)}</td>
        <td><div class="title">${esc(c.title)}</div>${c.suite ? `<div class="sub">${esc(c.suite)}</div>` : ""}${c.note ? `<div class="sub note">${esc(c.note)}</div>` : ""}${c.error ? `<details><summary>Error</summary><pre>${esc(c.error)}</pre></details>` : ""}</td>
        <td>${esc(c.area)}</td><td>${esc(c.layer)}</td>
        <td>${pill(c.status, c.flaky ? " · flaky" : "")}</td>
        <td class="num">${fmtMs(c.durationMs)}</td>
        <td class="mono sub">${esc(loc(c))}</td>
      </tr>`).join("");

  return `<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>FindIt test report – ${esc(r.verdict)} – ${esc(new Date(r.generatedAt).toLocaleString())}</title>
<style>
  :root{--bg:#f7f8fa;--card:#fff;--text:#1b1f24;--muted:#5f6b7a;--line:#e3e7ec;--pass:#1a7f37;--passbg:#e6f4ea;--fail:#c62828;--failbg:#fdecea;--skip:#8a6d00;--skipbg:#fff6d6;--nr:#55606e;--nrbg:#eef0f3;--accent:#1769d2}
  @media (prefers-color-scheme:dark){:root{--bg:#111418;--card:#1a1e24;--text:#e7eaee;--muted:#9aa5b1;--line:#2a3038;--passbg:#163a22;--pass:#5fd07f;--failbg:#45191a;--fail:#ff8a80;--skipbg:#3d3410;--skip:#ffd666;--nrbg:#262b33;--nr:#b4bdc8;--accent:#6aa8ff}}
  *{box-sizing:border-box}body{margin:0;font:14px/1.5 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;background:var(--bg);color:var(--text)}
  main{max-width:1200px;margin:0 auto;padding:28px 20px 60px}
  h1{font-size:22px;margin:0 0 4px}h2{font-size:16px;margin:32px 0 10px}
  .meta{color:var(--muted)}.verdict{display:inline-block;font-weight:700;padding:4px 12px;border-radius:999px;margin-right:8px}
  .verdict.PASS{background:var(--passbg);color:var(--pass)}.verdict.FAIL{background:var(--failbg);color:var(--fail)}
  .stats{display:grid;grid-template-columns:repeat(auto-fit,minmax(130px,1fr));gap:10px;margin-top:18px}
  .stat{background:var(--card);border:1px solid var(--line);border-radius:10px;padding:12px 14px}.stat .v{font-size:24px;font-weight:700}.stat .l{color:var(--muted);font-size:12px}
  .stat.ok .v{color:var(--pass)}.stat.bad .v{color:var(--fail)}
  .bar{height:8px;border-radius:99px;background:var(--line);overflow:hidden;margin-top:14px}.bar>div{height:100%;background:var(--pass)}
  table{width:100%;border-collapse:collapse;background:var(--card);border:1px solid var(--line);border-radius:10px;overflow:hidden}
  th,td{text-align:left;padding:8px 10px;border-bottom:1px solid var(--line);vertical-align:top}th{font-size:12px;color:var(--muted);font-weight:600;background:var(--bg)}
  tr:last-child td{border-bottom:0}.num{text-align:right;white-space:nowrap}.mono{font-family:ui-monospace,Consolas,monospace;font-size:12px;white-space:nowrap}
  .sub{color:var(--muted);font-size:12px}.cmd{font-family:ui-monospace,Consolas,monospace;word-break:break-all}.note{font-style:italic}.title{font-weight:500}
  .pill{display:inline-block;padding:1px 9px;border-radius:999px;font-size:12px;font-weight:600;white-space:nowrap}
  .pill.passed,.pill.pass{background:var(--passbg);color:var(--pass)}.pill.failed,.pill.fail,.pill.blocked{background:var(--failbg);color:var(--fail)}
  .pill.skipped,.pill.warn{background:var(--skipbg);color:var(--skip)}.pill.not-run{background:var(--nrbg);color:var(--nr)}
  pre{white-space:pre-wrap;font-size:12px;background:var(--bg);border:1px solid var(--line);border-radius:6px;padding:8px;max-height:320px;overflow:auto}
  details summary{cursor:pointer;color:var(--fail);font-size:12px;margin-top:4px}
  .toolbar{display:flex;flex-wrap:wrap;gap:8px;align-items:center;margin:10px 0}
  .toolbar button{border:1px solid var(--line);background:var(--card);color:var(--text);border-radius:999px;padding:4px 12px;cursor:pointer;font:inherit;font-size:13px}
  .toolbar button.on{border-color:var(--accent);color:var(--accent);font-weight:600}
  .toolbar input,.toolbar select{border:1px solid var(--line);background:var(--card);color:var(--text);border-radius:8px;padding:5px 10px;font:inherit;font-size:13px}
  .toolbar input{flex:1;min-width:200px}.count{color:var(--muted);font-size:12px}
  .fail-card{background:var(--card);border:1px solid var(--line);border-left:4px solid var(--fail);border-radius:8px;padding:10px 14px;margin-bottom:10px}
  .downloads{display:flex;flex-wrap:wrap;gap:8px;align-items:center;margin:16px 0 0}
  .downloads .label{color:var(--muted);font-size:13px;margin-right:2px}
  .downloads button{border:1px solid var(--line);background:var(--card);color:var(--text);border-radius:8px;padding:5px 12px;cursor:pointer;font:inherit;font-size:13px}
  .downloads button:hover{border-color:var(--accent);color:var(--accent)}
  @media print{
    :root{--bg:#fff;--card:#fff;--text:#000;--muted:#444;--line:#ccc}
    body{background:#fff;font-size:11px}main{max-width:none;padding:0}
    .downloads,.toolbar,a[href$="index.html"]{display:none!important}
    #cases tbody tr{display:table-row!important}
    tr,.fail-card,.stat{break-inside:avoid}
    pre{max-height:none;overflow:visible}
    details summary{display:none}
    h2{break-after:avoid}
  }
</style></head><body><main>
  <h1>FindIt test report</h1>
  ${r.commit ? `<div class="meta" style="margin-bottom:6px">Commit <span class="mono">${esc(r.commit.short)}</span> on <span class="mono">${esc(r.commit.branch)}</span> – ${esc(r.commit.subject)} <span class="sub">(${esc(r.commit.author)})</span> · <a href="../index.html">All runs</a></div>` : `<div class="meta" style="margin-bottom:6px"><a href="../index.html">All runs</a></div>`}
  <div class="meta"><span class="verdict ${esc(r.verdict)}">${esc(r.verdict)}</span>${esc(new Date(r.generatedAt).toLocaleString())} · ran ${fmtMs(r.durationMs)} · ${esc(r.machine.os)} · Node ${esc(r.machine.node)} · stages: ${esc(r.options.stages.join(", "))}</div>
  <div class="stats">
    ${stat("Test cases", t.total)}${stat("Passed", t.passed ?? 0, "ok")}${stat("Failed", t.failed ?? 0, (t.failed ?? 0) ? "bad" : "")}${stat("Skipped", t.skipped ?? 0)}${stat("Not run", t["not run"] ?? 0)}${stat("Pass rate", `${pct}%`)}
  </div>
  <div class="bar" title="${pct}% passed"><div style="width:${pct}%"></div></div>
  <div class="downloads"><span class="label">Download</span>
    <button type="button" data-dl="pdf" title="Opens the print dialog – choose 'Save as PDF'">PDF</button>
    <button type="button" data-dl="csv" title="Every test case, one per row – opens in Excel">Excel (CSV)</button>
    <button type="button" data-dl="md">Markdown</button>
    <button type="button" data-dl="json">JSON</button>
  </div>

  <h2>Preflight checks</h2>
  <table><thead><tr><th>Check</th><th>Result</th><th>Detail</th></tr></thead><tbody>
  ${r.preflight.map((p) => `<tr><td>${esc(p.name)}</td><td>${pill(p.status, "")}</td><td>${esc(p.detail ?? "")}${p.status !== "pass" && p.hint ? `<div class="sub">→ ${esc(p.hint)}</div>` : ""}</td></tr>`).join("")}
  </tbody></table>

  <h2>Stages</h2>
  <table><thead><tr><th>Stage</th><th>Status</th><th>Result</th><th class="num">Duration</th><th>Log</th></tr></thead><tbody>
  ${r.stages.map((s) => `<tr><td><div class="title">${esc(s.label)}</div><div class="sub cmd">${esc(s.command)}</div>${s.diagnosis.map((d) => `<div class="sub note">→ ${esc(d)}</div>`).join("")}</td><td>${pill(s.status)}</td><td>${esc(stageResult(s))}</td><td class="num">${fmtMs(s.durationMs)}</td><td class="mono">${s.status === "blocked" ? "–" : `<a href="${esc(s.log)}">${esc(s.log)}</a>`}</td></tr>`).join("")}
  </tbody></table>

  ${failed.length ? `<h2>Failures (${failed.length})</h2>${failed.map((c) => `<div class="fail-card"><div class="title">${esc(c.id)} – ${esc(c.title)}</div><div class="sub">${esc(c.area)} · ${esc(c.layer)} · <span class="mono">${esc(loc(c))}</span></div>${c.error ? `<pre>${esc(c.error)}</pre>` : ""}</div>`).join("")}` : ""}

  <h2>Coverage by area</h2>
  <table><thead><tr><th>Area</th><th class="num">Cases</th><th class="num">Passed</th><th class="num">Failed</th><th class="num">Skipped</th><th class="num">Not run</th></tr></thead><tbody>
  ${areas.map((a) => `<tr><td>${esc(a.area)}</td><td class="num">${a.total}</td><td class="num">${a.passed}</td><td class="num">${a.failed}</td><td class="num">${a.skipped}</td><td class="num">${a.notRun}</td></tr>`).join("")}
  </tbody></table>

  <h2>Test cases</h2>
  <div class="toolbar">
    <button data-f="all" class="on">All</button><button data-f="passed">Passed</button><button data-f="failed">Failed</button><button data-f="skipped">Skipped</button><button data-f="not run">Not run</button>
    <select id="area"><option value="">All areas</option>${[...new Map(r.cases.map((c) => [c.areaCode, c.area]))].map(([code, name]) => `<option value="${esc(code)}">${esc(name)}</option>`).join("")}</select>
    <input id="q" type="search" placeholder="Search test cases, IDs or files…"><span class="count" id="count"></span>
  </div>
  <table id="cases"><thead><tr><th>ID</th><th>Test case</th><th>Area</th><th>Layer</th><th>Status</th><th class="num">Duration</th><th>Location</th></tr></thead><tbody>${rows}</tbody></table>
</main>
<script>
  const rows=[...document.querySelectorAll('#cases tbody tr')];let f='all';
  const q=document.getElementById('q'),area=document.getElementById('area'),count=document.getElementById('count');
  function apply(){const s=q.value.trim().toLowerCase();let n=0;for(const r of rows){const ok=(f==='all'||r.dataset.status===f)&&(!area.value||r.dataset.area===area.value)&&(!s||r.dataset.text.includes(s));r.style.display=ok?'':'none';if(ok)n++}count.textContent=n+' of '+rows.length+' shown'}
  document.querySelectorAll('.toolbar button').forEach(b=>b.onclick=()=>{document.querySelectorAll('.toolbar button').forEach(x=>x.classList.remove('on'));b.classList.add('on');f=b.dataset.f;apply()});
  q.oninput=apply;area.onchange=apply;apply();
</script>
<script type="application/json" id="dl-csv">${embed(downloads.csv)}</script>
<script type="application/json" id="dl-md">${embed(downloads.md)}</script>
<script type="application/json" id="dl-json">${embed(JSON.stringify(r, null, 2))}</script>
<script>
  const base='findit-test-report-'+${embed(fileStem(r))};
  const data=(id)=>JSON.parse(document.getElementById(id).textContent);
  function save(text,name,type){const url=URL.createObjectURL(new Blob([text],{type}));const a=document.createElement('a');a.href=url;a.download=name;document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1000)}
  // For PDF: print everything – all rows (ignoring filters) and every error message expanded.
  let opened=[];
  addEventListener('beforeprint',()=>{opened=[...document.querySelectorAll('details:not([open])')];opened.forEach(d=>d.open=true)});
  addEventListener('afterprint',()=>{opened.forEach(d=>d.open=false);opened=[]});
  document.querySelectorAll('.downloads button').forEach(b=>b.onclick=()=>{
    const k=b.dataset.dl;
    if(k==='pdf')return window.print();
    if(k==='csv')return save(data('dl-csv'),base+'.csv','text/csv;charset=utf-8');
    if(k==='md')return save(data('dl-md'),base+'.md','text/markdown;charset=utf-8');
    if(k==='json')return save(data('dl-json'),base+'.json','application/json');
  });
</script></body></html>`;
}

/** "2026-12-14_0051_f6e5402" – used for downloaded file names. */
function fileStem(r) {
  const d = new Date(r.generatedAt);
  const pad = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}_${pad(d.getHours())}${pad(d.getMinutes())}${r.commit ? `_${r.commit.short}` : ""}`;
}

export function writeReports(outDir, result) {
  const files = { md: path.join(outDir, "report.md"), html: path.join(outDir, "report.html"), csv: path.join(outDir, "report.csv") };
  const md = markdown(result);
  const table = csv(result);
  writeFileSync(files.md, md);
  writeFileSync(files.csv, table);
  writeFileSync(files.html, html(result, { md, csv: table }));
  return files;
}
