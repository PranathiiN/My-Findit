import { useQuery } from "@tanstack/react-query";
import { AlertTriangle, ClipboardList, Cpu, FileSearch, Flag, GitCompareArrows, Handshake, ListChecks, PackageCheck, PackagePlus, Settings, Tags, Users } from "lucide-react";
import { Link } from "react-router-dom";
import { StatusDonut, TrendChart } from "../../components/Charts";
import { ClaimStatusBadge } from "../../components/ui/Badges";
import { EmptyState, ErrorState, PageLoader } from "../../components/ui/Feedback";
import { PageHeader, StatCard } from "../../components/ui/Layout";
import { api, errorMessage } from "../../services/api";
import type { ClaimStatus } from "../../types";
import { humanize, timeAgo } from "../../utils/format";

type AdminDash = {
  cards: { lostTotal: number; foundTotal: number; pendingClaims: number; potentialMatches: number; returned: number; openReports: number; awaitingHandover: number; flagged: number };
  statusBreakdown: { key: string; label: string; value: number }[];
  trend: { day: string; lost: number; found: number; returned: number }[];
  kpis: { avgHoursToRecovery: number | null; avgHoursToClaimDecision: number | null };
  users: { total: number; active: number; admins: number };
  recentActivity: { id: string; action: string; targetType: string; targetId: string | null; createdAt: string; actor: { displayName: string } | null; outcome: string }[];
  pendingQueue: { id: string; ref: string; status: ClaimStatus; createdAt: string; claimant: { displayName: string }; foundReport: { id: string; ref: string; name: string } }[];
  ai: { enabled: boolean; reachable: boolean; mode: string };
};

const hours = (h: number | null) => (h === null ? "—" : h < 48 ? `${h.toFixed(1)} h` : `${(h / 24).toFixed(1)} days`);

