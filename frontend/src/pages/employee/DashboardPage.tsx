import { useQuery } from "@tanstack/react-query";
import { BellRing, ClipboardCheck, FileSearch, GitCompareArrows, PackageCheck, PackagePlus, PackageSearch, Search } from "lucide-react";
import { Link } from "react-router-dom";
import { TrendChart } from "../../components/Charts";
import { MatchScore } from "../../components/ui/Badges";
import { EmptyState, ErrorState, PageLoader } from "../../components/ui/Feedback";
import { ItemImage } from "../../components/ui/ItemImage";
import { StatCard } from "../../components/ui/Layout";
import { useAuth } from "../../features/auth/AuthContext";
import { api, errorMessage } from "../../services/api";
import type { Notification } from "../../types";
import { notificationLink, timeAgo } from "../../utils/format";

type Dashboard = {
  cards: { lostActive: number; foundTotal: number; potentialMatches: number; pendingClaims: number; returned: number };
  trend: { day: string; lost: number; found: number }[];
  recentActivity: Notification[];
  recentMatches: { id: string; score: number; reasons: string[]; mySide: "LOST" | "FOUND"; lostReport: { id: string; ref: string; name: string }; foundReport: { id: string; ref: string; name: string; imageId: string | null } }[];
};

/** Screen 7 – Employee dashboard (FR-DASH-01..04). */
export function DashboardPage() {
  const { user } = useAuth();
  const q = useQuery({ queryKey: ["dashboard"], queryFn: () => api<{ data: Dashboard }>("/dashboard").then((r) => r.data) });
  if (q.isLoading) return <PageLoader />;
  if (q.isError) return <ErrorState message={errorMessage(q.error)} onRetry={() => q.refetch()} />;
  const d = q.data!;
  return (
    <div className="space-y-6">
      <div>
        <h1>Welcome back, {user?.displayName.split(" ")[0]}!</h1>
        <p className="mt-1 text-sm text-ink-muted">Here's what's happening with your lost &amp; found items.</p>
      </div>

      <section className="grid grid-cols-2 gap-4 md:grid-cols-3 xl:grid-cols-5" aria-label="Summary">
        <StatCard icon={<FileSearch className="h-5 w-5" />} label="My open lost items" value={d.cards.lostActive} to="/my-reports?tab=LOST" />
        <StatCard icon={<PackagePlus className="h-5 w-5" />} tone="green" label="Items I found" value={d.cards.foundTotal} to="/my-reports?tab=FOUND" />
        <StatCard icon={<GitCompareArrows className="h-5 w-5" />} tone="amber" label="Potential matches" value={d.cards.potentialMatches} to="/matches" />
        <StatCard icon={<ClipboardCheck className="h-5 w-5" />} tone="purple" label="Pending claims" value={d.cards.pendingClaims} to="/claims" />
        <StatCard icon={<PackageCheck className="h-5 w-5" />} tone="slate" label="Returned items" value={d.cards.returned} hint="Items you recovered plus items you found that were returned" />
      </section>

      <div className="grid gap-6 lg:grid-cols-3">
        <section className="card-pad lg:col-span-2">
          <h2 className="section-title">Office activity this week</h2>
          <p className="mb-3 text-xs text-ink-muted">New lost and found reports per day across the office</p>
          <TrendChart data={d.trend} series={[{ key: "lost", label: "Lost reports" }, { key: "found", label: "Found reports" }]} />
        </section>
        <section className="card-pad">
          <h2 className="section-title mb-4">Quick actions</h2>
          <div className="space-y-3">
            <Link to="/report/lost" className="btn-secondary w-full justify-start border-primary-100 bg-primary-50/60 text-primary hover:bg-primary-50"><FileSearch className="h-4 w-4" /> Report Lost Item</Link>
            <Link to="/report/found" className="btn-secondary w-full justify-start border-primary-100 bg-primary-50/60 text-primary hover:bg-primary-50"><PackagePlus className="h-4 w-4" /> Report Found Item</Link>
            <Link to="/browse" className="btn-secondary w-full justify-start border-primary-100 bg-primary-50/60 text-primary hover:bg-primary-50"><Search className="h-4 w-4" /> Browse Items</Link>
            <Link to="/claims" className="btn-secondary w-full justify-start border-primary-100 bg-primary-50/60 text-primary hover:bg-primary-50"><ClipboardCheck className="h-4 w-4" /> My Claims</Link>
          </div>
        </section>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <section className="card-pad">
          <div className="mb-4 flex items-center justify-between"><h2 className="section-title">Recent potential matches</h2><Link to="/matches" className="link text-sm">View all</Link></div>
          {d.recentMatches.length === 0 ? (
            <EmptyState icon={<PackageSearch className="h-6 w-6" />} title="No matches yet" message="When a report similar to yours is submitted, it will appear here." />
          ) : (
            <ul className="divide-y divide-slate-100">
              {d.recentMatches.map((m) => (
                <li key={m.id}>
                  <Link to={`/matches/${m.id}`} className="flex items-center gap-3 rounded-lg py-3 hover:bg-slate-50">
                    <ItemImage id={m.foundReport.imageId} alt={m.foundReport.name} className="h-12 w-12 shrink-0 rounded-lg" />
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-semibold">{m.mySide === "LOST" ? m.foundReport.name : m.lostReport.name}</p>
                      <p className="truncate text-xs text-ink-muted">{m.mySide === "LOST" ? `Found item matching your "${m.lostReport.name}"` : `Lost report matching the "${m.foundReport.name}" you found`}</p>
                    </div>
                    <MatchScore score={m.score} />
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </section>
        <section className="card-pad">
          <div className="mb-4 flex items-center justify-between"><h2 className="section-title">Recent activity</h2><Link to="/notifications" className="link text-sm">All notifications</Link></div>
          {d.recentActivity.length === 0 ? (
            <EmptyState icon={<BellRing className="h-6 w-6" />} title="Nothing yet" message="Updates about your reports and claims will appear here." />
          ) : (
            <ul className="divide-y divide-slate-100">
              {d.recentActivity.map((n) => {
                const to = notificationLink(n, false);
                const body = (
                  <div className="flex gap-3 py-3">
                    <span className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${n.readAt ? "bg-slate-300" : "bg-primary"}`} />
                    <div className="min-w-0"><p className="text-sm font-medium">{n.title}</p><p className="text-xs text-ink-muted">{timeAgo(n.createdAt)}</p></div>
                  </div>
                );
                return <li key={n.id}>{to ? <Link to={to} className="block rounded-lg hover:bg-slate-50">{body}</Link> : body}</li>;
              })}
            </ul>
          )}
        </section>
      </div>
    </div>
  );
}
