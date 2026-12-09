import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowRight, CalendarDays, Check, EyeOff, GitCompareArrows, HandHeart, MapPin, RotateCcw, Sparkles, Tag, X } from "lucide-react";
import { useState } from "react";
import { Link, useParams, useSearchParams } from "react-router-dom";
import { Badge, MatchScore, MatchStatusBadge, ReportStatusBadge, TypeBadge } from "../../components/ui/Badges";
import { Alert, EmptyState, ErrorState, PageLoader } from "../../components/ui/Feedback";
import { ItemImage } from "../../components/ui/ItemImage";
import { PageHeader, Pagination } from "../../components/ui/Layout";
import { ConfirmDialog } from "../../components/ui/Modal";
import { useToast } from "../../components/ui/Toast";
import { useAuth } from "../../features/auth/AuthContext";
import { api, errorMessage, toQuery } from "../../services/api";
import { describeImageSignal } from "../../utils/imageSignal";
import type { Match, MatchReportSummary, Paged } from "../../types";
import { formatDate, formatDateTime, isAdminRole } from "../../utils/format";

/** Screen 12 – Potential Matches for the signed-in employee's reports. */
export function MatchesPage() {
  const [params, setParams] = useSearchParams();
  const reportId = params.get("reportId") ?? "";
  const includeDismissed = params.get("dismissed") === "1";
  const page = Number(params.get("page") ?? 1);
  const q = useQuery({
    queryKey: ["matches", "mine", reportId, includeDismissed, page],
    queryFn: () => api<Paged<Match>>(`/matches${toQuery({ reportId, includeDismissed, page, pageSize: 10 })}`),
    placeholderData: keepPreviousData,
  });
  return (
    <div>
      <PageHeader title="Potential Matches" subtitle="Reports that look similar to yours. A match is a lead, not proof of ownership." back={reportId ? { to: `/items/${reportId}`, label: "Back to report" } : undefined}
        actions={<label className="flex items-center gap-2 text-sm text-ink-muted"><input type="checkbox" className="h-4 w-4 rounded" checked={includeDismissed} onChange={(e) => setParams({ ...(reportId ? { reportId } : {}), ...(e.target.checked ? { dismissed: "1" } : {}) })} /> Show dismissed &amp; closed</label>} />
      {q.isLoading ? <PageLoader /> : q.isError ? <ErrorState message={errorMessage(q.error)} onRetry={() => q.refetch()} /> : q.data!.data.length === 0 ? (
        <EmptyState icon={<GitCompareArrows className="h-6 w-6" />} title="No potential matches yet" message="We compare new reports automatically. You'll get a notification when something similar is reported." action={<Link to="/browse" className="btn-secondary">Browse items</Link>} />
      ) : (
        <>
          <ul className="space-y-4">{q.data!.data.map((m) => <MatchRow key={m.id} m={m} />)}</ul>
          <Pagination meta={q.data!.meta} onPage={(p) => setParams({ ...Object.fromEntries(params), page: String(p) })} />
        </>
      )}
    </div>
  );
}

function MatchRow({ m, admin }: { m: Match; admin?: boolean }) {
  const mine = m.viewerSide === "LOST_OWNER" ? m.lostReport : m.foundReport;
  const other = m.viewerSide === "LOST_OWNER" ? m.foundReport : m.lostReport;
  return (
    <li className="card flex flex-col gap-4 p-4 sm:flex-row sm:items-center">
      <div className="flex flex-1 items-center gap-4">
        <ItemImage id={other.imageId} alt={other.name} className="h-20 w-20 shrink-0 rounded-xl" />
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2"><TypeBadge type={other.type} /><h3 className="font-semibold">{other.name}</h3><MatchStatusBadge status={m.status} /></div>
          <p className="mt-0.5 text-xs text-ink-muted">{other.ref} · {other.location.name} · {formatDate(other.eventDate)}</p>
          {!admin && <p className="mt-1 text-xs text-ink-muted">Similar to your {mine.type === "LOST" ? "lost" : "found"} report <strong className="text-ink">{mine.name}</strong></p>}
          <p className="mt-2 line-clamp-1 text-xs text-emerald-700">{m.reasons.slice(0, 3).join(" · ")}</p>
        </div>
      </div>
      <div className="flex items-center gap-3 sm:flex-col sm:items-end">
        <MatchScore score={m.score} />
        <Link to={admin ? `/admin/matches/${m.id}` : `/matches/${m.id}`} className="btn-secondary btn-sm">View Details <ArrowRight className="h-3.5 w-3.5" /></Link>
      </div>
    </li>
  );
}
export { MatchRow };

