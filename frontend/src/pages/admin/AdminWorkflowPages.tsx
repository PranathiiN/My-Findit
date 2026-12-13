import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { AlertTriangle, CheckCircle2, Eye, GitCompareArrows, Handshake, PlayCircle, RefreshCw, Search, ShieldCheck, XCircle } from "lucide-react";
import { useEffect, useState, type FormEvent } from "react";
import { Link, useParams, useSearchParams } from "react-router-dom";
import { ClaimMessages, ClaimTimeline, EvidenceList } from "../employee/ClaimPages";
import { ClaimStatusBadge, MatchScore, ReportStatusBadge } from "../../components/ui/Badges";
import { Alert, EmptyState, ErrorState, PageLoader } from "../../components/ui/Feedback";
import { Field, Select, TextArea, TextInput } from "../../components/ui/Form";
import { ItemImage } from "../../components/ui/ItemImage";
import { PageHeader, Pagination, Tabs } from "../../components/ui/Layout";
import { ConfirmDialog, Modal } from "../../components/ui/Modal";
import { useToast } from "../../components/ui/Toast";
import { api, ApiError, errorMessage, toQuery } from "../../services/api";
import type { AwaitingHandover, Claim, ClaimStatus, Match, Paged, Recovery } from "../../types";
import { claimStatusLabel, formatDate, formatDateTime, humanize, timeAgo } from "../../utils/format";

// ---------------------------------------------------------------- Screen 27 – Match Management
export function AdminMatchesPage() {
  const [params, setParams] = useSearchParams();
  const toast = useToast();
  const qc = useQueryClient();
  const [keyword, setKeyword] = useState(params.get("q") ?? "");
  const f = { status: params.get("status") ?? "", minScore: params.get("minScore") ?? "", q: params.get("q") ?? "", activeOnly: params.get("activeOnly") === "true", page: Number(params.get("page") ?? 1) };
  const set = (patch: Record<string, string>) => { const n = new URLSearchParams(params); for (const [k, v] of Object.entries(patch)) { if (v) n.set(k, v); else n.delete(k); } if (!("page" in patch)) n.delete("page"); setParams(n); };
  const q = useQuery({ queryKey: ["admin", "matches", f], queryFn: () => api<Paged<Match>>(`/admin/matches${toQuery({ ...f, pageSize: 10 })}`), placeholderData: keepPreviousData });
  const refreshAll = useMutation({ mutationFn: () => api<{ data: { queuedReports: number } }>("/admin/matches/refresh", { method: "POST" }), onSuccess: (r) => { toast.success(`Matching queued for ${r.data.queuedReports} active reports.`); setTimeout(() => void qc.invalidateQueries({ queryKey: ["admin", "matches"] }), 2500); }, onError: (e) => toast.error(errorMessage(e)) });
  return (
    <div>
      <PageHeader title="Match Management" subtitle="Review rule-based suggestions, dismiss false positives and refresh matching."
        actions={<button className="btn-secondary" onClick={() => refreshAll.mutate()} disabled={refreshAll.isPending}><RefreshCw className="h-4 w-4" /> Re-run all matching</button>} />
      <form className="card-pad mb-5 grid gap-3 md:grid-cols-5" onSubmit={(e: FormEvent) => { e.preventDefault(); set({ q: keyword.trim() }); }} role="search">
        <div className="relative md:col-span-2"><Search className="absolute left-3 top-3 h-4 w-4 text-ink-soft" /><input className="input pl-9" placeholder="Item name" aria-label="Item name" value={keyword} onChange={(e) => setKeyword(e.target.value)} /></div>
        <Select aria-label="Status" value={f.status} onChange={(e) => set({ status: e.target.value })}><option value="">All statuses</option><option value="SUGGESTED">New</option><option value="VIEWED">Viewed</option><option value="CONFIRMED">Confirmed</option><option value="DISMISSED">Dismissed</option></Select>
        <Select aria-label="Minimum score" value={f.minScore} onChange={(e) => set({ minScore: e.target.value })}><option value="">Any score</option><option value="80">80% and above</option><option value="65">65% and above</option><option value="55">55% and above</option></Select>
        <button className="btn-primary">Search</button>
        <label className="flex items-center gap-2 text-sm text-ink-muted md:col-span-5"><input type="checkbox" className="h-4 w-4 rounded" checked={f.activeOnly} onChange={(e) => set({ activeOnly: e.target.checked ? "true" : "" })} /> Only matches between still-open reports</label>
      </form>
      {q.isLoading ? <PageLoader /> : q.isError ? <ErrorState message={errorMessage(q.error)} onRetry={() => q.refetch()} /> : q.data!.data.length === 0 ? <EmptyState icon={<GitCompareArrows className="h-6 w-6" />} title="No matches" message="No suggestions match these filters." /> : (
        <>
          <ul className="space-y-3">{q.data!.data.map((m) => (
            <li key={m.id} className="card flex flex-col gap-4 p-4 md:flex-row md:items-center">
              <div className="grid flex-1 gap-3 sm:grid-cols-2">
                {[m.lostReport, m.foundReport].map((r) => (
                  <div key={r.id} className="flex items-center gap-3">
                    <ItemImage id={r.imageId} alt={r.name} className="h-14 w-14 shrink-0 rounded-lg" />
                    <div className="min-w-0"><p className="truncate text-sm font-semibold">{r.name}</p><p className="text-xs text-ink-muted">{r.ref} · {r.creator.displayName}</p><ReportStatusBadge status={r.status} /></div>
                  </div>
                ))}
              </div>
              <div className="flex items-center gap-3"><MatchScore score={m.score} /><span className="badge bg-slate-100 text-slate-600">{humanize(m.status)}</span><Link to={`/admin/matches/${m.id}`} className="btn-secondary btn-sm"><Eye className="h-3.5 w-3.5" /> Review</Link></div>
            </li>
          ))}</ul>
          <Pagination meta={q.data!.meta} onPage={(p) => set({ page: String(p) })} />
        </>
      )}
    </div>
  );
}

