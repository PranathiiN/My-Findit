import { zodResolver } from "@hookform/resolvers/zod";
import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CheckCircle2, CircleDot, ClipboardCheck, Download, FileText, MessageSquare, Paperclip, Send, ShieldCheck, Undo2 } from "lucide-react";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { Link, useNavigate, useParams, useSearchParams } from "react-router-dom";
import { z } from "zod";
import { ClaimStatusBadge, ReportStatusBadge } from "../../components/ui/Badges";
import { EVIDENCE_UPLOAD, FileUpload } from "../../components/ui/FileUpload";
import { Alert, EmptyState, ErrorState, PageLoader } from "../../components/ui/Feedback";
import { Field, Select, TextArea } from "../../components/ui/Form";
import { ItemImage } from "../../components/ui/ItemImage";
import { PageHeader, Pagination } from "../../components/ui/Layout";
import { ConfirmDialog } from "../../components/ui/Modal";
import { useToast } from "../../components/ui/Toast";
import { api, ApiError, errorMessage, fileUrl, multipart, toQuery } from "../../services/api";
import type { Claim, ClaimStatus, Paged, Report } from "../../types";
import { formatBytes, formatDate, formatDateTime } from "../../utils/format";

const claimSchema = z.object({
  lostReportId: z.string().optional(),
  explanation: z.string().trim().min(20, "Explain in at least 20 characters why this item is yours").max(3000),
  supportingInfo: z.string().trim().max(2000).optional(),
  declaration: z.boolean().refine((v) => v, "Please confirm the information is accurate"),
});

/** Screen 17 – Submit Ownership Claim (FR-CLAIM-01/02). */
export function ClaimFormPage() {
  const { id } = useParams();
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const toast = useToast();
  const qc = useQueryClient();
  const [files, setFiles] = useState<File[]>([]);
  const [error, setError] = useState("");
  const item = useQuery({ queryKey: ["report", id], queryFn: () => api<{ data: Report }>(`/reports/${id}`).then((r) => r.data) });
  const myLost = useQuery({ queryKey: ["reports", "mine", "LOST", "open"], queryFn: () => api<Paged<Report>>(`/reports?mine=true&type=LOST&status=OPEN&pageSize=50`).then((r) => r.data) });
  const { register, handleSubmit, setError: setFieldError, formState: { errors, isSubmitting } } = useForm<z.infer<typeof claimSchema>>({
    resolver: zodResolver(claimSchema), defaultValues: { lostReportId: params.get("lostReportId") ?? "", declaration: false },
  });
  const onSubmit = handleSubmit(async (v) => {
    setError("");
    try {
      const r = await api<{ data: Claim }>("/claims", { method: "POST", form: multipart({ foundReportId: id, lostReportId: v.lostReportId || undefined, explanation: v.explanation, supportingInfo: v.supportingInfo || null, declaration: v.declaration }, files, "evidence") });
      await qc.invalidateQueries();
      toast.success("Claim submitted. An administrator will review it.");
      navigate(`/claims/${r.data.id}`, { replace: true });
    } catch (e) {
      if (e instanceof ApiError && e.details) for (const [k, m] of Object.entries(e.details)) setFieldError(k as "explanation", { message: m[0] });
      setError(errorMessage(e, "Could not submit the claim"));
    }
  });
  if (item.isLoading) return <PageLoader />;
  if (item.isError) return <ErrorState message={errorMessage(item.error)} />;
  const r = item.data!;
  if (!r.permissions?.canClaim) {
    return (
      <div className="mx-auto max-w-2xl">
        <PageHeader title="Claim not available" back={{ to: `/items/${r.id}`, label: "Back to item" }} />
        <Alert kind="warning">{r.myClaim ? <>You already have an active claim on this item. <Link className="link" to={`/claims/${r.myClaim.id}`}>View your claim</Link></> : r.type !== "FOUND" ? "Only found items can be claimed." : r.isOwner ? "You cannot claim an item you reported as found." : "This item is not open for claims."}</Alert>
      </div>
    );
  }
  return (
    <div className="mx-auto max-w-4xl">
      <PageHeader title="Claim This Item" subtitle="Explain why this item belongs to you. Your explanation and evidence are private – visible only to you and administrators." back={{ to: `/items/${r.id}`, label: "Back to item" }} />
      <div className="card mb-6 flex items-center gap-4 p-4">
        <ItemImage id={r.images[0]?.id} alt={r.name} className="h-20 w-20 shrink-0 rounded-xl" />
        <div><p className="font-semibold">{r.name}</p><p className="text-sm text-ink-muted">{r.ref} · Found at {r.location.name} on {formatDate(r.eventDate)}</p><div className="mt-1"><ReportStatusBadge status={r.status} /></div></div>
      </div>
      {r.status === "UNDER_REVIEW" && <Alert kind="info" className="mb-4">Another claim is already being reviewed for this item. You can still submit yours – an administrator will resolve competing claims.</Alert>}
      {error && <Alert kind="error" className="mb-4">{error}</Alert>}
      <form onSubmit={onSubmit} className="card-pad space-y-5" noValidate>
        <Field label="Link to your lost report" htmlFor="lostReportId" hint="Optional – helps the reviewer compare details.">
          <Select id="lostReportId" {...register("lostReportId")}>
            <option value="">No linked report</option>
            {myLost.data?.map((l) => <option key={l.id} value={l.id}>{l.ref} · {l.name} ({formatDate(l.eventDate)})</option>)}
          </Select>
        </Field>
        <Field label="Why do you believe this item is yours?" htmlFor="explanation" required error={errors.explanation?.message} hint="Describe details only the owner would know – e.g. hidden marks, contents, serial number, when and where you lost it.">
          <TextArea id="explanation" className="min-h-[140px]" invalid={!!errors.explanation} {...register("explanation")} />
        </Field>
        <Field label="Supporting information" htmlFor="supportingInfo" error={errors.supportingInfo?.message} hint="Optional – serial numbers, purchase details, contact preference for handover.">
          <TextArea id="supportingInfo" {...register("supportingInfo")} />
        </Field>
        <Field label="Private evidence" htmlFor="evidence"><FileUpload files={files} onChange={setFiles} config={EVIDENCE_UPLOAD} /></Field>
        <label className="flex items-start gap-3 rounded-xl border border-slate-200 bg-slate-50 p-4 text-sm">
          <input type="checkbox" className="mt-0.5 h-4 w-4 rounded" {...register("declaration")} />
          <span>I confirm that the information provided is accurate and that I am the owner of this item. I understand an administrator will verify my identity and ownership before handover.</span>
        </label>
        {errors.declaration && <p className="field-error -mt-3">{errors.declaration.message}</p>}
        <div className="flex flex-col-reverse gap-3 border-t border-slate-100 pt-5 sm:flex-row sm:justify-end">
          <Link to={`/items/${r.id}`} className="btn-secondary">Cancel</Link>
          <button className="btn-primary" disabled={isSubmitting}><Send className="h-4 w-4" />{isSubmitting ? "Submitting…" : "Submit claim"}</button>
        </div>
      </form>
    </div>
  );
}