function ReportColumn({ r, heading }: { r: MatchReportSummary; heading: string }) {
  return (
    <div className="card overflow-hidden">
      <div className="flex items-center justify-between border-b border-slate-100 px-5 py-3"><h3 className="text-sm font-semibold text-ink-muted">{heading}</h3><TypeBadge type={r.type} /></div>
      <ItemImage id={r.imageId} alt={r.name} className="h-48 w-full" />
      <div className="space-y-3 p-5">
        <div><Link to={`/items/${r.id}`} className="text-lg font-semibold hover:text-primary">{r.name}</Link><p className="text-xs text-ink-muted">{r.ref} · reported by {r.creator.displayName}</p></div>
        <p className="text-sm text-ink">{r.description}</p>
        <div className="space-y-1.5 text-sm">
          <p className="flex items-center gap-2"><Tag className="h-4 w-4 text-primary" />{r.category.name}</p>
          <p className="flex items-center gap-2"><MapPin className="h-4 w-4 text-primary" />{r.location.name}</p>
          <p className="flex items-center gap-2"><CalendarDays className="h-4 w-4 text-primary" />{formatDate(r.eventDate)}{r.approximateTime ? ` · ${r.approximateTime}` : ""}</p>
        </div>
        <dl className="grid grid-cols-3 gap-2 border-t border-slate-100 pt-3 text-sm">
          <dt className="text-ink-muted">Brand</dt><dd className="col-span-2">{r.brand ?? "—"}</dd>
          <dt className="text-ink-muted">Color</dt><dd className="col-span-2">{r.color ?? "—"}</dd>
          <dt className="text-ink-muted">Marks</dt><dd className="col-span-2">{r.identifyingMarksHidden ? <span className="flex items-center gap-1 text-ink-muted"><EyeOff className="h-3.5 w-3.5" /> Hidden</span> : r.identifyingMarks ?? "—"}</dd>
        </dl>
        <div className="flex items-center justify-between pt-1"><ReportStatusBadge status={r.status} /><Link to={`/items/${r.id}`} className="link text-sm">Open report</Link></div>
      </div>
    </div>
  );
}

