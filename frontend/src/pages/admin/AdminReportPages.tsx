import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Eye, Flag, FlagOff, GitCompareArrows, History, Pencil, RefreshCw, Search } from "lucide-react";
import { useEffect, useState, type FormEvent } from "react";
import { Link, useNavigate, useParams, useSearchParams } from "react-router-dom";
import { ClaimStatusBadge, MatchScore, ReportStatusBadge, TypeBadge } from "../../components/ui/Badges";
import { Alert, EmptyState, ErrorState, PageLoader } from "../../components/ui/Feedback";
import { Field, Select, TextArea, TextInput } from "../../components/ui/Form";
import { ItemImage } from "../../components/ui/ItemImage";
import { DetailRow, PageHeader, Pagination, Tabs } from "../../components/ui/Layout";
import { ConfirmDialog, Modal } from "../../components/ui/Modal";
import { useToast } from "../../components/ui/Toast";
import { useCategories, useLocations } from "../../hooks/queries";
import { api, errorMessage, toQuery } from "../../services/api";
import type { AdminReport, Paged, Report, ReportStatus } from "../../types";
import { formatDate, formatDateTime, humanize, reportStatusLabel } from "../../utils/format";

const ALL_STATUSES = Object.keys(reportStatusLabel) as ReportStatus[];

