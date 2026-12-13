import { zodResolver } from "@hookform/resolvers/zod";
import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Bell, BellOff, CheckCheck, CircleCheck, GitCompareArrows, HandHeart, Handshake, KeyRound, LogOut, MailOpen, MessageSquare, PackageCheck, ShieldAlert, XCircle } from "lucide-react";
import { useEffect, useState } from "react";
import { useForm } from "react-hook-form";
import { Link, useNavigate, useParams, useSearchParams } from "react-router-dom";
import { z } from "zod";
import { ClaimStatusBadge, RoleBadge } from "../../components/ui/Badges";
import { Alert, EmptyState, ErrorState, PageLoader } from "../../components/ui/Feedback";
import { Field, TextInput, Toggle } from "../../components/ui/Form";
import { DetailRow, PageHeader, Pagination, Tabs } from "../../components/ui/Layout";
import { ConfirmDialog } from "../../components/ui/Modal";
import { useToast } from "../../components/ui/Toast";
import { useAuth } from "../../features/auth/AuthContext";
import { passwordRule } from "../../features/auth/schemas";
import { api, ApiError, errorMessage, toQuery } from "../../services/api";
import type { Notification, Paged, Recovery, User } from "../../types";
import { formatDateTime, isAdminRole, notificationLink, timeAgo } from "../../utils/format";

const notifIcon: Record<string, { Icon: typeof Bell; cls: string }> = {
  MATCH_FOUND: { Icon: GitCompareArrows, cls: "bg-primary-50 text-primary" },
  CLAIM_SUBMITTED: { Icon: HandHeart, cls: "bg-amber-50 text-amber-600" },
  CLAIM_RECEIVED: { Icon: HandHeart, cls: "bg-amber-50 text-amber-600" },
  CLAIM_UNDER_REVIEW: { Icon: MessageSquare, cls: "bg-primary-50 text-primary" },
  CLAIM_APPROVED: { Icon: CircleCheck, cls: "bg-emerald-50 text-emerald-600" },
  CLAIM_REJECTED: { Icon: XCircle, cls: "bg-red-50 text-red-600" },
  CLAIM_MESSAGE: { Icon: MessageSquare, cls: "bg-violet-50 text-violet-600" },
  CLAIM_WITHDRAWN: { Icon: XCircle, cls: "bg-slate-100 text-slate-600" },
  ITEM_HANDED_OVER: { Icon: Handshake, cls: "bg-emerald-50 text-emerald-600" },
  ITEM_RETURNED: { Icon: PackageCheck, cls: "bg-emerald-50 text-emerald-600" },
};