/** Screen 18 – My Claims. */
export function MyClaimsPage() {
  const [params, setParams] = useSearchParams();
  const status = params.get("status") ?? "";
  const page = Number(params.get("page") ?? 1);
  const q = useQuery({ queryKey: ["claims", "mine", status, page], queryFn: () => api<Paged<Claim>>(`/claims${toQuery({ status, page, pageSize: 10 })}`), placeholderData: keepPreviousData });
  return (
    <div>
      <PageHeader title="My Claims" subtitle="Track the status of your ownership claims"
        actions={<Select aria-label="Filter by status" className="w-48" value={status} onChange={(e) => setParams(e.target.value ? { status: e.target.value } : {})}>
          <option value="">All statuses</option>{(["PENDING", "UNDER_REVIEW", "APPROVED", "REJECTED", "COMPLETED", "WITHDRAWN"] as ClaimStatus[]).map((s) => <option key={s} value={s}>{s.replace("_", " ").toLowerCase()}</option>)}
        </Select>} />
      {q.isLoading ? <PageLoader /> : q.isError ? <ErrorState message={errorMessage(q.error)} onRetry={() => q.refetch()} /> : q.data!.data.length === 0 ? (
        <EmptyState icon={<ClipboardCheck className="h-6 w-6" />} title="No claims" message="When you claim a found item, its review progress will appear here." action={<Link to="/browse?type=FOUND" className="btn-primary">Browse found items</Link>} />
      ) : (
        <>
          <div className="card overflow-x-auto">
            <table className="table">
              <thead><tr><th>Claim</th><th>Item</th><th>Status</th><th className="hidden md:table-cell">Submitted</th><th className="hidden lg:table-cell">Decision</th><th /></tr></thead>
              <tbody>{q.data!.data.map((c) => (
                <tr key={c.id}>
                  <td className="font-medium">{c.ref}</td>
                  <td><div className="flex items-center gap-3"><ItemImage id={c.foundReport.imageIds[0]} alt={c.foundReport.name} className="h-10 w-10 shrink-0 rounded-lg" /><span>{c.foundReport.name}</span></div></td>
                  <td><ClaimStatusBadge status={c.status} /></td>
                  <td className="hidden md:table-cell">{formatDate(c.createdAt)}</td>
                  <td className="hidden max-w-xs truncate text-ink-muted lg:table-cell">{c.decisionReason ?? "—"}</td>
                  <td className="text-right"><Link to={`/claims/${c.id}`} className="btn-ghost btn-sm text-primary">View</Link></td>
                </tr>
              ))}</tbody>
            </table>
          </div>
          <Pagination meta={q.data!.meta} onPage={(p) => setParams({ ...(status ? { status } : {}), page: String(p) })} />
        </>
      )}
    </div>
  );
}