/** Screens 13 & 28 – Match Details / Match Review Details (admin actions when signed in as admin). */
export function MatchDetailsPage({ adminView }: { adminView?: boolean }) {
  const { id } = useParams();
  const { user } = useAuth();
  const toast = useToast();
  const qc = useQueryClient();
  const [dialog, setDialog] = useState<null | "DISMISS" | "RESTORE" | "CONFIRM">(null);
  const q = useQuery({ queryKey: ["match", id], queryFn: () => api<{ data: Match }>(`/matches/${id}`).then((r) => r.data) });
  const review = useMutation({
    mutationFn: ({ action, note }: { action: string; note?: string }) => api(`/matches/${id}/review`, { method: "POST", body: { action, note: note || undefined } }),
    onSuccess: (_d, v) => { toast.success(v.action === "DISMISS" ? "Match dismissed." : v.action === "RESTORE" ? "Match restored." : "Match confirmed for review."); setDialog(null); void qc.invalidateQueries(); },
    onError: (e) => toast.error(errorMessage(e)),
  });
  if (q.isLoading) return <PageLoader />;
  if (q.isError) return <ErrorState title="Match unavailable" message={errorMessage(q.error)} onRetry={() => q.refetch()} />;
  const m = q.data!;
  const admin = isAdminRole(user?.role);
  const canReview = admin || m.viewerSide === "LOST_OWNER";
  const canClaim = m.viewerSide === "LOST_OWNER" && ["OPEN", "UNDER_REVIEW"].includes(m.foundReport.status) && m.status !== "DISMISSED";

  return (
    <div>
      <PageHeader back={{ to: adminView ? "/admin/matches" : "/matches", label: "Back to matches" }} title="Match details"
        subtitle={`Calculated ${formatDateTime(m.calculatedAt)} · scoring ${m.scoringVersion}`}
        actions={<>
          {canReview && m.status !== "DISMISSED" && <button className="btn-secondary text-red-600" onClick={() => setDialog("DISMISS")}><X className="h-4 w-4" /> {admin ? "Dismiss" : "Not mine"}</button>}
          {canReview && m.status === "DISMISSED" && <button className="btn-secondary" onClick={() => setDialog("RESTORE")}><RotateCcw className="h-4 w-4" /> Restore</button>}
          {admin && m.status !== "CONFIRMED" && m.status !== "DISMISSED" && <button className="btn-secondary" onClick={() => setDialog("CONFIRM")}><Check className="h-4 w-4" /> Confirm for review</button>}
          {canClaim && <Link to={`/items/${m.foundReport.id}/claim?lostReportId=${m.lostReport.id}`} className="btn-primary"><HandHeart className="h-4 w-4" /> Claim This Item</Link>}
        </>} />
      <Alert kind="info" className="mb-5"><span>The score shows how similar two reports are. It is <strong>not</strong> a probability of ownership – a claim must be verified by an administrator before any handover.</span></Alert>
      {m.reviewedBy && admin && <Alert kind="warning" className="mb-5">Reviewed by {m.reviewedBy.displayName} on {formatDateTime(m.reviewedAt)}{m.reviewNote ? ` – "${m.reviewNote}"` : ""}</Alert>}

      <div className="grid gap-6 lg:grid-cols-[1fr_auto_1fr]">
        <ReportColumn r={m.lostReport} heading={m.viewerSide === "LOST_OWNER" ? "Your lost item" : "Lost report"} />
        <div className="flex flex-row items-center justify-center gap-4 lg:flex-col"><MatchScore score={m.score} size="lg" /><MatchStatusBadge status={m.status} /></div>
        <ReportColumn r={m.foundReport} heading={m.viewerSide === "FOUND_REPORTER" ? "Item you found" : "Found report"} />
      </div>

      <div className="mt-6 grid gap-6 lg:grid-cols-2">
        <section className="card-pad">
          <h2 className="section-title mb-3">Why these match</h2>
          {m.reasons.length ? <ul className="space-y-2">{m.reasons.map((r) => <li key={r} className="flex items-start gap-2 text-sm"><Check className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />{r}</li>)}</ul> : <p className="text-sm text-ink-muted">No strong similarities.</p>}
          <h2 className="section-title mb-3 mt-6">Differences</h2>
          {m.differences.length ? <ul className="space-y-2">{m.differences.map((r) => <li key={r} className="flex items-start gap-2 text-sm"><X className="mt-0.5 h-4 w-4 shrink-0 text-red-500" />{r}</li>)}</ul> : <p className="text-sm text-ink-muted">No notable differences detected.</p>}
        </section>
        <section className="card-pad">
          <h2 className="section-title mb-3">Signal breakdown</h2>
          <ul className="space-y-3">
            {m.signals.map((s) => {
              const img = s.signal === "image" && s.score !== null ? describeImageSignal(s.score, s.detail) : null;
              const pctText = s.score === null ? "not provided" : `${Math.round(s.score * 100)}%`;
              return (
                <li key={s.signal}>
                  <div className="flex items-center justify-between gap-2 text-sm">
                    <span className="font-medium">{s.label} <span className="text-xs font-normal text-ink-muted">(weight {s.weight})</span></span>
                    <span className="flex items-center gap-1.5">
                      {img?.isAi && <Badge tone="purple"><Sparkles className="h-3 w-3" aria-hidden /> AI</Badge>}
                      {img && <Badge tone={img.tone}>{img.level}</Badge>}
                      <span className="text-ink-muted">{pctText}</span>
                    </span>
                  </div>
                  <div className="mt-1 h-2 overflow-hidden rounded-full bg-slate-100" role="img" aria-label={`${s.label} ${s.score === null ? "unknown" : pctText}${img ? `, ${img.level.toLowerCase()} similarity` : ""}`}>
                    <div className={`h-full rounded-full ${s.score === null ? "bg-slate-300" : "bg-primary"}`} style={{ width: `${s.score === null ? 100 : Math.max(2, s.score * 100)}%`, opacity: s.score === null ? 0.4 : 1 }} />
                  </div>
                  {img ? (
                    <p className="mt-0.5 text-xs text-ink-muted">{img.sentence}{img.caveat && <> {img.caveat}</>}</p>
                  ) : (
                    <p className="mt-0.5 text-xs text-ink-muted">{s.detail}</p>
                  )}
                </li>
              );
            })}
          </ul>
        </section>
      </div>

      <ConfirmDialog open={dialog === "DISMISS"} onClose={() => setDialog(null)} busy={review.isPending} tone="danger" confirmLabel="Dismiss match"
        title="Dismiss this match?" message="The suggestion will be hidden. It will re-appear automatically if either report's details change."
        reason={{ label: "Note (optional)", placeholder: "e.g. Different model" }} onConfirm={(note) => review.mutate({ action: "DISMISS", note })} />
      <ConfirmDialog open={dialog === "RESTORE"} onClose={() => setDialog(null)} busy={review.isPending} confirmLabel="Restore" title="Restore this match?" message="The suggestion will be shown again." onConfirm={() => review.mutate({ action: "RESTORE" })} />
      <ConfirmDialog open={dialog === "CONFIRM"} onClose={() => setDialog(null)} busy={review.isPending} confirmLabel="Confirm for review" title="Confirm this match for review?"
        message="Marks the pair as a likely match for follow-up. This does NOT verify ownership, change any report status, or approve a claim." reason={{ label: "Note (optional)" }} onConfirm={(note) => review.mutate({ action: "CONFIRM", note })} />
    </div>
  );
}