/** Screen 23 – Admin Dashboard (FR-ADMIN-01, FR-ADMIN-09). */
export function AdminDashboardPage() {
  const q = useQuery({ queryKey: ["admin", "dashboard"], queryFn: () => api<{ data: AdminDash }>("/admin/dashboard").then((r) => r.data), refetchInterval: 60_000 });
  if (q.isLoading) return <PageLoader />;
  if (q.isError) return <ErrorState message={errorMessage(q.error)} onRetry={() => q.refetch()} />;
  const d = q.data!;
  return (
    <div className="space-y-6">
      <PageHeader title="Admin Dashboard" subtitle="Manage and monitor the Lost & Found system"
        actions={<><Link to="/admin/claims?status=PENDING" className="btn-primary"><ListChecks className="h-4 w-4" /> Review claims</Link><Link to="/admin/recovery" className="btn-secondary"><Handshake className="h-4 w-4" /> Record handover</Link></>} />

      <section className="grid grid-cols-2 gap-4 md:grid-cols-3 xl:grid-cols-6" aria-label="Key figures">
        <StatCard icon={<FileSearch className="h-5 w-5" />} label="Total lost reports" value={d.cards.lostTotal} to="/admin/reports/lost" />
        <StatCard icon={<PackagePlus className="h-5 w-5" />} tone="green" label="Total found reports" value={d.cards.foundTotal} to="/admin/reports/found" />
        <StatCard icon={<ListChecks className="h-5 w-5" />} tone="amber" label="Pending claims" value={d.cards.pendingClaims} to="/admin/claims" />
        <StatCard icon={<GitCompareArrows className="h-5 w-5" />} tone="purple" label="Potential matches" value={d.cards.potentialMatches} to="/admin/matches?activeOnly=true" />
        <StatCard icon={<PackageCheck className="h-5 w-5" />} tone="green" label="Returned items" value={d.cards.returned} to="/admin/recovery?tab=records" />
        <StatCard icon={<ClipboardList className="h-5 w-5" />} tone="slate" label="Open reports" value={d.cards.openReports} to="/admin/reports/all?status=OPEN" />
      </section>

      {(d.cards.awaitingHandover > 0 || d.cards.flagged > 0) && (
        <div className="flex flex-wrap gap-3">
          {d.cards.awaitingHandover > 0 && <Link to="/admin/recovery" className="flex items-center gap-2 rounded-xl border border-violet-200 bg-violet-50 px-4 py-2 text-sm font-medium text-violet-800 hover:bg-violet-100"><Handshake className="h-4 w-4" /> {d.cards.awaitingHandover} approved claim(s) awaiting handover</Link>}
          {d.cards.flagged > 0 && <Link to="/admin/reports/all?flagged=true" className="flex items-center gap-2 rounded-xl border border-red-200 bg-red-50 px-4 py-2 text-sm font-medium text-red-800 hover:bg-red-100"><Flag className="h-4 w-4" /> {d.cards.flagged} flagged report(s)</Link>}
        </div>
      )}

      <div className="grid gap-6 lg:grid-cols-5">
        <section className="card-pad lg:col-span-2"><h2 className="section-title mb-4">Item status</h2><StatusDonut data={d.statusBreakdown} /></section>
        <section className="card-pad lg:col-span-3">
          <h2 className="section-title">Activity – last 14 days</h2>
          <p className="mb-3 text-xs text-ink-muted">Reports created and items returned per day</p>
          <TrendChart data={d.trend} series={[{ key: "lost", label: "Lost" }, { key: "found", label: "Found" }, { key: "returned", label: "Returned" }]} />
        </section>
      </div>

      <div className="grid gap-6 lg:grid-cols-3">
        <section className="card-pad lg:col-span-1">
          <div className="mb-4 flex items-center justify-between"><h2 className="section-title">Pending review queue</h2><Link to="/admin/claims" className="link text-sm">View all</Link></div>
          {d.pendingQueue.length === 0 ? <EmptyState title="No claims waiting" message="New claims will appear here." /> : (
            <ul className="divide-y divide-slate-100">
              {d.pendingQueue.map((c) => (
                <li key={c.id}><Link to={`/admin/claims/${c.id}`} className="flex items-center justify-between gap-2 py-3 hover:bg-slate-50">
                  <div className="min-w-0"><p className="truncate text-sm font-semibold">{c.foundReport.name}</p><p className="text-xs text-ink-muted">{c.ref} · {c.claimant.displayName} · {timeAgo(c.createdAt)}</p></div>
                  <ClaimStatusBadge status={c.status} />
                </Link></li>
              ))}
            </ul>
          )}
        </section>
        <section className="card-pad">
          <div className="mb-4 flex items-center justify-between"><h2 className="section-title">Recent activity</h2><Link to="/admin/audit-logs" className="link text-sm">Audit log</Link></div>
          <ul className="space-y-3">
            {d.recentActivity.map((a) => (
              <li key={a.id} className="flex items-start gap-3 text-sm">
                <span className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${a.outcome === "SUCCESS" ? "bg-primary" : "bg-red-500"}`} />
                <div className="min-w-0 flex-1"><p className="font-medium">{humanize(a.action)}</p><p className="text-xs text-ink-muted">{a.actor?.displayName ?? "System"} · {timeAgo(a.createdAt)}</p></div>
              </li>
            ))}
          </ul>
        </section>
        <section className="card-pad space-y-5">
          <div>
            <h2 className="section-title mb-3">Performance</h2>
            <dl className="space-y-2 text-sm">
              <div className="flex justify-between"><dt className="text-ink-muted">Avg. time to recovery</dt><dd className="font-semibold">{hours(d.kpis.avgHoursToRecovery)}</dd></div>
              <div className="flex justify-between"><dt className="text-ink-muted">Avg. claim decision time</dt><dd className="font-semibold">{hours(d.kpis.avgHoursToClaimDecision)}</dd></div>
              <div className="flex justify-between"><dt className="text-ink-muted">Active users / total</dt><dd className="font-semibold">{d.users.active} / {d.users.total}</dd></div>
              <div className="flex justify-between"><dt className="flex items-center gap-1 text-ink-muted"><Cpu className="h-3.5 w-3.5" /> AI image matching</dt><dd className="font-semibold">{d.ai.enabled ? (d.ai.reachable ? "Active" : "Fallback (hash only)") : "Disabled"}</dd></div>
            </dl>
            <p className="mt-2 flex items-start gap-1 text-[11px] text-ink-muted"><AlertTriangle className="mt-0.5 h-3 w-3 shrink-0" /> KPI definitions are provisional pending management confirmation (PRD §15).</p>
          </div>
          <div>
            <h2 className="section-title mb-3">Quick management</h2>
            <div className="grid grid-cols-2 gap-2">
              <Link to="/admin/users" className="btn-secondary btn-sm justify-start"><Users className="h-3.5 w-3.5" /> Users</Link>
              <Link to="/admin/categories" className="btn-secondary btn-sm justify-start"><Tags className="h-3.5 w-3.5" /> Categories</Link>
              <Link to="/admin/matches" className="btn-secondary btn-sm justify-start"><GitCompareArrows className="h-3.5 w-3.5" /> Matches</Link>
              <Link to="/admin/settings" className="btn-secondary btn-sm justify-start"><Settings className="h-3.5 w-3.5" /> Settings</Link>
            </div>
          </div>
        </section>
      </div>
    </div>
  );
}
