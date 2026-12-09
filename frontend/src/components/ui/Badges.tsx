import type { ClaimStatus, MatchStatus, ReportStatus, ReportType, Role } from "../../types";
import { claimStatusLabel, matchStatusLabel, reportStatusLabel, roleLabel } from "../../utils/format";

const tone = {
  blue: "bg-primary-50 text-primary-700 ring-1 ring-inset ring-primary-100",
  green: "bg-emerald-50 text-emerald-700 ring-1 ring-inset ring-emerald-100",
  amber: "bg-amber-50 text-amber-700 ring-1 ring-inset ring-amber-200",
  red: "bg-red-50 text-red-700 ring-1 ring-inset ring-red-100",
  grey: "bg-slate-100 text-slate-600 ring-1 ring-inset ring-slate-200",
  purple: "bg-violet-50 text-violet-700 ring-1 ring-inset ring-violet-100",
  orange: "bg-orange-50 text-orange-700 ring-1 ring-inset ring-orange-100",
} as const;
export type Tone = keyof typeof tone;

export function Badge({ tone: t = "grey", children, className = "" }: { tone?: Tone; children: React.ReactNode; className?: string }) {
  return <span className={`badge ${tone[t]} ${className}`}>{children}</span>;
}

const reportTone: Record<ReportStatus, Tone> = { OPEN: "blue", UNDER_REVIEW: "amber", AWAITING_HANDOVER: "purple", RETURNED: "green", RESOLVED: "green", CLOSED: "grey", WITHDRAWN: "grey", ARCHIVED: "grey" };
export const ReportStatusBadge = ({ status }: { status: ReportStatus }) => <Badge tone={reportTone[status]}>{reportStatusLabel[status]}</Badge>;

const claimTone: Record<ClaimStatus, Tone> = { PENDING: "amber", UNDER_REVIEW: "blue", APPROVED: "purple", REJECTED: "red", COMPLETED: "green", WITHDRAWN: "grey" };
export const ClaimStatusBadge = ({ status }: { status: ClaimStatus }) => <Badge tone={claimTone[status]}>{claimStatusLabel[status]}</Badge>;

const matchTone: Record<MatchStatus, Tone> = { SUGGESTED: "blue", VIEWED: "grey", DISMISSED: "red", CONFIRMED: "green" };
export const MatchStatusBadge = ({ status }: { status: MatchStatus }) => <Badge tone={matchTone[status]}>{matchStatusLabel[status]}</Badge>;

export const TypeBadge = ({ type, solid }: { type: ReportType; solid?: boolean }) =>
  solid ? (
    <span className={`badge text-white shadow-sm ${type === "LOST" ? "bg-primary" : "bg-emerald-600"}`}>{type === "LOST" ? "Lost" : "Found"}</span>
  ) : (
    <Badge tone={type === "LOST" ? "blue" : "green"}>{type === "LOST" ? "Lost" : "Found"}</Badge>
  );

export const RoleBadge = ({ role }: { role: Role }) => <Badge tone={role === "SUPER_ADMIN" ? "purple" : role === "ADMIN" ? "orange" : "grey"}>{roleLabel[role]}</Badge>;

/** Similarity indicator – explicitly NOT an ownership probability. */
export function MatchScore({ score, size = "sm" }: { score: number; size?: "sm" | "lg" }) {
  const t: Tone = score >= 80 ? "green" : score >= 65 ? "blue" : "amber";
  if (size === "lg") {
    return (
      <div className="flex flex-col items-center" title="Similarity score – not a probability of ownership">
        <div className={`flex h-20 w-20 items-center justify-center rounded-full text-2xl font-bold ${tone[t]}`}>{score}%</div>
        <span className="mt-1 text-xs text-ink-muted">similarity</span>
      </div>
    );
  }
  return <Badge tone={t}><span title="Similarity score – not a probability of ownership">{score}% match</span></Badge>;
}
