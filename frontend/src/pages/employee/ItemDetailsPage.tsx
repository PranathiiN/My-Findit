import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CalendarDays, Clock, EyeOff, GitCompareArrows, HandHeart, MapPin, Pencil, ShieldCheck, Tag, UserRound, XCircle } from "lucide-react";
import { useState } from "react";
import { Link, useLocation, useParams } from "react-router-dom";
import { ClaimStatusBadge, ReportStatusBadge, TypeBadge } from "../../components/ui/Badges";
import { Alert, ErrorState, PageLoader } from "../../components/ui/Feedback";
import { ItemImage } from "../../components/ui/ItemImage";
import { DetailRow, PageHeader } from "../../components/ui/Layout";
import { ConfirmDialog } from "../../components/ui/Modal";
import { useToast } from "../../components/ui/Toast";
import { api, errorMessage } from "../../services/api";
import type { Report } from "../../types";
import { formatDate, formatDateTime } from "../../utils/format";

/** Screen 11 – Item Details (FR-SEARCH-08) with role/relationship-dependent actions. */
export function ItemDetailsPage() {
  const { id } = useParams();
  const location = useLocation();
  const toast = useToast();
  const qc = useQueryClient();
  const [active, setActive] = useState(0);
  const [confirmWithdraw, setConfirmWithdraw] = useState(false);
  const q = useQuery({ queryKey: ["report", id], queryFn: () => api<{ data: Report }>(`/reports/${id}`).then((r) => r.data) });
  const withdraw = useMutation({
    mutationFn: (reason: string) => api<{ data: Report }>(`/reports/${id}/withdraw`, { method: "POST", body: { reason: reason || undefined } }),
    onSuccess: () => { toast.success("Report withdrawn."); setConfirmWithdraw(false); void qc.invalidateQueries(); },
    onError: (e) => toast.error(errorMessage(e)),
  });
  if (q.isLoading) return <PageLoader />;
  if (q.isError) return <ErrorState title="Report unavailable" message={errorMessage(q.error)} onRetry={() => q.refetch()} />;
  const r = q.data!;
  const p = r.permissions!;
  const justCreated = (location.state as { justCreated?: boolean } | null)?.justCreated;

  return (
    <div>
      <PageHeader back={{ to: "/browse", label: "Back to browse" }}
        title={<span className="flex flex-wrap items-center gap-3">{r.name} <TypeBadge type={r.type} /> <ReportStatusBadge status={r.status} /></span>}
        subtitle={`${r.ref} · Reported ${formatDateTime(r.createdAt)}${r.creator ? ` by ${r.isOwner ? "you" : r.creator.displayName}` : ""}`}
        actions={<>
          {p.canEdit && <Link to={`/items/${r.id}/edit`} className="btn-secondary"><Pencil className="h-4 w-4" /> Edit</Link>}
          {p.canWithdraw && <button className="btn-secondary text-red-600" onClick={() => setConfirmWithdraw(true)}><XCircle className="h-4 w-4" /> Withdraw</button>}
          {p.canViewMatches && <Link to={`/matches?reportId=${r.id}`} className="btn-secondary"><GitCompareArrows className="h-4 w-4" /> Matches{r.matchCount ? ` (${r.matchCount})` : ""}</Link>}
          {p.canManage && <Link to={`/admin/reports/manage/${r.id}`} className="btn-secondary"><ShieldCheck className="h-4 w-4" /> Manage</Link>}
          {p.canClaim && <Link to={`/items/${r.id}/claim`} className="btn-primary"><HandHeart className="h-4 w-4" /> Claim This Item</Link>}
        </>} />

      {justCreated && <Alert kind="success" className="mb-5" title="Report submitted">We're checking for potential matches in the background – you'll be notified if one is found.{r.type === "LOST" && <> You can also <Link className="link" to={`/matches?reportId=${r.id}`}>view matches</Link> in a moment.</>}</Alert>}
      {r.myClaim && <Alert kind="info" className="mb-5">You have a claim on this item: <ClaimStatusBadge status={r.myClaim.status} /> <Link className="link ml-1" to={`/claims/${r.myClaim.id}`}>View claim</Link></Alert>}
      {r.status === "AWAITING_HANDOVER" && !r.myClaim && <Alert kind="info" className="mb-5">A claim for this item has been approved and it is awaiting handover.</Alert>}

      <div className="grid gap-6 lg:grid-cols-5">
        <section className="lg:col-span-2">
          <div className="card overflow-hidden">
            <ItemImage id={r.images[active]?.id} alt={r.name} className="h-80 w-full" />
          </div>
          {r.images.length > 1 && (
            <div className="mt-3 flex gap-2">
              {r.images.map((img, i) => (
                <button key={img.id} onClick={() => setActive(i)} className={`overflow-hidden rounded-lg border-2 ${i === active ? "border-primary" : "border-transparent"}`} aria-label={`Show photo ${i + 1}`}>
                  <ItemImage id={img.id} alt={`${r.name} photo ${i + 1}`} className="h-16 w-16" />
                </button>
              ))}
            </div>
          )}
        </section>
        <section className="space-y-6 lg:col-span-3">
          <div className="card-pad">
            <h2 className="section-title mb-2">Description</h2>
            <p className="whitespace-pre-line text-sm leading-relaxed text-ink">{r.description}</p>
            <div className="mt-5 grid gap-3 text-sm sm:grid-cols-2">
              <p className="flex items-center gap-2"><Tag className="h-4 w-4 text-primary" />{r.category.name}</p>
              <p className="flex items-center gap-2"><MapPin className="h-4 w-4 text-primary" />{r.location.name}{r.location.building ? ` · ${r.location.building}` : ""}</p>
              <p className="flex items-center gap-2"><CalendarDays className="h-4 w-4 text-primary" />{r.type === "LOST" ? "Last seen" : "Found"} {formatDate(r.eventDate)}</p>
              <p className="flex items-center gap-2"><Clock className="h-4 w-4 text-primary" />{r.approximateTime ? `Around ${r.approximateTime}` : "Time not specified"}</p>
            </div>
          </div>
          <div className="card-pad">
            <h2 className="section-title mb-1">Details</h2>
            <dl className="divide-y divide-slate-100">
              <DetailRow label="Brand">{r.brand}</DetailRow>
              <DetailRow label="Color">{r.color}</DetailRow>
              <DetailRow label="Identifying marks">
                {r.identifyingMarksHidden ? <span className="flex items-center gap-1.5 text-ink-muted"><EyeOff className="h-4 w-4" /> Hidden to protect ownership verification. Describe them in your claim.</span> : r.identifyingMarks}
              </DetailRow>
              {r.type === "FOUND" && <DetailRow label="Additional information">{r.additionalInfo}</DetailRow>}
              <DetailRow label="Reported by">{r.creator ? <span className="flex items-center gap-1.5"><UserRound className="h-4 w-4 text-ink-soft" />{r.isOwner ? "You" : r.creator.displayName}</span> : "Hidden"}</DetailRow>
              <DetailRow label="Last updated">{formatDateTime(r.updatedAt)}</DetailRow>
              {r.recovery && <DetailRow label="Returned"><Link to={`/recoveries/${r.recovery.id}`} className="link">Handed over {formatDateTime(r.recovery.handedOverAt)}</Link></DetailRow>}
            </dl>
          </div>
          {r.type === "FOUND" && !r.isOwner && !p.canClaim && !r.myClaim && !["OPEN", "UNDER_REVIEW", "AWAITING_HANDOVER"].includes(r.status) && (
            <Alert kind="info">This item is no longer open for claims.</Alert>
          )}
        </section>
      </div>
      <ConfirmDialog open={confirmWithdraw} onClose={() => setConfirmWithdraw(false)} busy={withdraw.isPending} tone="danger" confirmLabel="Withdraw report"
        title="Withdraw this report?" message="The report will be closed and removed from matching. It is kept for audit purposes and cannot be reopened by you."
        reason={{ label: "Reason (optional)", placeholder: "e.g. I found it myself" }} onConfirm={(reason) => withdraw.mutate(reason)} />
    </div>
  );
}
