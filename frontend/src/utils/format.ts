import type { ClaimStatus, MatchStatus, ReportStatus, Role } from "../types";

export function formatDate(value: string | Date | null | undefined, opts: Intl.DateTimeFormatOptions = { day: "numeric", month: "short", year: "numeric" }) {
  if (!value) return "—";
  // Plain YYYY-MM-DD dates are calendar dates – render them without timezone shifting.
  const d = typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value) ? new Date(`${value}T12:00:00`) : new Date(value);
  return Number.isNaN(d.getTime()) ? "—" : d.toLocaleDateString(undefined, opts);
}

export function formatDateTime(value: string | Date | null | undefined) {
  if (!value) return "—";
  return new Date(value).toLocaleString(undefined, { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });
}

export function timeAgo(value: string | Date) {
  const diff = Date.now() - new Date(value).getTime();
  const m = Math.round(diff / 60_000);
  if (m < 1) return "just now";
  if (m < 60) return `${m} min ago`;
  const h = Math.round(m / 60);
  if (h < 24) return `${h} hour${h === 1 ? "" : "s"} ago`;
  const d = Math.round(h / 24);
  if (d < 30) return `${d} day${d === 1 ? "" : "s"} ago`;
  return formatDate(value);
}

export const formatBytes = (n: number) => (n < 1024 ? `${n} B` : n < 1048576 ? `${(n / 1024).toFixed(0)} KB` : `${(n / 1048576).toFixed(1)} MB`);

export const todayISO = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};

export const reportStatusLabel: Record<ReportStatus, string> = {
  OPEN: "Open", UNDER_REVIEW: "Under review", AWAITING_HANDOVER: "Awaiting handover", RETURNED: "Returned",
  RESOLVED: "Resolved", CLOSED: "Closed", WITHDRAWN: "Withdrawn", ARCHIVED: "Archived",
};
export const claimStatusLabel: Record<ClaimStatus, string> = {
  PENDING: "Pending", UNDER_REVIEW: "Under review", APPROVED: "Approved", REJECTED: "Rejected", COMPLETED: "Completed", WITHDRAWN: "Withdrawn",
};
export const matchStatusLabel: Record<MatchStatus, string> = { SUGGESTED: "New", VIEWED: "Viewed", DISMISSED: "Dismissed", CONFIRMED: "Claimed / confirmed" };
export const roleLabel: Record<Role, string> = { EMPLOYEE: "Employee", ADMIN: "Admin", SUPER_ADMIN: "Super Admin" };

export const humanize = (s: string) => s.toLowerCase().replace(/_/g, " ").replace(/^\w/, (c) => c.toUpperCase());

export const isAdminRole = (role?: Role) => role === "ADMIN" || role === "SUPER_ADMIN";

/** Map a notification's entity reference to the screen it should open (FR-NOTIF-06). */
export function notificationLink(n: { entityType: string | null; entityId: string | null }, admin: boolean) {
  if (!n.entityId) return null;
  switch (n.entityType) {
    case "CLAIM": return admin ? `/admin/claims/${n.entityId}` : `/claims/${n.entityId}`;
    case "MATCH": return admin ? `/admin/matches/${n.entityId}` : `/matches/${n.entityId}`;
    case "REPORT": return `/items/${n.entityId}`;
    case "RECOVERY": return admin ? `/admin/recovery/${n.entityId}` : `/recoveries/${n.entityId}`;
    default: return null;
  }
}
