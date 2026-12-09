import { CalendarDays, MapPin } from "lucide-react";
import { Link } from "react-router-dom";
import type { Report } from "../types";
import { formatDate } from "../utils/format";
import { MatchScore, ReportStatusBadge, TypeBadge } from "./ui/Badges";
import { ItemImage } from "./ui/ItemImage";

export function ItemCard({ item, to }: { item: Report; to?: string }) {
  return (
    <Link to={to ?? `/items/${item.id}`} className="card group flex flex-col overflow-hidden transition hover:-translate-y-0.5 hover:shadow-pop" data-testid="item-card">
      <div className="relative">
        <ItemImage id={item.images[0]?.id} alt={item.name} className="h-44 w-full transition group-hover:scale-[1.02]" />
        <span className="absolute right-3 top-3"><TypeBadge type={item.type} solid /></span>
      </div>
      <div className="flex flex-1 flex-col p-4">
        <div className="flex items-start justify-between gap-2">
          <h3 className="line-clamp-1 font-semibold text-ink group-hover:text-primary">{item.name}</h3>
          <span className="shrink-0 text-[11px] font-medium text-ink-soft">{item.ref}</span>
        </div>
        <p className="mt-0.5 text-xs text-ink-muted">{item.category.name}</p>
        <div className="mt-3 space-y-1 text-xs text-ink-muted">
          <p className="flex items-center gap-1.5"><MapPin className="h-3.5 w-3.5 text-primary" />{item.location.name}</p>
          <p className="flex items-center gap-1.5"><CalendarDays className="h-3.5 w-3.5 text-primary" />{formatDate(item.eventDate)}</p>
        </div>
        <div className="mt-auto flex flex-wrap items-center justify-between gap-2 pt-4">
          <ReportStatusBadge status={item.status} />
          {item.matchScore ? <MatchScore score={item.matchScore} /> : item.isOwner ? <span className="text-xs font-medium text-ink-muted">Your report</span> : <span className="text-xs font-semibold text-primary">View details →</span>}
        </div>
      </div>
    </Link>
  );
}