const STEPS: { key: ClaimStatus; label: string }[] = [
  { key: "PENDING", label: "Submitted" }, { key: "UNDER_REVIEW", label: "Under review" }, { key: "APPROVED", label: "Approved" }, { key: "COMPLETED", label: "Handed over" },
];
export function ClaimTimeline({ c }: { c: Claim }) {
  if (c.status === "REJECTED" || c.status === "WITHDRAWN") {
    return <Alert kind={c.status === "REJECTED" ? "error" : "warning"} title={c.status === "REJECTED" ? "Claim rejected" : "Claim withdrawn"}>{c.status === "REJECTED" ? <>Reason: {c.decisionReason}</> : <>Withdrawn on {formatDateTime(c.withdrawnAt)}</>}</Alert>;
  }
  const idx = STEPS.findIndex((s) => s.key === c.status);
  const dates = [c.createdAt, c.reviewStartedAt, c.decidedAt, c.recovery?.handedOverAt];
  return (
    <ol className="grid grid-cols-4 gap-2" aria-label="Claim progress">
      {STEPS.map((s, i) => {
        const done = i <= idx;
        return (
          <li key={s.key} className="flex flex-col items-center text-center">
            <div className="flex w-full items-center">
              <div className={`h-0.5 flex-1 ${i === 0 ? "invisible" : done ? "bg-primary" : "bg-slate-200"}`} />
              <span className={`flex h-8 w-8 items-center justify-center rounded-full ${done ? "bg-primary text-white" : "bg-slate-100 text-ink-soft"}`}>{done ? <CheckCircle2 className="h-4 w-4" /> : <CircleDot className="h-4 w-4" />}</span>
              <div className={`h-0.5 flex-1 ${i === STEPS.length - 1 ? "invisible" : i < idx ? "bg-primary" : "bg-slate-200"}`} />
            </div>
            <p className={`mt-2 text-xs font-semibold ${done ? "text-ink" : "text-ink-soft"}`}>{s.label}</p>
            <p className="text-[11px] text-ink-muted">{done && dates[i] ? formatDate(dates[i]) : ""}</p>
          </li>
        );
      })}
    </ol>
  );
}

export function EvidenceList({ evidence }: { evidence: Claim["evidence"] }) {
  if (!evidence.length) return <p className="text-sm text-ink-muted">No evidence files attached.</p>;
  return (
    <ul className="grid gap-3 sm:grid-cols-2">
      {evidence.map((e) => (
        <li key={e.id} className="flex items-center gap-3 rounded-xl border border-slate-200 p-3">
          {e.mimeType.startsWith("image/") ? <a href={fileUrl(e.id)} target="_blank" rel="noreferrer"><img src={fileUrl(e.id)} alt={e.originalName} className="h-14 w-14 rounded-lg object-cover" /></a> : <span className="flex h-14 w-14 items-center justify-center rounded-lg bg-slate-100"><FileText className="h-6 w-6 text-ink-soft" /></span>}
          <div className="min-w-0 flex-1"><p className="truncate text-sm font-medium">{e.originalName}</p><p className="text-xs text-ink-muted">{formatBytes(e.sizeBytes)} · {formatDate(e.createdAt)}</p></div>
          <a href={`${fileUrl(e.id)}?download=1`} className="btn-icon" aria-label={`Download ${e.originalName}`}><Download className="h-4 w-4" /></a>
        </li>
      ))}
    </ul>
  );
}