/** Screen 20 – Notifications (FR-NOTIF-01..06). */
export function NotificationsPage() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const toast = useToast();
  const qc = useQueryClient();
  const [params, setParams] = useSearchParams();
  const unread = params.get("filter") === "unread";
  const page = Number(params.get("page") ?? 1);
  const q = useQuery({ queryKey: ["notifications", "list", unread, page], queryFn: () => api<Paged<Notification, { unreadCount: number }>>(`/notifications${toQuery({ unread, page, pageSize: 15 })}`), placeholderData: keepPreviousData });
  const refresh = () => qc.invalidateQueries({ queryKey: ["notifications"] });
  const markAll = useMutation({ mutationFn: () => api<{ data: { updated: number } }>("/notifications/read-all", { method: "POST" }), onSuccess: (r) => { toast.success(r.data.updated ? `${r.data.updated} marked as read.` : "Everything is already read."); void refresh(); } });
  const toggle = useMutation({ mutationFn: (n: Notification) => api(`/notifications/${n.id}/${n.readAt ? "unread" : "read"}`, { method: "PATCH" }), onSuccess: () => void refresh(), onError: (e) => toast.error(errorMessage(e)) });

  async function open(n: Notification) {
    // Reviewer-facing notifications open the admin screens; personal ones open the employee screens.
    const reviewerFacing = n.type === "CLAIM_SUBMITTED" || n.type === "CLAIM_WITHDRAWN" || (n.type === "CLAIM_MESSAGE" && n.title === "Claimant responded");
    const to = notificationLink(n, isAdminRole(user?.role) && reviewerFacing);
    if (!n.readAt) await api(`/notifications/${n.id}/read`, { method: "PATCH" }).catch(() => undefined);
    void refresh();
    if (to) navigate(to);
  }

  return (
    <div className="mx-auto max-w-4xl">
      <PageHeader title="Notifications" subtitle="Updates about matches, claims and returned items"
        actions={<button className="btn-secondary" onClick={() => markAll.mutate()} disabled={markAll.isPending || !q.data?.meta.unreadCount}><CheckCheck className="h-4 w-4" /> Mark all as read</button>} />
      <div className="card overflow-hidden">
        <div className="px-4 pt-2"><Tabs label="Filter" value={unread ? "unread" : "all"} onChange={(v) => setParams(v === "unread" ? { filter: "unread" } : {})} tabs={[{ value: "all", label: "All" }, { value: "unread", label: "Unread", count: q.data?.meta.unreadCount }]} /></div>
        {q.isLoading ? <PageLoader /> : q.isError ? <div className="p-6"><ErrorState message={errorMessage(q.error)} onRetry={() => q.refetch()} /></div> : q.data!.data.length === 0 ? (
          <div className="p-6"><EmptyState icon={<BellOff className="h-6 w-6" />} title={unread ? "You're all caught up" : "No notifications yet"} message="We'll let you know when there's a potential match or an update on your claims." /></div>
        ) : (
          <ul className="divide-y divide-slate-100">
            {q.data!.data.map((n) => {
              const { Icon, cls } = notifIcon[n.type] ?? { Icon: Bell, cls: "bg-slate-100 text-slate-600" };
              return (
                <li key={n.id} className={`flex items-start gap-4 px-5 py-4 ${n.readAt ? "" : "bg-primary-50/40"}`}>
                  <span className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-full ${cls}`}><Icon className="h-5 w-5" /></span>
                  <button className="min-w-0 flex-1 text-left" onClick={() => void open(n)}>
                    <p className={`text-sm ${n.readAt ? "font-medium" : "font-semibold"}`}>{n.title}{!n.readAt && <span className="ml-2 inline-block h-2 w-2 rounded-full bg-primary align-middle" aria-label="Unread" />}</p>
                    <p className="mt-0.5 text-sm text-ink-muted">{n.message}</p>
                    <p className="mt-1 text-xs text-ink-soft" title={formatDateTime(n.createdAt)}>{timeAgo(n.createdAt)}</p>
                  </button>
                  <button className="btn-icon" onClick={() => toggle.mutate(n)} aria-label={n.readAt ? "Mark as unread" : "Mark as read"} title={n.readAt ? "Mark as unread" : "Mark as read"}>{n.readAt ? <Bell className="h-4 w-4" /> : <MailOpen className="h-4 w-4" />}</button>
                </li>
              );
            })}
          </ul>
        )}
        {q.data && <div className="px-5 pb-4"><Pagination meta={q.data.meta} onPage={(p) => setParams({ ...(unread ? { filter: "unread" } : {}), page: String(p) })} /></div>}
      </div>
    </div>
  );
}

const profileSchema = z.object({
  displayName: z.string().trim().min(2, "Name must be at least 2 characters").max(120),
  department: z.string().trim().max(120).optional(),
  phone: z.string().trim().regex(/^$|^[+\d][\d\s\-()]{5,24}$/, "Enter a valid phone number").optional(),
});

/** Screen 21 – User Profile. */
export function ProfilePage() {
  const { refresh } = useAuth();
  const toast = useToast();
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ["profile"], queryFn: () => api<{ data: User }>("/profile").then((r) => r.data) });
  const { register, handleSubmit, reset, formState: { errors, isDirty, isSubmitting } } = useForm<z.infer<typeof profileSchema>>({ resolver: zodResolver(profileSchema) });
  useEffect(() => { if (q.data) reset({ displayName: q.data.displayName, department: q.data.department ?? "", phone: q.data.phone ?? "" }); }, [q.data, reset]);
  const onSubmit = handleSubmit(async (v) => {
    try {
      await api("/profile", { method: "PATCH", body: v });
      await refresh();
      await qc.invalidateQueries({ queryKey: ["profile"] });
      toast.success("Profile updated.");
    } catch (e) { toast.error(errorMessage(e)); }
  });
  if (q.isLoading) return <PageLoader />;
  if (q.isError) return <ErrorState message={errorMessage(q.error)} onRetry={() => q.refetch()} />;
  const u = q.data!;
  return (
    <div className="mx-auto max-w-3xl">
      <PageHeader title="My Profile" subtitle="Your account information" actions={<Link to="/settings" className="btn-secondary">Account settings</Link>} />
      <div className="card-pad mb-6 flex items-center gap-4">
        <span className="flex h-16 w-16 items-center justify-center rounded-full bg-primary text-xl font-bold text-white">{u.displayName.split(/\s+/).map((p) => p[0]).slice(0, 2).join("").toUpperCase()}</span>
        <div><p className="text-lg font-semibold">{u.displayName}</p><p className="text-sm text-ink-muted">{u.email}</p><div className="mt-1"><RoleBadge role={u.role} /></div></div>
      </div>
      <form onSubmit={onSubmit} className="card-pad space-y-5" noValidate>
        <h2 className="section-title">Personal details</h2>
        <Field label="Full name" htmlFor="p-name" required error={errors.displayName?.message}><TextInput id="p-name" invalid={!!errors.displayName} {...register("displayName")} /></Field>
        <Field label="Work email" htmlFor="p-email" hint="Your email is your sign-in identifier and can only be changed by an administrator."><TextInput id="p-email" value={u.email} disabled readOnly /></Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Department" htmlFor="p-dept" error={errors.department?.message}><TextInput id="p-dept" {...register("department")} /></Field>
          <Field label="Phone" htmlFor="p-phone" error={errors.phone?.message} hint="Optional – helps administrators arrange handover."><TextInput id="p-phone" {...register("phone")} /></Field>
        </div>
        <dl className="divide-y divide-slate-100 border-t border-slate-100 pt-2">
          <DetailRow label="Member since">{formatDateTime(u.createdAt)}</DetailRow>
          <DetailRow label="Last sign-in">{formatDateTime(u.lastLoginAt)}</DetailRow>
        </dl>
        <div className="flex justify-end"><button className="btn-primary" disabled={!isDirty || isSubmitting}>{isSubmitting ? "Saving…" : "Save Changes"}</button></div>
      </form>
    </div>
  );
}

const passwordSchema = z.object({ currentPassword: z.string().min(1, "Enter your current password"), newPassword: passwordRule, confirm: z.string() })
  .refine((v) => v.newPassword === v.confirm, { path: ["confirm"], message: "Passwords do not match" });

/** Screen 22 – Account Settings: notification preferences, password, sessions. */
export function AccountSettingsPage() {
  const { logout } = useAuth();
  const navigate = useNavigate();
  const toast = useToast();
  const qc = useQueryClient();
  const [confirmAll, setConfirmAll] = useState(false);
  const q = useQuery({ queryKey: ["profile"], queryFn: () => api<{ data: User }>("/profile").then((r) => r.data) });
  const prefs = useMutation({
    mutationFn: (body: Partial<User>) => api("/profile/preferences", { method: "PATCH", body }),
    onSuccess: () => { toast.success("Preferences saved."); void qc.invalidateQueries({ queryKey: ["profile"] }); },
    onError: (e) => toast.error(errorMessage(e)),
  });
  const { register, handleSubmit, reset, setError, formState: { errors, isSubmitting } } = useForm<z.infer<typeof passwordSchema>>({ resolver: zodResolver(passwordSchema) });
  const onPassword = handleSubmit(async (v) => {
    try {
      await api("/profile/change-password", { method: "POST", body: { currentPassword: v.currentPassword, newPassword: v.newPassword } });
      reset();
      toast.success("Password changed. Other sessions were signed out.");
    } catch (e) {
      if (e instanceof ApiError && e.details) for (const [k, m] of Object.entries(e.details)) setError(k as "currentPassword", { message: m[0] });
      else toast.error(errorMessage(e));
    }
  });
  const signOutAll = useMutation({ mutationFn: () => api("/auth/logout-all", { method: "POST" }), onSuccess: async () => { await logout(); navigate("/login", { state: { message: "You were signed out on all devices." } }); } });
  if (q.isLoading) return <PageLoader />;
  if (q.isError) return <ErrorState message={errorMessage(q.error)} onRetry={() => q.refetch()} />;
  const u = q.data!;
  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <PageHeader title="Settings" subtitle="Configure your preferences and account security" />
      <section className="card-pad">
        <h2 className="section-title">Notification preferences</h2>
        <p className="mb-2 text-sm text-ink-muted">Alerts always appear in FindIt. Turn on email to also get them in your inbox. Decisions on your own claims and returned items are always delivered.</p>
        <div className="divide-y divide-slate-100">
          <Toggle id="pref-match" label="Potential match alerts" description="Tell me when a found item looks similar to something I lost." checked={!!u.notifyMatches} disabled={prefs.isPending} onChange={(v) => prefs.mutate({ notifyMatches: v })} />
          <Toggle id="pref-claims" label="Claims on items I found" description="Tell me when someone claims an item I reported as found." checked={!!u.notifyClaims} disabled={prefs.isPending} onChange={(v) => prefs.mutate({ notifyClaims: v })} />
          <Toggle id="pref-email" label="Email notifications"
            description={u.emailDelivery ? "Also email me these alerts – for example when an item I reported lost may have been found." : "Email isn't set up on this server yet. Ask your administrator to turn it on."}
            checked={!!u.emailDelivery && !!u.emailNotifications} disabled={!u.emailDelivery || prefs.isPending} onChange={(v) => prefs.mutate({ emailNotifications: v })} />
        </div>
      </section>
      <form onSubmit={onPassword} className="card-pad space-y-4" noValidate>
        <h2 className="section-title flex items-center gap-2"><KeyRound className="h-4 w-4 text-primary" /> Change password</h2>
        <Field label="Current password" htmlFor="cur-pw" required error={errors.currentPassword?.message}><TextInput id="cur-pw" type="password" autoComplete="current-password" invalid={!!errors.currentPassword} {...register("currentPassword")} /></Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="New password" htmlFor="new-pw" required error={errors.newPassword?.message} hint="12+ chars, upper & lower case, number, symbol"><TextInput id="new-pw" type="password" autoComplete="new-password" invalid={!!errors.newPassword} {...register("newPassword")} /></Field>
          <Field label="Confirm new password" htmlFor="conf-pw" required error={errors.confirm?.message}><TextInput id="conf-pw" type="password" autoComplete="new-password" invalid={!!errors.confirm} {...register("confirm")} /></Field>
        </div>
        <div className="flex justify-end"><button className="btn-primary" disabled={isSubmitting}>{isSubmitting ? "Updating…" : "Update password"}</button></div>
      </form>
      <section className="card-pad">
        <h2 className="section-title flex items-center gap-2"><ShieldAlert className="h-4 w-4 text-primary" /> Sessions</h2>
        <p className="mb-4 mt-1 text-sm text-ink-muted">Signed in on a shared computer? Sign out everywhere, including this browser.</p>
        <button className="btn-secondary text-red-600" onClick={() => setConfirmAll(true)}><LogOut className="h-4 w-4" /> Sign out of all sessions</button>
      </section>
      <ConfirmDialog open={confirmAll} onClose={() => setConfirmAll(false)} busy={signOutAll.isPending} tone="danger" confirmLabel="Sign out everywhere" title="Sign out of all sessions?" message="You'll need to sign in again on every device." onConfirm={() => signOutAll.mutate()} />
    </div>
  );
}

/** Screen 32 (employee view) – Recovery record for the recipient / finder. */
export function RecoveryDetailsPage({ adminView }: { adminView?: boolean }) {
  const { id } = useParams();
  const q = useQuery({ queryKey: ["recovery", id, adminView], queryFn: () => api<{ data: Recovery }>(adminView ? `/admin/recoveries/${id}` : `/recoveries/${id}`).then((r) => r.data) });
  if (q.isLoading) return <PageLoader />;
  if (q.isError) return <ErrorState title="Recovery record unavailable" message={errorMessage(q.error)} onRetry={() => q.refetch()} />;
  const r = q.data!;
  return (
    <div className="mx-auto max-w-3xl">
      <PageHeader back={adminView ? { to: "/admin/recovery?tab=records", label: "Back to recovery records" } : { to: "/claims", label: "Back to my claims" }} title={`Recovery record ${r.ref}`} subtitle={`Recorded ${formatDateTime(r.createdAt)}`} />
      <Alert kind="success" className="mb-6" title="Item returned">"{r.foundReport.name}" was handed over to {r.recipientName} on {formatDateTime(r.handedOverAt)}.</Alert>
      <div className="card-pad">
        <dl className="divide-y divide-slate-100">
          <DetailRow label="Found item"><Link className="link" to={`/items/${r.foundReport.id}`}>{r.foundReport.ref} · {r.foundReport.name}</Link></DetailRow>
          <DetailRow label="Category / location">{r.foundReport.category} · {r.foundReport.location}</DetailRow>
          <DetailRow label="Claim"><Link className="link" to={adminView ? `/admin/claims/${r.claim.id}` : `/claims/${r.claim.id}`}>{r.claim.ref}</Link> <ClaimStatusBadge status={r.claim.status} /></DetailRow>
          {r.lostReport && <DetailRow label="Resolved lost report"><Link className="link" to={`/items/${r.lostReport.id}`}>{r.lostReport.ref} · {r.lostReport.name}</Link></DetailRow>}
          <DetailRow label="Claimant (owner)">{r.recipient.displayName}{r.recipient.email ? ` · ${r.recipient.email}` : ""}</DetailRow>
          <DetailRow label="Collected by">{r.recipientName}</DetailRow>
          <DetailRow label="Handover date & time">{formatDateTime(r.handedOverAt)}</DetailRow>
          <DetailRow label="Verified by">{r.verifier.displayName}</DetailRow>
          <DetailRow label="Found by">{r.foundReport.creator.displayName}</DetailRow>
          {r.notes !== null && <DetailRow label="Notes"><span className="whitespace-pre-line">{r.notes || "—"}</span></DetailRow>}
        </dl>
      </div>
    </div>
  );
}
