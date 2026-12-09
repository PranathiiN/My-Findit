import { ArrowLeft, ChevronLeft, ChevronRight } from "lucide-react";
import type { ReactNode } from "react";
import { Link } from "react-router-dom";
import type { PageMeta } from "../../types";

export function PageHeader({ title, subtitle, actions, back }: { title: ReactNode; subtitle?: ReactNode; actions?: ReactNode; back?: { to: string; label: string } }) {
  return (
    <div className="mb-6">
      {back && <Link to={back.to} className="mb-3 inline-flex items-center gap-1.5 text-sm font-medium text-ink-muted hover:text-primary"><ArrowLeft className="h-4 w-4" />{back.label}</Link>}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div className="min-w-0">
          <h1 className="break-words">{title}</h1>
          {subtitle && <p className="mt-1 text-sm text-ink-muted">{subtitle}</p>}
        </div>
        {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
      </div>
    </div>
  );
}

export function Pagination({ meta, onPage }: { meta: PageMeta; onPage: (p: number) => void }) {
  if (meta.total === 0) return null;
  const from = (meta.page - 1) * meta.pageSize + 1;
  const to = Math.min(meta.total, meta.page * meta.pageSize);
  return (
    <nav className="mt-5 flex flex-col items-center justify-between gap-3 sm:flex-row" aria-label="Pagination">
      <p className="text-sm text-ink-muted">Showing <strong className="text-ink">{from}–{to}</strong> of <strong className="text-ink">{meta.total}</strong></p>
      <div className="flex items-center gap-1">
        <button className="btn-secondary btn-sm" disabled={meta.page <= 1} onClick={() => onPage(meta.page - 1)} aria-label="Previous page"><ChevronLeft className="h-4 w-4" /> Prev</button>
        <span className="px-3 text-sm text-ink-muted">Page {meta.page} of {meta.totalPages}</span>
        <button className="btn-secondary btn-sm" disabled={meta.page >= meta.totalPages} onClick={() => onPage(meta.page + 1)} aria-label="Next page">Next <ChevronRight className="h-4 w-4" /></button>
      </div>
    </nav>
  );
}

export function Tabs<T extends string>({ tabs, value, onChange, label }: { tabs: { value: T; label: ReactNode; count?: number }[]; value: T; onChange: (v: T) => void; label: string }) {
  return (
    <div role="tablist" aria-label={label} className="flex gap-1 overflow-x-auto border-b border-slate-200">
      {tabs.map((t) => (
        <button key={t.value} role="tab" aria-selected={value === t.value} onClick={() => onChange(t.value)}
          className={`-mb-px flex items-center gap-2 whitespace-nowrap border-b-2 px-4 py-2.5 text-sm font-semibold transition-colors ${value === t.value ? "border-primary text-primary" : "border-transparent text-ink-muted hover:text-ink"}`}>
          {t.label}
          {t.count !== undefined && <span className={`rounded-full px-2 py-0.5 text-xs ${value === t.value ? "bg-primary-50 text-primary" : "bg-slate-100 text-ink-muted"}`}>{t.count}</span>}
        </button>
      ))}
    </div>
  );
}

export function StatCard({ icon, label, value, tone = "blue", to, hint }: { icon: ReactNode; label: string; value: ReactNode; tone?: "blue" | "green" | "amber" | "purple" | "red" | "slate"; to?: string; hint?: string }) {
  const tones = {
    blue: ["bg-primary-50/70 border-primary-100", "bg-primary text-white"],
    green: ["bg-emerald-50/70 border-emerald-100", "bg-emerald-500 text-white"],
    amber: ["bg-amber-50/70 border-amber-100", "bg-amber-500 text-white"],
    purple: ["bg-violet-50/70 border-violet-100", "bg-violet-500 text-white"],
    red: ["bg-red-50/70 border-red-100", "bg-red-500 text-white"],
    slate: ["bg-slate-50 border-slate-200", "bg-slate-600 text-white"],
  }[tone];
  const body = (
    <div className={`h-full rounded-2xl border p-5 transition ${tones[0]} ${to ? "hover:-translate-y-0.5 hover:shadow-card" : ""}`} title={hint}>
      <div className={`mb-4 flex h-10 w-10 items-center justify-center rounded-full ${tones[1]}`}>{icon}</div>
      <p className="text-3xl font-bold text-ink">{value}</p>
      <p className="mt-1 text-sm text-ink-muted">{label}</p>
    </div>
  );
  return to ? <Link to={to} className="block focus-visible:rounded-2xl">{body}</Link> : body;
}

export function DetailRow({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="grid grid-cols-3 gap-3 py-2.5 text-sm">
      <dt className="text-ink-muted">{label}</dt>
      <dd className="col-span-2 break-words text-ink">{children ?? "—"}</dd>
    </div>
  );
}