export function ClaimMessages({ c, admin }: { c: Claim; admin?: boolean }) {
  const toast = useToast();
  const qc = useQueryClient();
  const [body, setBody] = useState("");
  const [visible, setVisible] = useState(true);
  const send = useMutation({
    mutationFn: () => api(`/claims/${c.id}/notes`, { method: "POST", body: { body, visibleToClaimant: admin ? visible : true } }),
    onSuccess: () => { setBody(""); toast.success("Message added."); void qc.invalidateQueries({ queryKey: ["claim", c.id] }); },
    onError: (e) => toast.error(errorMessage(e)),
  });
  return (
    <section className="card-pad">
      <h2 className="section-title mb-4 flex items-center gap-2"><MessageSquare className="h-4 w-4 text-primary" /> {admin ? "Notes & messages" : "Messages with reviewers"}</h2>
      {c.notes.length === 0 ? <p className="text-sm text-ink-muted">No messages yet.</p> : (
        <ul className="space-y-3">
          {c.notes.map((n) => (
            <li key={n.id} className={`rounded-xl p-3 text-sm ${n.author.isStaff ? "bg-primary-50" : "bg-slate-50"}`}>
              <p className="mb-1 flex flex-wrap items-center gap-2 text-xs text-ink-muted"><strong className="text-ink">{n.author.isStaff ? `${n.author.displayName} (Reviewer)` : n.author.displayName}</strong>{formatDateTime(n.createdAt)}{admin && !n.visibleToClaimant && <span className="badge bg-amber-100 text-amber-800">Internal</span>}</p>
              <p className="whitespace-pre-line">{n.body}</p>
            </li>
          ))}
        </ul>
      )}
      {c.permissions.canMessage && (
        <form className="mt-4 space-y-2" onSubmit={(e) => { e.preventDefault(); if (body.trim().length >= 2) send.mutate(); }}>
          <label className="sr-only" htmlFor="claim-message">Message</label>
          <TextArea id="claim-message" className="min-h-[72px]" placeholder={admin ? "Add a note or request more information…" : "Reply to the reviewer…"} value={body} onChange={(e) => setBody(e.target.value)} maxLength={2000} />
          <div className="flex flex-wrap items-center justify-between gap-2">
            {admin ? <label className="flex items-center gap-2 text-xs text-ink-muted"><input type="checkbox" className="h-4 w-4 rounded" checked={visible} onChange={(e) => setVisible(e.target.checked)} /> Visible to claimant (sends a notification)</label> : <span />}
            <button className="btn-primary btn-sm" disabled={send.isPending || body.trim().length < 2}><Send className="h-3.5 w-3.5" /> {send.isPending ? "Sending…" : "Send"}</button>
          </div>
        </form>
      )}
    </section>
  );
}