// ---------------------------------------------------------------- Screen 29 – Claims Review Queue
export function AdminClaimsPage() {
  const [params, setParams] = useSearchParams();
  const [keyword, setKeyword] = useState(params.get("q") ?? "");
  const f = { status: params.get("status") ?? "", q: params.get("q") ?? "", sort: params.get("sort") ?? "oldest", conflictsOnly: params.get("conflicts") === "1", page: Number(params.get("page") ?? 1) };
  const set = (patch: Record<string, string>) => { const n = new URLSearchParams(params); for (const [k, v] of Object.entries(patch)) { if (v) n.set(k, v); else n.delete(k); } if (!("page" in patch)) n.delete("page"); setParams(n); };
  const q = useQuery({ queryKey: ["admin", "claims", f], queryFn: () => api<Paged<Claim>>(`/admin/claims${toQuery({ ...f, pageSize: 15 })}`), placeholderData: keepPreviousData });
  const tabs: { value: string; label: string }[] = [{ value: "", label: "All" }, ...(["PENDING", "UNDER_REVIEW", "APPROVED", "REJECTED", "COMPLETED", "WITHDRAWN"] as ClaimStatus[]).map((s) => ({ value: s, label: claimStatusLabel[s] }))];
  return (
    <div>
      <PageHeader title="Claims Review Queue" subtitle="Verify ownership before any handover. Claims are never approved automatically." />
      <Tabs label="Claim status" value={f.status} onChange={(v) => set({ status: v })} tabs={tabs} />
      <form className="card-pad my-5 grid gap-3 md:grid-cols-4" onSubmit={(e: FormEvent) => { e.preventDefault(); set({ q: keyword.trim() }); }} role="search">
        <div className="relative md:col-span-2"><Search className="absolute left-3 top-3 h-4 w-4 text-ink-soft" /><input className="input pl-9" placeholder="Item, claimant or claim ref (C-00001)" aria-label="Search claims" value={keyword} onChange={(e) => setKeyword(e.target.value)} /></div>
        <Select aria-label="Sort" value={f.sort} onChange={(e) => set({ sort: e.target.value })}><option value="oldest">Oldest first (FIFO)</option><option value="newest">Newest first</option></Select>
        <button className="btn-primary">Search</button>
        <label className="flex items-center gap-2 text-sm text-ink-muted md:col-span-4"><input type="checkbox" className="h-4 w-4 rounded" checked={f.conflictsOnly} onChange={(e) => set({ conflicts: e.target.checked ? "1" : "" })} /> Only items with conflicting (multiple active) claims</label>
      </form>
      {q.isLoading ? <PageLoader /> : q.isError ? <ErrorState message={errorMessage(q.error)} onRetry={() => q.refetch()} /> : q.data!.data.length === 0 ? <EmptyState title="No claims in this view" /> : (
        <>
          <div className="card overflow-x-auto">
            <table className="table">
              <thead><tr><th>Claim</th><th>Item</th><th>Claimant</th><th>Status</th><th className="hidden md:table-cell">Submitted</th><th className="hidden lg:table-cell">Evidence</th><th /></tr></thead>
              <tbody>{q.data!.data.map((c) => (
                <tr key={c.id}>
                  <td className="font-medium">{c.ref}{c.hasConflict && <span className="badge ml-2 bg-red-50 text-red-700 ring-1 ring-red-100" title="Multiple active claims on this item"><AlertTriangle className="h-3 w-3" /> Conflict</span>}</td>
                  <td><div className="flex items-center gap-2"><ItemImage id={c.foundReport.imageIds[0]} alt={c.foundReport.name} className="h-9 w-9 shrink-0 rounded-lg" /><div><p>{c.foundReport.name}</p><p className="text-xs text-ink-muted">{c.foundReport.ref}</p></div></div></td>
                  <td><p>{c.claimant.displayName}</p><p className="text-xs text-ink-muted">{c.claimant.email}</p></td>
                  <td><ClaimStatusBadge status={c.status} /></td>
                  <td className="hidden md:table-cell" title={formatDateTime(c.createdAt)}>{timeAgo(c.createdAt)}</td>
                  <td className="hidden lg:table-cell">{c.evidence.length} file(s)</td>
                  <td className="text-right"><Link to={`/admin/claims/${c.id}`} className="btn-ghost btn-sm text-primary">Review</Link></td>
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

// ---------------------------------------------------------------- Screen 30 – Claim Review Details
export function AdminClaimReviewPage() {
  const { id } = useParams();
  const toast = useToast();
  const qc = useQueryClient();
  const [dialog, setDialog] = useState<null | "start" | "approve" | "reject">(null);
  const [handoverOpen, setHandoverOpen] = useState(false);
  const q = useQuery({ queryKey: ["claim", id], queryFn: () => api<{ data: Claim }>(`/claims/${id}`).then((r) => r.data) });
  const act = useMutation({
    mutationFn: ({ action, reason }: { action: "start-review" | "approve" | "reject"; reason?: string }) => api(`/admin/claims/${id}/${action}`, { method: "POST", body: reason ? { reason } : {} }),
    onSuccess: (_d, v) => { setDialog(null); toast.success(v.action === "approve" ? "Claim approved. Record the handover once the item is collected." : v.action === "reject" ? "Claim rejected. The claimant has been notified." : "Claim moved to review."); void qc.invalidateQueries(); },
    onError: (e) => { toast.error(errorMessage(e)); void qc.invalidateQueries({ queryKey: ["claim", id] }); },
  });
  if (q.isLoading) return <PageLoader />;
  if (q.isError) return <ErrorState message={errorMessage(q.error)} onRetry={() => q.refetch()} />;
  const c = q.data!;
  const p = c.permissions;
  return (
    <div>
      <PageHeader back={{ to: "/admin/claims", label: "Back to claims queue" }} title={<span className="flex flex-wrap items-center gap-3">Claim {c.ref} <ClaimStatusBadge status={c.status} /></span>}
        subtitle={`Submitted ${formatDateTime(c.createdAt)} by ${c.claimant.displayName}`}
        actions={<>
          {p.canStartReview && <button className="btn-secondary" onClick={() => setDialog("start")}><PlayCircle className="h-4 w-4" /> Start review</button>}
          {p.canReject && <button className="btn-secondary text-red-600" onClick={() => setDialog("reject")}><XCircle className="h-4 w-4" /> {c.status === "APPROVED" ? "Revoke approval" : "Reject"}</button>}
          {p.canApprove && <button className="btn-success" onClick={() => setDialog("approve")}><CheckCircle2 className="h-4 w-4" /> Approve</button>}
          {p.canHandover && <button className="btn-primary" onClick={() => setHandoverOpen(true)}><Handshake className="h-4 w-4" /> Record handover</button>}
        </>} />
      {c.hasConflict && <Alert kind="warning" className="mb-4" title="Conflicting claims">This item has other active claims (see right). Only one claim can be approved; when the handover is recorded, the remaining claims are closed automatically.</Alert>}
      <div className="card-pad mb-6"><ClaimTimeline c={c} /></div>
      <div className="grid gap-6 lg:grid-cols-3">
        <div className="space-y-6 lg:col-span-2">
          <section className="card-pad">
            <h2 className="section-title mb-3">Claimant's explanation</h2>
            <p className="whitespace-pre-line text-sm">{c.explanation}</p>
            {c.supportingInfo && <><h3 className="mb-1 mt-4 text-sm font-semibold">Supporting information</h3><p className="whitespace-pre-line text-sm">{c.supportingInfo}</p></>}
          </section>
          <section className="card-pad">
            <h2 className="section-title mb-1 flex items-center gap-2"><ShieldCheck className="h-4 w-4 text-primary" /> Private evidence</h2>
            <p className="mb-4 text-xs text-ink-muted">Confidential – visible to the claimant and authorised reviewers only.</p>
            <EvidenceList evidence={c.evidence} />
          </section>
          <section className="card-pad">
            <h2 className="section-title mb-3">Compare with the found report</h2>
            <div className="grid gap-4 md:grid-cols-2">
              <div className="rounded-xl border border-slate-200 p-4 text-sm">
                <p className="mb-2 text-xs font-semibold uppercase text-ink-muted">Found item (confidential details)</p>
                <p className="font-semibold"><Link className="hover:text-primary" to={`/admin/reports/manage/${c.foundReport.id}`}>{c.foundReport.ref} · {c.foundReport.name}</Link></p>
                <p className="mt-1">{c.foundReport.description}</p>
                <dl className="mt-2 space-y-1 text-xs text-ink-muted"><div>Brand/color: {[c.foundReport.brand, c.foundReport.color].filter(Boolean).join(" · ") || "—"}</div><div className="text-ink"><strong>Identifying marks:</strong> {c.foundReport.identifyingMarks ?? "—"}</div><div>{c.foundReport.location} · {formatDate(c.foundReport.eventDate)}</div><div>Found by {c.foundReport.creator?.displayName}</div></dl>
              </div>
              <div className="rounded-xl border border-slate-200 p-4 text-sm">
                <p className="mb-2 text-xs font-semibold uppercase text-ink-muted">Claimant's linked lost report</p>
                {c.lostReport ? (<>
                  <p className="font-semibold"><Link className="hover:text-primary" to={`/admin/reports/manage/${c.lostReport.id}`}>{c.lostReport.ref} · {c.lostReport.name}</Link></p>
                  <p className="mt-1">{c.lostReport.description}</p>
                  <dl className="mt-2 space-y-1 text-xs text-ink-muted"><div className="text-ink"><strong>Identifying marks:</strong> {c.lostReport.identifyingMarks ?? "—"}</div><div>{c.lostReport.location} · {formatDate(c.lostReport.eventDate)}</div></dl>
                  {c.match && <div className="mt-3 flex items-center gap-2"><MatchScore score={c.match.score} /><Link to={`/admin/matches/${c.match.id}`} className="link text-xs">Match details</Link></div>}
                </>) : <p className="text-ink-muted">No lost report linked.</p>}
              </div>
            </div>
          </section>
          <ClaimMessages c={c} admin />
        </div>
        <aside className="space-y-6">
          <section className="card overflow-hidden"><ItemImage id={c.foundReport.imageIds[0]} alt={c.foundReport.name} className="h-44 w-full" /><div className="p-4"><ReportStatusBadge status={c.foundReport.status} /></div></section>
          <section className="card-pad text-sm">
            <h2 className="section-title mb-2">Claimant</h2>
            <p className="font-medium">{c.claimant.displayName}</p><p className="text-ink-muted">{c.claimant.email}</p>
            {c.claimant.department && <p className="text-ink-muted">{c.claimant.department}</p>}{c.claimant.phone && <p className="text-ink-muted">{c.claimant.phone}</p>}
            <Link to={`/admin/users/${c.claimant.id}`} className="link mt-2 inline-block">View user</Link>
          </section>
          {c.reviewer && <section className="card-pad text-sm"><h2 className="section-title mb-1">Decision</h2><p>Reviewer: {c.reviewer.displayName}</p>{c.decidedAt && <p className="text-ink-muted">Decided {formatDateTime(c.decidedAt)}</p>}{c.decisionReason && <p className="mt-2 rounded-lg bg-slate-50 p-2">{c.decisionReason}</p>}</section>}
          <section className="card-pad text-sm">
            <h2 className="section-title mb-2">Other claims on this item</h2>
            {c.competingClaims?.length ? <ul className="space-y-2">{c.competingClaims.map((x) => <li key={x.id} className="flex items-center justify-between gap-2"><Link className="link" to={`/admin/claims/${x.id}`}>{x.ref} · {x.claimant.displayName}</Link><ClaimStatusBadge status={x.status} /></li>)}</ul> : <p className="text-ink-muted">None.</p>}
          </section>
          {c.recovery && <section className="card-pad text-sm"><h2 className="section-title mb-1">Handover</h2><p>To {c.recovery.recipientName} · {formatDateTime(c.recovery.handedOverAt)}</p><Link to={`/admin/recovery/${c.recovery.id}`} className="link">Recovery record</Link></section>}
          <section className="card-pad text-sm">
            <h2 className="section-title mb-2">History</h2>
            <ol className="space-y-2 border-l-2 border-slate-100 pl-3">{c.history?.map((h) => <li key={h.id}><p className="font-medium">{humanize(h.action)}</p><p className="text-xs text-ink-muted">{h.actor?.displayName ?? "System"} · {formatDateTime(h.createdAt)}</p></li>)}</ol>
          </section>
        </aside>
      </div>
      <ConfirmDialog open={dialog === "start"} onClose={() => setDialog(null)} busy={act.isPending} confirmLabel="Start review" title="Start reviewing this claim?" message="You'll be recorded as the reviewer and the claimant will be notified." onConfirm={() => act.mutate({ action: "start-review" })} />
      <ConfirmDialog open={dialog === "approve"} onClose={() => setDialog(null)} busy={act.isPending} tone="success" confirmLabel="Approve claim" title="Approve ownership claim?"
        message={<>Only approve after verifying the claimant's identity and evidence. Approval does <strong>not</strong> complete the return – record the handover once the item has been physically collected.</>}
        reason={{ label: "Note to claimant (optional)", placeholder: "e.g. Collect from reception between 10:00–16:00" }} onConfirm={(reason) => act.mutate({ action: "approve", reason: reason || undefined })} />
      <ConfirmDialog open={dialog === "reject"} onClose={() => setDialog(null)} busy={act.isPending} tone="danger" confirmLabel={c.status === "APPROVED" ? "Revoke approval" : "Reject claim"} title={c.status === "APPROVED" ? "Revoke approval and reject?" : "Reject this claim?"}
        message="The claimant will be notified with your reason." reason={{ label: "Reason (shared with the claimant)", required: true, minLength: 5 }} onConfirm={(reason) => act.mutate({ action: "reject", reason })} />
      <HandoverDialog open={handoverOpen} onClose={() => setHandoverOpen(false)} claim={{ id: c.id, ref: c.ref, claimantName: c.claimant.displayName, itemName: c.foundReport.name, lostReportId: c.lostReport?.id }} />
    </div>
  );
}

// ---------------------------------------------------------------- Handover dialog (Screen 31 action)
function localNow() {
  const d = new Date();
  d.setMinutes(d.getMinutes() - d.getTimezoneOffset());
  return d.toISOString().slice(0, 16);
}

export function HandoverDialog({ open, onClose, claim }: { open: boolean; onClose: () => void; claim: { id: string; ref: string; claimantName: string; itemName: string; lostReportId?: string } }) {
  const toast = useToast();
  const qc = useQueryClient();
  const [form, setForm] = useState({ handedOverAt: localNow(), recipientName: claim.claimantName, notes: "", identityVerified: false });
  const [errors, setErrors] = useState<Record<string, string>>({});
  useEffect(() => { if (open) { setForm({ handedOverAt: localNow(), recipientName: claim.claimantName, notes: "", identityVerified: false }); setErrors({}); } }, [open, claim.claimantName]);
  const save = useMutation({
    mutationFn: () => api<{ data: Recovery }>("/admin/recoveries", { method: "POST", body: { claimId: claim.id, handedOverAt: new Date(form.handedOverAt).toISOString(), recipientName: form.recipientName.trim(), identityVerified: form.identityVerified, notes: form.notes.trim() || null, lostReportId: claim.lostReportId } }),
    onSuccess: () => { toast.success("Handover recorded. The item is now marked as returned."); onClose(); void qc.invalidateQueries(); },
    onError: (e) => { if (e instanceof ApiError && e.details) setErrors(Object.fromEntries(Object.entries(e.details).map(([k, v]) => [k, v[0]]))); toast.error(errorMessage(e)); },
  });
  function submit() {
    const errs: Record<string, string> = {};
    if (!form.handedOverAt) errs.handedOverAt = "Enter the handover date and time";
    else if (new Date(form.handedOverAt).getTime() > Date.now() + 5 * 60_000) errs.handedOverAt = "Handover time cannot be in the future";
    if (form.recipientName.trim().length < 2) errs.recipientName = "Enter the name of the person collecting the item";
    if (!form.identityVerified) errs.identityVerified = "Confirm that you verified the recipient's identity";
    setErrors(errs);
    if (!Object.keys(errs).length) save.mutate();
  }
  return (
    <Modal open={open} onClose={() => !save.isPending && onClose()} title="Record handover" description={`${claim.ref} · ${claim.itemName}`}
      footer={<><button className="btn-secondary" onClick={onClose} disabled={save.isPending}>Cancel</button><button className="btn-primary" onClick={submit} disabled={save.isPending}><Handshake className="h-4 w-4" /> {save.isPending ? "Saving…" : "Complete handover"}</button></>}>
      <div className="space-y-4">
        <Alert kind="info">Completing the handover marks the claim <strong>Completed</strong>, the found item <strong>Returned</strong>, resolves the linked lost report, closes competing claims and notifies everyone involved.</Alert>
        <Field label="Handover date & time" htmlFor="h-date" required error={errors.handedOverAt}><TextInput id="h-date" type="datetime-local" max={localNow()} value={form.handedOverAt} invalid={!!errors.handedOverAt} onChange={(e) => setForm({ ...form, handedOverAt: e.target.value })} /></Field>
        <Field label="Collected by" htmlFor="h-recipient" required error={errors.recipientName} hint="Defaults to the approved claimant. Change if a delegate collected the item."><TextInput id="h-recipient" value={form.recipientName} invalid={!!errors.recipientName} onChange={(e) => setForm({ ...form, recipientName: e.target.value })} /></Field>
        <Field label="Notes" htmlFor="h-notes" hint="e.g. ID checked (employee badge), item condition."><TextArea id="h-notes" value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} maxLength={2000} /></Field>
        <label className="flex items-start gap-3 text-sm"><input type="checkbox" className="mt-0.5 h-4 w-4 rounded" checked={form.identityVerified} onChange={(e) => setForm({ ...form, identityVerified: e.target.checked })} /> I verified the recipient's identity and ownership before handing over the item. I'm recorded as the verifier.</label>
        {errors.identityVerified && <p className="field-error">{errors.identityVerified}</p>}
      </div>
    </Modal>
  );
}

// ---------------------------------------------------------------- Screen 31 – Handover / Recovery Management
export function AdminRecoveryPage() {
  const [params, setParams] = useSearchParams();
  const tab = params.get("tab") ?? "awaiting";
  const [handover, setHandover] = useState<AwaitingHandover | null>(null);
  const [keyword, setKeyword] = useState("");
  const page = Number(params.get("page") ?? 1);
  const awaiting = useQuery({ queryKey: ["admin", "recoveries", "awaiting"], queryFn: () => api<{ data: AwaitingHandover[] }>("/admin/recoveries/awaiting").then((r) => r.data) });
  const records = useQuery({ queryKey: ["admin", "recoveries", "list", params.get("q"), page], queryFn: () => api<Paged<Recovery>>(`/admin/recoveries${toQuery({ q: params.get("q"), page, pageSize: 15 })}`), enabled: tab === "records", placeholderData: keepPreviousData });
  return (
    <div>
      <PageHeader title="Handover / Recovery" subtitle="Record the physical return of items with approved claims." />
      <Tabs label="Recovery views" value={tab} onChange={(v) => setParams({ tab: v })} tabs={[{ value: "awaiting", label: "Awaiting handover", count: awaiting.data?.length }, { value: "records", label: "Recovery records", count: records.data?.meta.total }]} />
      <div className="mt-5">
        {tab === "awaiting" ? (
          awaiting.isLoading ? <PageLoader /> : awaiting.isError ? <ErrorState message={errorMessage(awaiting.error)} onRetry={() => awaiting.refetch()} /> : awaiting.data!.length === 0 ? (
            <EmptyState icon={<Handshake className="h-6 w-6" />} title="Nothing awaiting handover" message="Approved claims appear here until the item is collected." action={<Link to="/admin/claims" className="btn-secondary">Go to claims queue</Link>} />
          ) : (
            <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">{awaiting.data!.map((a) => (
              <div key={a.id} className="card overflow-hidden">
                <ItemImage id={a.foundReport.imageId} alt={a.foundReport.name} className="h-36 w-full" />
                <div className="space-y-2 p-4 text-sm">
                  <p className="font-semibold">{a.foundReport.name} <span className="text-xs font-normal text-ink-muted">{a.foundReport.ref}</span></p>
                  <p className="text-ink-muted">Claimant: <strong className="text-ink">{a.claimant.displayName}</strong>{a.claimant.department ? ` (${a.claimant.department})` : ""}</p>
                  <p className="text-ink-muted">Approved {a.decidedAt ? timeAgo(a.decidedAt) : ""} by {a.reviewer?.displayName ?? "—"}</p>
                  <p className="text-ink-muted">Held at: {a.foundReport.location}</p>
                  <div className="flex gap-2 pt-2"><Link to={`/admin/claims/${a.id}`} className="btn-secondary btn-sm flex-1">View claim</Link><button className="btn-primary btn-sm flex-1" onClick={() => setHandover(a)}><Handshake className="h-3.5 w-3.5" /> Record handover</button></div>
                </div>
              </div>
            ))}</div>
          )
        ) : (
          <>
            <form className="card-pad mb-4 flex gap-3" onSubmit={(e) => { e.preventDefault(); setParams({ tab: "records", ...(keyword ? { q: keyword } : {}) }); }} role="search">
              <input className="input" placeholder="Search item or recipient" aria-label="Search recovery records" value={keyword} onChange={(e) => setKeyword(e.target.value)} /><button className="btn-primary">Search</button>
            </form>
            {records.isLoading ? <PageLoader /> : records.isError ? <ErrorState message={errorMessage(records.error)} onRetry={() => records.refetch()} /> : records.data!.data.length === 0 ? <EmptyState title="No recovery records yet" /> : (
              <>
                <div className="card overflow-x-auto">
                  <table className="table">
                    <thead><tr><th>Record</th><th>Item</th><th>Collected by</th><th className="hidden md:table-cell">Handover</th><th className="hidden lg:table-cell">Verifier</th><th /></tr></thead>
                    <tbody>{records.data!.data.map((r) => (
                      <tr key={r.id}><td className="font-medium">{r.ref}</td><td>{r.foundReport.name}<p className="text-xs text-ink-muted">{r.foundReport.ref}</p></td><td>{r.recipientName}<p className="text-xs text-ink-muted">Claimant: {r.recipient.displayName}</p></td><td className="hidden md:table-cell">{formatDateTime(r.handedOverAt)}</td><td className="hidden lg:table-cell">{r.verifier.displayName}</td><td className="text-right"><Link className="btn-ghost btn-sm text-primary" to={`/admin/recovery/${r.id}`}>View</Link></td></tr>
                    ))}</tbody>
                  </table>
                </div>
                <Pagination meta={records.data!.meta} onPage={(p) => setParams({ tab: "records", page: String(p) })} />
              </>
            )}
          </>
        )}
      </div>
      {handover && <HandoverDialog open onClose={() => setHandover(null)} claim={{ id: handover.id, ref: handover.ref, claimantName: handover.claimant.displayName, itemName: handover.foundReport.name, lostReportId: handover.lostReport?.id }} />}
    </div>
  );
}