/** Screens 24 & 25 – All Lost / All Found reports (Report Management list). */
export function AdminReportsPage() {
  const { kind = "all" } = useParams();
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const categories = useCategories();
  const locations = useLocations();
  const type = kind === "lost" ? "LOST" : kind === "found" ? "FOUND" : "";
  const [keyword, setKeyword] = useState(params.get("q") ?? "");
  useEffect(() => setKeyword(params.get("q") ?? ""), [params]);
  const f = {
    type, q: params.get("q") ?? "", status: params.get("status") ?? "", categoryId: params.get("categoryId") ?? "", locationId: params.get("locationId") ?? "",
    dateFrom: params.get("dateFrom") ?? "", dateTo: params.get("dateTo") ?? "", flagged: params.get("flagged") === "true", sort: params.get("sort") ?? "newest", page: Number(params.get("page") ?? 1),
  };
  const set = (patch: Record<string, string>) => {
    const next = new URLSearchParams(params);
    for (const [k, v] of Object.entries(patch)) { if (v) next.set(k, v); else next.delete(k); }
    if (!("page" in patch)) next.delete("page");
    setParams(next);
  };
  const q = useQuery({ queryKey: ["admin", "reports", f], queryFn: () => api<Paged<Report, { counts: { all: number; lost: number; found: number } }>>(`/admin/reports${toQuery({ ...f, pageSize: 15 })}`), placeholderData: keepPreviousData });
  const submit = (e: FormEvent) => { e.preventDefault(); set({ q: keyword.trim() }); };
  const title = type === "LOST" ? "All Lost Reports" : type === "FOUND" ? "All Found Reports" : "All Reports";

  return (
    <div>
      <PageHeader title={title} subtitle="Review, update, flag, close or archive reports. Every change is audit-logged." />
      <Tabs label="Report type" value={kind} onChange={(v) => navigate(`/admin/reports/${v}?${new URLSearchParams({ ...(f.q ? { q: f.q } : {}) })}`)}
        tabs={[{ value: "all", label: "All", count: q.data?.meta.counts.all }, { value: "lost", label: "Lost", count: q.data?.meta.counts.lost }, { value: "found", label: "Found", count: q.data?.meta.counts.found }]} />
      <form onSubmit={submit} className="card-pad my-5 grid gap-3 md:grid-cols-2 xl:grid-cols-7" role="search">
        <div className="relative xl:col-span-2"><Search className="absolute left-3 top-3 h-4 w-4 text-ink-soft" /><input className="input pl-9" placeholder="Keyword, marks or ref" aria-label="Keyword" value={keyword} onChange={(e) => setKeyword(e.target.value)} /></div>
        <Select aria-label="Status" value={f.status} onChange={(e) => set({ status: e.target.value })}><option value="">All statuses</option>{ALL_STATUSES.map((s) => <option key={s} value={s}>{reportStatusLabel[s]}</option>)}</Select>
        <Select aria-label="Category" value={f.categoryId} onChange={(e) => set({ categoryId: e.target.value })}><option value="">All categories</option>{categories.data?.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</Select>
        <Select aria-label="Location" value={f.locationId} onChange={(e) => set({ locationId: e.target.value })}><option value="">All locations</option>{locations.data?.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}</Select>
        <Select aria-label="Sort" value={f.sort} onChange={(e) => set({ sort: e.target.value })}><option value="newest">Newest</option><option value="oldest">Oldest</option><option value="eventDesc">Event date ↓</option><option value="eventAsc">Event date ↑</option><option value="name">Name</option></Select>
        <div className="flex gap-2"><button className="btn-primary flex-1">Search</button></div>
        <div className="flex flex-wrap items-center gap-4 md:col-span-2 xl:col-span-7">
          <label className="flex items-center gap-2 text-sm"><span className="text-ink-muted">From</span><input type="date" className="input py-1.5" value={f.dateFrom} onChange={(e) => set({ dateFrom: e.target.value })} /></label>
          <label className="flex items-center gap-2 text-sm"><span className="text-ink-muted">To</span><input type="date" className="input py-1.5" value={f.dateTo} onChange={(e) => set({ dateTo: e.target.value })} /></label>
          <label className="flex items-center gap-2 text-sm text-ink-muted"><input type="checkbox" className="h-4 w-4 rounded" checked={f.flagged} onChange={(e) => set({ flagged: e.target.checked ? "true" : "" })} /> Flagged only</label>
          <button type="button" className="btn-ghost btn-sm ml-auto" onClick={() => { setKeyword(""); setParams({}); }}>Clear filters</button>
        </div>
      </form>
      {q.isLoading ? <PageLoader /> : q.isError ? <ErrorState message={errorMessage(q.error)} onRetry={() => q.refetch()} /> : q.data!.data.length === 0 ? <EmptyState title="No reports match these filters" /> : (
        <>
          <div className="card overflow-x-auto">
            <table className="table">
              <thead><tr><th>Item</th><th>Type</th><th>Status</th><th className="hidden lg:table-cell">Category / location</th><th className="hidden md:table-cell">Date</th><th className="hidden xl:table-cell">Reporter</th><th className="hidden md:table-cell">Match</th><th className="text-right">Actions</th></tr></thead>
              <tbody>{q.data!.data.map((r) => (
                <tr key={r.id}>
                  <td><div className="flex items-center gap-3"><ItemImage id={r.images[0]?.id} alt={r.name} className="h-10 w-10 shrink-0 rounded-lg" /><div><p className="flex items-center gap-1 font-medium">{r.name}{r.isFlagged && <Flag className="h-3.5 w-3.5 text-red-500" aria-label="Flagged" />}</p><p className="text-xs text-ink-muted">{r.ref}</p></div></div></td>
                  <td><TypeBadge type={r.type} /></td>
                  <td><ReportStatusBadge status={r.status} /></td>
                  <td className="hidden lg:table-cell"><p>{r.category.name}</p><p className="text-xs text-ink-muted">{r.location.name}</p></td>
                  <td className="hidden md:table-cell">{formatDate(r.eventDate)}</td>
                  <td className="hidden xl:table-cell">{r.creator?.displayName}</td>
                  <td className="hidden md:table-cell">{r.matchScore ? <MatchScore score={r.matchScore} /> : <span className="text-ink-soft">—</span>}</td>
                  <td className="text-right"><Link to={`/admin/reports/manage/${r.id}`} className="btn-ghost btn-sm text-primary"><Eye className="h-3.5 w-3.5" /> Manage</Link></td>
                </tr>
              ))}</tbody>
            </table>
          </div>
          <Pagination meta={q.data!.meta} onPage={(p) => set({ page: String(p) })} />
        </>
      )}
    </div>
  );
}

/** Screen 26 – Report Details / Report Management (FR-ADMIN-02, status transitions with audit trail). */
export function AdminReportDetailsPage() {
  const { id } = useParams();
  const toast = useToast();
  const qc = useQueryClient();
  const categories = useCategories();
  const locations = useLocations();
  const [editOpen, setEditOpen] = useState(false);
  const [statusTarget, setStatusTarget] = useState<ReportStatus | null>(null);
  const [flagOpen, setFlagOpen] = useState(false);
  const [form, setForm] = useState<Record<string, string>>({});
  const q = useQuery({ queryKey: ["admin", "report", id], queryFn: () => api<{ data: AdminReport }>(`/admin/reports/${id}`).then((r) => r.data) });
  const done = (msg: string) => { toast.success(msg); void qc.invalidateQueries(); };
  const changeStatus = useMutation({ mutationFn: ({ status, reason }: { status: ReportStatus; reason: string }) => api(`/admin/reports/${id}/status`, { method: "POST", body: { status, reason } }), onSuccess: () => { setStatusTarget(null); done("Status updated."); }, onError: (e) => toast.error(errorMessage(e)) });
  const flag = useMutation({ mutationFn: (body: { flagged: boolean; reason?: string }) => api(`/admin/reports/${id}/flag`, { method: "POST", body }), onSuccess: (_d, v) => { setFlagOpen(false); done(v.flagged ? "Report flagged." : "Flag removed."); }, onError: (e) => toast.error(errorMessage(e)) });
  const refresh = useMutation({ mutationFn: () => api(`/admin/reports/${id}/refresh-matches`, { method: "POST" }), onSuccess: () => done("Matching queued – results update in a few seconds."), onError: (e) => toast.error(errorMessage(e)) });
  const save = useMutation({
    mutationFn: () => api(`/admin/reports/${id}`, { method: "PATCH", body: Object.fromEntries(Object.entries(form).map(([k, v]) => [k, k === "approximateTime" && !v ? null : v])) }),
    onSuccess: () => { setEditOpen(false); done("Report updated."); }, onError: (e) => toast.error(errorMessage(e)),
  });
  if (q.isLoading) return <PageLoader />;
  if (q.isError) return <ErrorState message={errorMessage(q.error)} onRetry={() => q.refetch()} />;
  const r = q.data!;
  const openEdit = () => { setForm({ name: r.name, description: r.description, categoryId: r.category.id, locationId: r.location.id, brand: r.brand ?? "", color: r.color ?? "", identifyingMarks: r.identifyingMarks ?? "", eventDate: r.eventDate, approximateTime: r.approximateTime ?? "", ...(r.type === "FOUND" ? { additionalInfo: r.additionalInfo ?? "" } : {}), internalNote: r.internalNote ?? "" }); setEditOpen(true); };
  const fld = (k: string) => ({ value: form[k] ?? "", onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) => setForm((s) => ({ ...s, [k]: e.target.value })) });

  return (
    <div>
      <PageHeader back={{ to: `/admin/reports/${r.type === "LOST" ? "lost" : "found"}`, label: "Back to reports" }}
        title={<span className="flex flex-wrap items-center gap-3">{r.name} <TypeBadge type={r.type} /> <ReportStatusBadge status={r.status} />{r.isFlagged && <span className="badge bg-red-100 text-red-700"><Flag className="h-3 w-3" /> Flagged</span>}</span>}
        subtitle={`${r.ref} · reported by ${r.creator?.displayName} (${r.creator?.email}) on ${formatDateTime(r.createdAt)}`}
        actions={<>
          <button className="btn-secondary" onClick={openEdit}><Pencil className="h-4 w-4" /> Edit</button>
          <button className="btn-secondary" onClick={() => (r.isFlagged ? flag.mutate({ flagged: false }) : setFlagOpen(true))}>{r.isFlagged ? <><FlagOff className="h-4 w-4" /> Unflag</> : <><Flag className="h-4 w-4" /> Flag</>}</button>
          <button className="btn-secondary" onClick={() => refresh.mutate()} disabled={refresh.isPending}><RefreshCw className="h-4 w-4" /> Re-run matching</button>
          <Link className="btn-secondary" to={`/admin/matches?q=${encodeURIComponent(r.name)}`}><GitCompareArrows className="h-4 w-4" /> Matches ({r.matchCount ?? 0})</Link>
        </>} />
      {r.isFlagged && r.flagReason && <Alert kind="error" className="mb-4">Flag reason: {r.flagReason}</Alert>}
      <div className="grid gap-6 lg:grid-cols-3">
        <div className="space-y-6 lg:col-span-2">
          <section className="card-pad">
            <div className="flex flex-col gap-5 sm:flex-row">
              <ItemImage id={r.images[0]?.id} alt={r.name} className="h-40 w-full shrink-0 rounded-xl sm:w-48" />
              <dl className="flex-1 divide-y divide-slate-100">
                <DetailRow label="Description">{r.description}</DetailRow>
                <DetailRow label="Category">{r.category.name}</DetailRow>
                <DetailRow label="Location">{r.location.name}{r.location.building ? ` · ${r.location.building}` : ""}</DetailRow>
                <DetailRow label={r.type === "LOST" ? "Last seen" : "Found on"}>{formatDate(r.eventDate)}{r.approximateTime ? ` at ${r.approximateTime}` : ""}</DetailRow>
                <DetailRow label="Brand / color">{[r.brand, r.color].filter(Boolean).join(" · ") || "—"}</DetailRow>
                <DetailRow label="Identifying marks">{r.identifyingMarks}</DetailRow>
                {r.type === "FOUND" && <DetailRow label="Additional info">{r.additionalInfo}</DetailRow>}
                <DetailRow label="Internal note">{r.internalNote ? <span className="whitespace-pre-line">{r.internalNote}</span> : <span className="text-ink-soft">None (admins only)</span>}</DetailRow>
              </dl>
            </div>
          </section>
          <section className="card-pad">
            <h2 className="section-title mb-3">{r.type === "FOUND" ? "Claims on this item" : "Claims linked to this lost report"}</h2>
            {r.claims.length === 0 ? <p className="text-sm text-ink-muted">No claims.</p> : (
              <ul className="divide-y divide-slate-100">{r.claims.map((c) => (
                <li key={c.id} className="flex items-center justify-between py-2.5 text-sm"><span><Link className="link" to={`/admin/claims/${c.id}`}>C-{String(c.refNo).padStart(5, "0")}</Link> · {c.claimant.displayName} · {formatDate(c.createdAt)}</span><ClaimStatusBadge status={c.status} /></li>
              ))}</ul>
            )}
          </section>
          <section className="card-pad">
            <h2 className="section-title mb-3 flex items-center gap-2"><History className="h-4 w-4 text-primary" /> Audit history</h2>
            {r.history.length === 0 ? <p className="text-sm text-ink-muted">No history.</p> : (
              <ol className="space-y-3 border-l-2 border-slate-100 pl-4">{r.history.map((h) => (
                <li key={h.id} className="text-sm"><p className="font-medium">{humanize(h.action)} <span className="font-normal text-ink-muted">by {h.actor?.displayName ?? "System"} · {formatDateTime(h.createdAt)}</span></p>
                  {h.after != null && <pre className="mt-1 overflow-x-auto rounded-lg bg-slate-50 p-2 text-[11px] text-ink-muted">{JSON.stringify({ before: h.before ?? undefined, after: h.after }, null, 1)}</pre>}</li>
              ))}</ol>
            )}
          </section>
        </div>
        <aside className="space-y-6">
          <section className="card-pad">
            <h2 className="section-title mb-1">Change status</h2>
            <p className="mb-4 text-xs text-ink-muted">Only valid transitions are offered. Claim-driven statuses (Under review, Awaiting handover, Returned) are managed through the claims workflow.</p>
            {r.allowedTransitions.length === 0 ? <Alert kind="info">No manual transitions available from "{reportStatusLabel[r.status]}".</Alert> : (
              <div className="flex flex-col gap-2">{r.allowedTransitions.map((s) => <button key={s} className="btn-secondary justify-start" onClick={() => setStatusTarget(s)}>Move to <ReportStatusBadge status={s} /></button>)}</div>
            )}
          </section>
          <section className="card-pad text-sm">
            <h2 className="section-title mb-2">Reporter</h2>
            <p className="font-medium">{r.creator?.displayName}</p><p className="text-ink-muted">{r.creator?.email}</p>{r.creator?.department && <p className="text-ink-muted">{r.creator.department}</p>}
            {r.creator && <Link to={`/admin/users/${r.creator.id}`} className="link mt-2 inline-block">View user</Link>}
          </section>
          <Link to={`/items/${r.id}`} className="btn-secondary w-full">View as employee page</Link>
        </aside>
      </div>

      <ConfirmDialog open={!!statusTarget} onClose={() => setStatusTarget(null)} busy={changeStatus.isPending} tone={statusTarget === "ARCHIVED" || statusTarget === "CLOSED" ? "danger" : "primary"}
        title={`Move report to "${statusTarget ? reportStatusLabel[statusTarget] : ""}"?`} message="The reporter will be notified and the change recorded in the audit log." confirmLabel="Change status"
        reason={{ label: "Reason", required: true }} onConfirm={(reason) => { if (statusTarget) changeStatus.mutate({ status: statusTarget, reason }); }} />
      <ConfirmDialog open={flagOpen} onClose={() => setFlagOpen(false)} busy={flag.isPending} tone="danger" title="Flag this report?" message="Flagged reports are highlighted to administrators for follow-up (e.g. suspicious or inappropriate content)." confirmLabel="Flag report"
        reason={{ label: "Reason", required: true }} onConfirm={(reason) => flag.mutate({ flagged: true, reason })} />
      <Modal open={editOpen} onClose={() => setEditOpen(false)} title="Edit report" description="Changes to matching fields will refresh potential matches." size="lg"
        footer={<><button className="btn-secondary" onClick={() => setEditOpen(false)}>Cancel</button><button className="btn-primary" disabled={save.isPending} onClick={() => save.mutate()}>{save.isPending ? "Saving…" : "Save changes"}</button></>}>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Item name" htmlFor="e-name" required><TextInput id="e-name" {...fld("name")} /></Field>
          <Field label="Category" htmlFor="e-cat" required><Select id="e-cat" {...fld("categoryId")}>{categories.data?.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</Select></Field>
          <Field label="Description" htmlFor="e-desc" required className="sm:col-span-2"><TextArea id="e-desc" {...fld("description")} /></Field>
          <Field label="Brand" htmlFor="e-brand"><TextInput id="e-brand" {...fld("brand")} /></Field>
          <Field label="Color" htmlFor="e-color"><TextInput id="e-color" {...fld("color")} /></Field>
          <Field label="Location" htmlFor="e-loc" required><Select id="e-loc" {...fld("locationId")}>{locations.data?.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}</Select></Field>
          <div className="grid grid-cols-2 gap-2"><Field label="Date" htmlFor="e-date" required><TextInput id="e-date" type="date" {...fld("eventDate")} /></Field><Field label="Time" htmlFor="e-time"><TextInput id="e-time" type="time" {...fld("approximateTime")} /></Field></div>
          <Field label="Identifying marks" htmlFor="e-marks" className="sm:col-span-2"><TextArea id="e-marks" className="min-h-[70px]" {...fld("identifyingMarks")} /></Field>
          {r.type === "FOUND" && <Field label="Additional info" htmlFor="e-add" className="sm:col-span-2"><TextArea id="e-add" className="min-h-[70px]" {...fld("additionalInfo")} /></Field>}
          <Field label="Internal note (admins only)" htmlFor="e-note" className="sm:col-span-2"><TextArea id="e-note" className="min-h-[70px]" {...fld("internalNote")} /></Field>
        </div>
      </Modal>
    </div>
  );
}