/** Screen 19 – Claim Details (claimant view). */
export function ClaimDetailsPage() {
  const { id } = useParams();
  const toast = useToast();
  const qc = useQueryClient();
  const [withdrawOpen, setWithdrawOpen] = useState(false);
  const [extra, setExtra] = useState<File[]>([]);
  const q = useQuery({ queryKey: ["claim", id], queryFn: () => api<{ data: Claim }>(`/claims/${id}`).then((r) => r.data) });
  const withdraw = useMutation({ mutationFn: () => api(`/claims/${id}/withdraw`, { method: "POST" }), onSuccess: () => { toast.success("Claim withdrawn."); setWithdrawOpen(false); void qc.invalidateQueries(); }, onError: (e) => toast.error(errorMessage(e)) });
  const upload = useMutation({
    mutationFn: () => { const f = new FormData(); extra.forEach((x) => f.append("evidence", x)); return api(`/claims/${id}/evidence`, { method: "POST", form: f }); },
    onSuccess: () => { toast.success("Evidence added."); setExtra([]); void qc.invalidateQueries({ queryKey: ["claim", id] }); },
    onError: (e) => toast.error(errorMessage(e)),
  });
  if (q.isLoading) return <PageLoader />;
  if (q.isError) return <ErrorState title="Claim unavailable" message={errorMessage(q.error)} onRetry={() => q.refetch()} />;
  const c = q.data!;
  return (
    <div>
      <PageHeader back={{ to: "/claims", label: "Back to my claims" }} title={<span className="flex items-center gap-3">Claim {c.ref} <ClaimStatusBadge status={c.status} /></span>} subtitle={`Submitted ${formatDateTime(c.createdAt)}`}
        actions={c.permissions.canWithdraw && <button className="btn-secondary text-red-600" onClick={() => setWithdrawOpen(true)}><Undo2 className="h-4 w-4" /> Withdraw claim</button>} />
      <div className="card-pad mb-6"><ClaimTimeline c={c} /></div>
      {c.status === "APPROVED" && <Alert kind="success" className="mb-6" title="Your claim was approved">Please collect the item from the lost &amp; found desk with your ID. The handover will be recorded by an administrator.{c.decisionReason ? ` Note: ${c.decisionReason}` : ""}</Alert>}
      {c.status === "COMPLETED" && c.recovery && <Alert kind="success" className="mb-6" title="Item returned">Handed over to {c.recovery.recipientName} on {formatDateTime(c.recovery.handedOverAt)}. <Link className="link" to={`/recoveries/${c.recovery.id}`}>View recovery record</Link></Alert>}
      <div className="grid gap-6 lg:grid-cols-3">
        <div className="space-y-6 lg:col-span-2">
          <section className="card-pad">
            <h2 className="section-title mb-3">Your explanation</h2>
            <p className="whitespace-pre-line text-sm">{c.explanation}</p>
            {c.supportingInfo && <><h3 className="mb-1 mt-5 text-sm font-semibold">Supporting information</h3><p className="whitespace-pre-line text-sm">{c.supportingInfo}</p></>}
          </section>
          <section className="card-pad">
            <h2 className="section-title mb-1 flex items-center gap-2"><Paperclip className="h-4 w-4 text-primary" /> Private evidence</h2>
            <p className="mb-4 flex items-center gap-1 text-xs text-ink-muted"><ShieldCheck className="h-3.5 w-3.5" /> Only you and administrators can see these files.</p>
            <EvidenceList evidence={c.evidence} />
            {c.permissions.canAddEvidence && (
              <div className="mt-5 border-t border-slate-100 pt-5">
                <FileUpload files={extra} onChange={setExtra} config={{ ...EVIDENCE_UPLOAD, maxFiles: Math.max(0, EVIDENCE_UPLOAD.maxFiles - c.evidence.length), label: "Add more evidence" }} />
                {extra.length > 0 && <button className="btn-primary mt-3" disabled={upload.isPending} onClick={() => upload.mutate()}>{upload.isPending ? "Uploading…" : `Upload ${extra.length} file(s)`}</button>}
              </div>
            )}
          </section>
          <ClaimMessages c={c} />
        </div>
        <aside className="space-y-6">
          <section className="card overflow-hidden">
            <ItemImage id={c.foundReport.imageIds[0]} alt={c.foundReport.name} className="h-40 w-full" />
            <div className="p-5 text-sm">
              <Link to={`/items/${c.foundReport.id}`} className="font-semibold hover:text-primary">{c.foundReport.name}</Link>
              <p className="text-xs text-ink-muted">{c.foundReport.ref}</p>
              <p className="mt-2 text-ink-muted">{c.foundReport.category} · {c.foundReport.location} · {formatDate(c.foundReport.eventDate)}</p>
              <div className="mt-2"><ReportStatusBadge status={c.foundReport.status} /></div>
            </div>
          </section>
          {c.lostReport && <section className="card-pad text-sm"><h3 className="mb-1 font-semibold">Linked lost report</h3><Link to={`/items/${c.lostReport.id}`} className="link">{c.lostReport.ref} · {c.lostReport.name}</Link></section>}
          {c.reviewer && <section className="card-pad text-sm"><h3 className="mb-1 font-semibold">Reviewer</h3><p>{c.reviewer.displayName}</p>{c.decidedAt && <p className="text-xs text-ink-muted">Decision on {formatDateTime(c.decidedAt)}</p>}</section>}
        </aside>
      </div>
      <ConfirmDialog open={withdrawOpen} onClose={() => setWithdrawOpen(false)} busy={withdraw.isPending} tone="danger" confirmLabel="Withdraw claim" title="Withdraw this claim?" message="Your claim will be closed and can't be reopened. You can submit a new claim later if the item is still available." onConfirm={() => withdraw.mutate()} />
    </div>
  );
}

