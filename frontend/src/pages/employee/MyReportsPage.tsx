import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { ClipboardList, Eye, Pencil } from "lucide-react";
import { Link, useSearchParams } from "react-router-dom";
import { ClaimStatusBadge, MatchScore, ReportStatusBadge, TypeBadge } from "../../components/ui/Badges";
import { EmptyState, ErrorState, PageLoader } from "../../components/ui/Feedback";
import { ItemImage } from "../../components/ui/ItemImage";
import { PageHeader, Pagination, Tabs } from "../../components/ui/Layout";
import { Select } from "../../components/ui/Form";
import { api, errorMessage, toQuery } from "../../services/api";
import type { Claim, Paged, Report } from "../../types";
import { formatDate } from "../../utils/format";

type Tab = "LOST" | "FOUND" | "CLAIMS";

/** Screen 14 – My Reports (lost / found / claims tabs as in the mockup). */
export function MyReportsPage() {
  const [params, setParams] = useSearchParams();
  const tab = (params.get("tab") as Tab) ?? "LOST";
  const page = Number(params.get("page") ?? 1);
  const status = params.get("status") ?? "";
  const reports = useQuery({
    queryKey: ["reports", "mine", tab, page, status],
    queryFn: () => api<Paged<Report>>(`/reports${toQuery({ mine: true, type: tab, page, pageSize: 10, status })}`),
    enabled: tab !== "CLAIMS",
    placeholderData: keepPreviousData,
  });
  const counts = useQuery({ queryKey: ["reports", "mine", "counts"], queryFn: () => api<Paged<Report, { counts: { lost: number; found: number } }>>(`/reports?mine=true&pageSize=1`).then((r) => r.meta.counts) });
  const claims = useQuery({ queryKey: ["claims", "mine", "count"], queryFn: () => api<Paged<Claim>>(`/claims?pageSize=1`).then((r) => r.meta.total) });

  return (
    <div>
      <PageHeader title="My Reports" subtitle="Track the items you've reported and their status" actions={<><Link to="/report/lost" className="btn-secondary">Report lost</Link><Link to="/report/found" className="btn-primary">Report found</Link></>} />
      <div className="card overflow-hidden">
        <div className="flex flex-col justify-between gap-3 px-4 pt-2 sm:flex-row sm:items-end">
          <Tabs label="Report type" value={tab} onChange={(v) => setParams({ tab: v })} tabs={[{ value: "LOST", label: "Lost Items", count: counts.data?.lost }, { value: "FOUND", label: "Found Items", count: counts.data?.found }, { value: "CLAIMS", label: "Claims", count: claims.data }]} />
          {tab !== "CLAIMS" && (
            <Select aria-label="Filter by status" className="mb-2 w-full sm:w-48" value={status} onChange={(e) => setParams({ tab, ...(e.target.value ? { status: e.target.value } : {}) })}>
              <option value="">All statuses</option><option value="OPEN">Open</option><option value="UNDER_REVIEW">Under review</option><option value="AWAITING_HANDOVER">Awaiting handover</option>
              <option value="RETURNED">Returned</option><option value="RESOLVED">Resolved</option><option value="CLOSED">Closed</option><option value="WITHDRAWN">Withdrawn</option><option value="ARCHIVED">Archived</option>
            </Select>
          )}
        </div>
        {tab === "CLAIMS" ? <ClaimsTable /> : reports.isLoading ? <PageLoader /> : reports.isError ? <div className="p-6"><ErrorState message={errorMessage(reports.error)} onRetry={() => reports.refetch()} /></div> : reports.data!.data.length === 0 ? (
          <div className="p-6"><EmptyState icon={<ClipboardList className="h-6 w-6" />} title={`No ${tab === "LOST" ? "lost" : "found"} reports`} message={status ? "No reports with this status." : "Reports you submit will appear here."} action={<Link to={tab === "LOST" ? "/report/lost" : "/report/found"} className="btn-primary">Report {tab === "LOST" ? "a lost" : "a found"} item</Link>} /></div>
        ) : (
          <>
            <div className="overflow-x-auto">
              <table className="table">
                <thead><tr><th>Item</th><th className="hidden sm:table-cell">Type</th><th>Status</th><th className="hidden md:table-cell">Date</th><th className="hidden md:table-cell">Matches</th><th className="text-right">Actions</th></tr></thead>
                <tbody>
                  {reports.data!.data.map((r) => (
                    <tr key={r.id}>
                      <td><div className="flex items-center gap-3"><ItemImage id={r.images[0]?.id} alt={r.name} className="h-10 w-10 shrink-0 rounded-lg" /><div><p className="font-medium">{r.name}</p><p className="text-xs text-ink-muted">{r.ref}</p></div></div></td>
                      <td className="hidden sm:table-cell"><TypeBadge type={r.type} /></td>
                      <td><ReportStatusBadge status={r.status} /></td>
                      <td className="hidden md:table-cell">{formatDate(r.eventDate)}</td>
                      <td className="hidden md:table-cell">{r.matchCount ? <Link to={`/matches?reportId=${r.id}`}><MatchScore score={r.matchScore ?? 0} /> <span className="text-xs text-ink-muted">({r.matchCount})</span></Link> : <span className="text-ink-soft">—</span>}</td>
                      <td className="text-right">
                        <div className="flex justify-end gap-1">
                          <Link to={`/items/${r.id}`} className="btn-ghost btn-sm text-primary"><Eye className="h-3.5 w-3.5" /> View</Link>
                          {r.status === "OPEN" && <Link to={`/items/${r.id}/edit`} className="btn-ghost btn-sm"><Pencil className="h-3.5 w-3.5" /> Edit</Link>}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="px-4 pb-4"><Pagination meta={reports.data!.meta} onPage={(p) => setParams({ tab, page: String(p), ...(status ? { status } : {}) })} /></div>
          </>
        )}
      </div>
    </div>
  );
}

function ClaimsTable() {
  const q = useQuery({ queryKey: ["claims", "mine", "tab"], queryFn: () => api<Paged<Claim>>(`/claims?pageSize=20`) });
  if (q.isLoading) return <PageLoader />;
  if (q.isError) return <div className="p-6"><ErrorState message={errorMessage(q.error)} onRetry={() => q.refetch()} /></div>;
  if (!q.data!.data.length) return <div className="p-6"><EmptyState title="No claims yet" message="When you claim a found item, you can track it here." action={<Link to="/browse?type=FOUND" className="btn-primary">Browse found items</Link>} /></div>;
  return (
    <div className="overflow-x-auto">
      <table className="table">
        <thead><tr><th>Item</th><th>Status</th><th className="hidden md:table-cell">Submitted</th><th className="text-right">Actions</th></tr></thead>
        <tbody>{q.data!.data.map((c) => (
          <tr key={c.id}><td><p className="font-medium">{c.foundReport.name}</p><p className="text-xs text-ink-muted">{c.ref}</p></td><td><ClaimStatusBadge status={c.status} /></td><td className="hidden md:table-cell">{formatDate(c.createdAt)}</td><td className="text-right"><Link to={`/claims/${c.id}`} className="btn-ghost btn-sm text-primary">View</Link></td></tr>
        ))}</tbody>
      </table>
      <div className="p-4 text-right"><Link to="/claims" className="link text-sm">Open My Claims →</Link></div>
    </div>
  );
}
