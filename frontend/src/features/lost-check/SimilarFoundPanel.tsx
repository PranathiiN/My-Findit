/**
 * "Is it one of these?" – on Report Lost, items colleagues have already reported FOUND that look like what the
 * person is typing. Updates as they type (debounced); one click to view an item or to claim it. Purely a helper:
 * the person can ignore it and submit their report as usual.
 */
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { CalendarDays, ExternalLink, Hand, MapPin, PackageSearch } from "lucide-react";
import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { Spinner } from "../../components/ui/Feedback";
import { ItemImage } from "../../components/ui/ItemImage";
import { api, toQuery } from "../../services/api";
import { formatDate } from "../../utils/format";

export type LostDraft = { name?: string; categoryId?: string; locationId?: string; eventDate?: string; description?: string; brand?: string; color?: string };
export type SimilarFoundItem = {
  id: string; ref: string; name: string; description: string; category: string; location: string; eventDate: string;
  imageId: string | null; similarity: number; strength: "strong" | "possible"; reasons: string[]; alreadyClaimed: boolean;
};

export const MIN_NAME_LENGTH = 3;
const DEBOUNCE_MS = 400;

export function useDebounced<T>(value: T, ms = DEBOUNCE_MS) {
  const [v, setV] = useState(value);
  useEffect(() => {
    const t = setTimeout(() => setV(value), ms);
    return () => clearTimeout(t);
  }, [value, ms]);
  return v;
}

export function SimilarFoundPanel({ draft }: { draft: LostDraft }) {
  const params = useDebounced({
    name: (draft.name ?? "").trim(), categoryId: draft.categoryId ?? "", locationId: draft.locationId ?? "", eventDate: draft.eventDate ?? "",
    description: (draft.description ?? "").trim(), brand: (draft.brand ?? "").trim(), color: (draft.color ?? "").trim(),
  });
  const enabled = params.name.length >= MIN_NAME_LENGTH;
  const q = useQuery({
    queryKey: ["similar-found", params],
    queryFn: () => api<{ data: { items: SimilarFoundItem[]; total: number } }>(`/reports/similar-found${toQuery(params)}`).then((r) => r.data),
    enabled,
    placeholderData: keepPreviousData, // keep the list steady while the next keystroke is looked up
    staleTime: 30_000,
    retry: false,
  });

  if (!enabled || q.isError) return null; // a helper only – never block or clutter the form
  const items = q.data?.items ?? [];
  const more = (q.data?.total ?? 0) - items.length;

  return (
    <section aria-labelledby="similar-found-title" className="rounded-2xl border border-primary-100 bg-primary-50/40 p-4" data-testid="similar-found">
      <div className="flex items-start gap-3">
        <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-white text-primary ring-1 ring-primary-100"><PackageSearch className="h-4 w-4" aria-hidden /></span>
        <div className="min-w-0 flex-1">
          <h2 id="similar-found-title" className="text-sm font-semibold text-ink">Already handed in? Check these first</h2>
          <p className="text-xs text-ink-muted">Items colleagues have reported found that look like yours. The list updates as you fill in the form.</p>
        </div>
        {q.isFetching && <Spinner className="h-4 w-4 border-2" />}
      </div>

      <div aria-live="polite" className="mt-3">
        {q.isPending ? (
          <p className="text-xs text-ink-muted">Looking for similar found items…</p>
        ) : items.length === 0 ? (
          <p className="text-xs text-ink-muted" data-testid="similar-found-empty">No similar found items yet. Submit your report and we'll notify you as soon as one turns up.</p>
        ) : (
          <ul className="space-y-2">
            {items.map((it) => <SimilarItem key={it.id} item={it} />)}
          </ul>
        )}
        {more > 0 && (
          <Link to={`/browse${toQuery({ type: "FOUND", q: params.name })}`} target="_blank" rel="noopener" className="mt-2 inline-flex items-center gap-1 text-xs font-semibold text-primary hover:underline">
            {more} more similar {more === 1 ? "item" : "items"} <ExternalLink className="h-3 w-3" aria-hidden />
          </Link>
        )}
      </div>
    </section>
  );
}

function SimilarItem({ item }: { item: SimilarFoundItem }) {
  const strong = item.strength === "strong";
  return (
    <li className="flex gap-3 rounded-xl border border-slate-200/70 bg-white p-3" data-testid="similar-found-item">
      <ItemImage id={item.imageId} alt={item.name} className="h-16 w-16 shrink-0 rounded-lg" />
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <p className="truncate text-sm font-semibold text-ink">{item.name}</p>
          <span className="text-[11px] font-medium text-ink-soft">{item.ref}</span>
          <span className={`badge ${strong ? "bg-emerald-50 text-emerald-700" : "bg-amber-50 text-amber-700"}`} title={`${item.similarity}% similar to what you've entered – not proof of ownership`}>
            {strong ? "Strong match" : "Possible match"}
          </span>
        </div>
        <p className="mt-0.5 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-xs text-ink-muted">
          <span>{item.category}</span>
          <span className="inline-flex items-center gap-1"><MapPin className="h-3 w-3" aria-hidden />{item.location}</span>
          <span className="inline-flex items-center gap-1"><CalendarDays className="h-3 w-3" aria-hidden />Found {formatDate(item.eventDate)}</span>
        </p>
        {item.reasons.length > 0 && <p className="mt-1 text-xs text-ink-soft">{item.reasons.join(" · ")}</p>}
        <div className="mt-2 flex flex-wrap gap-2">
          {/* New tab, so what they've typed in the report form isn't lost. */}
          <Link to={`/items/${item.id}`} target="_blank" rel="noopener" className="btn-secondary !px-2.5 !py-1 text-xs">
            View item <ExternalLink className="h-3 w-3" aria-hidden />
          </Link>
          {item.alreadyClaimed ? (
            <span className="inline-flex items-center text-xs font-medium text-ink-muted">You've already claimed this</span>
          ) : (
            <Link to={`/items/${item.id}/claim`} className="btn-primary !px-2.5 !py-1 text-xs">
              <Hand className="h-3 w-3" aria-hidden /> This is mine
            </Link>
          )}
        </div>
      </div>
    </li>
  );
}
