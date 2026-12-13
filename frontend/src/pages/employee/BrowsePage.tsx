import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { PackageSearch, Search, SlidersHorizontal, X } from "lucide-react";
import { useEffect, useState, type FormEvent } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { ItemCard } from "../../components/ItemCard";
import { EmptyState, ErrorState, SkeletonCards } from "../../components/ui/Feedback";
import { Select } from "../../components/ui/Form";
import { PageHeader, Pagination, Tabs } from "../../components/ui/Layout";
import { useCategories, useLocations } from "../../hooks/queries";
import { api, errorMessage, toQuery } from "../../services/api";
import type { Paged, Report } from "../../types";

type Meta = { counts: { all: number; lost: number; found: number } };
const EMPLOYEE_STATUSES = [["OPEN", "Open"], ["UNDER_REVIEW", "Under review"], ["AWAITING_HANDOVER", "Awaiting handover"], ["RETURNED", "Returned"], ["RESOLVED", "Resolved"]] as const;

/** Screen 10 – Browse Items (FR-SEARCH-01..07). */
export function BrowsePage() {
  const [params, setParams] = useSearchParams();
  const categories = useCategories();
  const locations = useLocations();
  const [keyword, setKeyword] = useState(params.get("q") ?? "");
  const [showFilters, setShowFilters] = useState(false);
  useEffect(() => setKeyword(params.get("q") ?? ""), [params]);

  const filters = {
    type: params.get("type") ?? "", q: params.get("q") ?? "", categoryId: params.get("categoryId") ?? "", locationId: params.get("locationId") ?? "",
    status: params.get("status") ?? "", dateFrom: params.get("dateFrom") ?? "", dateTo: params.get("dateTo") ?? "", sort: params.get("sort") ?? "newest", page: Number(params.get("page") ?? 1),
  };
  const set = (patch: Record<string, string | number>) => {
    const next = new URLSearchParams(params);
    for (const [k, v] of Object.entries(patch)) { if (v === "") next.delete(k); else next.set(k, String(v)); }
    if (!("page" in patch)) next.delete("page");
    setParams(next);
  };
  const q = useQuery({
    queryKey: ["reports", "browse", filters],
    queryFn: () => api<Paged<Report, Meta>>(`/reports${toQuery({ ...filters, pageSize: 12 })}`),
    placeholderData: keepPreviousData,
  });
  const active = ["categoryId", "locationId", "status", "dateFrom", "dateTo"].filter((k) => params.get(k)).length + (filters.q ? 1 : 0);
  const submit = (e: FormEvent) => { e.preventDefault(); set({ q: keyword.trim() }); };

  return (
    <div>
      <PageHeader title="Browse Items" subtitle="Search and find lost or found items reported in the office" actions={<><Link to="/report/lost" className="btn-secondary">Report lost</Link><Link to="/report/found" className="btn-primary">Report found</Link></>} />
      <div className="card-pad mb-5">
        <form onSubmit={submit} className="flex flex-col gap-3 lg:flex-row" role="search">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-ink-soft" />
            <input className="input pl-9" placeholder="Search by keyword, brand, color or reference (e.g. F-00012)" value={keyword} onChange={(e) => setKeyword(e.target.value)} aria-label="Keyword" />
          </div>
          <div className="hidden gap-3 lg:flex">
            <Select aria-label="Category" value={filters.categoryId} onChange={(e) => set({ categoryId: e.target.value })} className="w-44"><option value="">All categories</option>{categories.data?.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</Select>
            <Select aria-label="Location" value={filters.locationId} onChange={(e) => set({ locationId: e.target.value })} className="w-44"><option value="">All locations</option>{locations.data?.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}</Select>
            <Select aria-label="Status" value={filters.status} onChange={(e) => set({ status: e.target.value })} className="w-40"><option value="">All statuses</option>{EMPLOYEE_STATUSES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</Select>
          </div>
          <div className="flex gap-2">
            <button type="button" className="btn-secondary" onClick={() => setShowFilters((s) => !s)} aria-expanded={showFilters}><SlidersHorizontal className="h-4 w-4" /> Filters{active ? ` (${active})` : ""}</button>
            <button className="btn-primary px-6">Search</button>
          </div>
        </form>
        {showFilters && (
          <div className="mt-4 grid gap-3 border-t border-slate-100 pt-4 sm:grid-cols-2 lg:grid-cols-5">
            <div className="lg:hidden"><label className="label" htmlFor="f-cat">Category</label><Select id="f-cat" value={filters.categoryId} onChange={(e) => set({ categoryId: e.target.value })}><option value="">All categories</option>{categories.data?.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</Select></div>
            <div className="lg:hidden"><label className="label" htmlFor="f-loc">Location</label><Select id="f-loc" value={filters.locationId} onChange={(e) => set({ locationId: e.target.value })}><option value="">All locations</option>{locations.data?.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}</Select></div>
            <div className="lg:hidden"><label className="label" htmlFor="f-status">Status</label><Select id="f-status" value={filters.status} onChange={(e) => set({ status: e.target.value })}><option value="">All statuses</option>{EMPLOYEE_STATUSES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</Select></div>
            <div><label className="label" htmlFor="f-from">Date from</label><input id="f-from" type="date" className="input" value={filters.dateFrom} onChange={(e) => set({ dateFrom: e.target.value })} /></div>
            <div><label className="label" htmlFor="f-to">Date to</label><input id="f-to" type="date" className="input" value={filters.dateTo} min={filters.dateFrom || undefined} onChange={(e) => set({ dateTo: e.target.value })} /></div>
            <div><label className="label" htmlFor="f-sort">Sort by</label>
              <Select id="f-sort" value={filters.sort} onChange={(e) => set({ sort: e.target.value })}>
                <option value="newest">Newest reported</option><option value="oldest">Oldest reported</option><option value="eventDesc">Date lost/found (recent)</option><option value="eventAsc">Date lost/found (oldest)</option><option value="name">Name A–Z</option>
              </Select>
            </div>
            <div className="flex items-end"><button type="button" className="btn-ghost" onClick={() => { setKeyword(""); setParams(filters.type ? { type: filters.type } : {}); }}><X className="h-4 w-4" /> Clear all filters</button></div>
          </div>
        )}
      </div>

      <Tabs label="Report type" value={filters.type || "ALL"} onChange={(v) => set({ type: v === "ALL" ? "" : v })}
        tabs={[{ value: "ALL", label: "All Items", count: q.data?.meta.counts.all }, { value: "LOST", label: "Lost Items", count: q.data?.meta.counts.lost }, { value: "FOUND", label: "Found Items", count: q.data?.meta.counts.found }]} />

      <div className="mt-5" aria-busy={q.isFetching}>
        {q.isLoading ? <SkeletonCards count={8} /> : q.isError ? <ErrorState message={errorMessage(q.error)} onRetry={() => q.refetch()} /> : q.data!.data.length === 0 ? (
          <EmptyState icon={<PackageSearch className="h-6 w-6" />} title="No items found" message={active ? "Try a different keyword or clear some filters." : "No reports have been submitted yet."}
            action={<Link to="/report/lost" className="btn-primary">Report a lost item</Link>} />
        ) : (
          <>
            <div className={`grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 ${q.isFetching ? "opacity-70" : ""}`}>{q.data!.data.map((r) => <ItemCard key={r.id} item={r} />)}</div>
            <Pagination meta={q.data!.meta} onPage={(p) => { set({ page: p }); window.scrollTo({ top: 0, behavior: "smooth" }); }} />
          </>
        )}
      </div>
    </div>
  );
}
