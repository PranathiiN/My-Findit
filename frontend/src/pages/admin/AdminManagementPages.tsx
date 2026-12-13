import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Eye, LogOut, Pencil, Plus, Power, Search, ShieldCheck, Trash2, UserCog } from "lucide-react";
import { useEffect, useState, type FormEvent } from "react";
import { Link, useParams, useSearchParams } from "react-router-dom";
import { Badge, RoleBadge } from "../../components/ui/Badges";
import { Alert, EmptyState, ErrorState, PageLoader } from "../../components/ui/Feedback";
import { Field, Select, TextArea, TextInput, Toggle } from "../../components/ui/Form";
import { DetailRow, PageHeader, Pagination } from "../../components/ui/Layout";
import { ConfirmDialog, Modal } from "../../components/ui/Modal";
import { useToast } from "../../components/ui/Toast";
import { useAuth } from "../../features/auth/AuthContext";
import { api, ApiError, errorMessage, toQuery } from "../../services/api";
import type { AuditEntry, Category, Location, Paged, Role, Settings, User } from "../../types";
import { claimStatusLabel, formatDateTime, humanize, roleLabel, timeAgo } from "../../utils/format";

// ---------------------------------------------------------------- Screen 33 – User Management
type UserRow = User & { _count: { reports: number; claims: number } };
export function AdminUsersPage() {
  const [params, setParams] = useSearchParams();
  const [keyword, setKeyword] = useState(params.get("q") ?? "");
  const f = { q: params.get("q") ?? "", role: params.get("role") ?? "", status: params.get("status") ?? "", page: Number(params.get("page") ?? 1) };
  const set = (patch: Record<string, string>) => { const n = new URLSearchParams(params); for (const [k, v] of Object.entries(patch)) { if (v) n.set(k, v); else n.delete(k); } if (!("page" in patch)) n.delete("page"); setParams(n); };
  const q = useQuery({ queryKey: ["admin", "users", f], queryFn: () => api<Paged<UserRow>>(`/admin/users${toQuery({ ...f, pageSize: 15 })}`), placeholderData: keepPreviousData });
  return (
    <div>
      <PageHeader title="User Management" subtitle="View accounts, activate or deactivate access, and manage roles (Super Admin only)." />
      <form className="card-pad mb-5 grid gap-3 md:grid-cols-5" onSubmit={(e: FormEvent) => { e.preventDefault(); set({ q: keyword.trim() }); }} role="search">
        <div className="relative md:col-span-2"><Search className="absolute left-3 top-3 h-4 w-4 text-ink-soft" /><input className="input pl-9" placeholder="Name, email or department" aria-label="Search users" value={keyword} onChange={(e) => setKeyword(e.target.value)} /></div>
        <Select aria-label="Role" value={f.role} onChange={(e) => set({ role: e.target.value })}><option value="">All roles</option><option value="EMPLOYEE">Employee</option><option value="ADMIN">Admin</option><option value="SUPER_ADMIN">Super Admin</option></Select>
        <Select aria-label="Status" value={f.status} onChange={(e) => set({ status: e.target.value })}><option value="">All statuses</option><option value="active">Active</option><option value="disabled">Disabled</option></Select>
        <button className="btn-primary">Search</button>
      </form>
      {q.isLoading ? <PageLoader /> : q.isError ? <ErrorState message={errorMessage(q.error)} onRetry={() => q.refetch()} /> : q.data!.data.length === 0 ? <EmptyState title="No users found" /> : (
        <>
          <div className="card overflow-x-auto">
            <table className="table">
              <thead><tr><th>User</th><th>Role</th><th>Status</th><th className="hidden md:table-cell">Department</th><th className="hidden lg:table-cell">Reports / claims</th><th className="hidden lg:table-cell">Last sign-in</th><th /></tr></thead>
              <tbody>{q.data!.data.map((u) => (
                <tr key={u.id}>
                  <td><p className="font-medium">{u.displayName}</p><p className="text-xs text-ink-muted">{u.email}</p></td>
                  <td><RoleBadge role={u.role} /></td>
                  <td>{u.isActive ? <Badge tone="green">Active</Badge> : <Badge tone="red">Disabled</Badge>}</td>
                  <td className="hidden md:table-cell">{u.department ?? "—"}</td>
                  <td className="hidden lg:table-cell">{u._count.reports} / {u._count.claims}</td>
                  <td className="hidden lg:table-cell">{u.lastLoginAt ? timeAgo(u.lastLoginAt) : "Never"}</td>
                  <td className="text-right"><Link to={`/admin/users/${u.id}`} className="btn-ghost btn-sm text-primary"><Eye className="h-3.5 w-3.5" /> Manage</Link></td>
                </tr>
              ))}</tbody>
            </table>
          </div>
          <Pagination meta={q.data!.meta} onPage={(p) => set({ page: String(p) })} />
        </>
      )}
    </div>
  );
}

// ---------------------------------------------------------------- Screen 34 – User Details / Edit User
type UserDetail = User & { stats: { lostReports: number; foundReports: number; claims: Record<string, number>; activeSessions: number }; history: AuditEntry[] };
export function AdminUserDetailsPage() {
  const { id } = useParams();
  const { user: me } = useAuth();
  const toast = useToast();
  const qc = useQueryClient();
  const [dialog, setDialog] = useState<null | "status" | "role" | "edit" | "sessions">(null);
  const [role, setRole] = useState<Role>("EMPLOYEE");
  const [edit, setEdit] = useState({ displayName: "", department: "", phone: "" });
  const q = useQuery({ queryKey: ["admin", "user", id], queryFn: () => api<{ data: UserDetail }>(`/admin/users/${id}`).then((r) => r.data) });
  useEffect(() => { if (q.data) { setRole(q.data.role); setEdit({ displayName: q.data.displayName, department: q.data.department ?? "", phone: q.data.phone ?? "" }); } }, [q.data]);
  const ok = (m: string) => { setDialog(null); toast.success(m); void qc.invalidateQueries({ queryKey: ["admin"] }); };
  const status = useMutation({ mutationFn: (b: { isActive: boolean; reason?: string }) => api(`/admin/users/${id}/status`, { method: "PATCH", body: b }), onSuccess: (_d, v) => ok(v.isActive ? "Account activated." : "Account deactivated and signed out."), onError: (e) => toast.error(errorMessage(e)) });
  const roleM = useMutation({ mutationFn: (reason: string) => api(`/admin/users/${id}/role`, { method: "PATCH", body: { role, reason: reason || undefined } }), onSuccess: () => ok("Role updated. The user must sign in again."), onError: (e) => toast.error(errorMessage(e)) });
  const editM = useMutation({ mutationFn: () => api(`/admin/users/${id}`, { method: "PATCH", body: edit }), onSuccess: () => ok("User updated."), onError: (e) => toast.error(errorMessage(e)) });
  const sessions = useMutation({ mutationFn: () => api<{ data: { revoked: number } }>(`/admin/users/${id}/revoke-sessions`, { method: "POST" }), onSuccess: (r) => ok(`${r.data.revoked} session(s) revoked.`), onError: (e) => toast.error(errorMessage(e)) });
  if (q.isLoading) return <PageLoader />;
  if (q.isError) return <ErrorState message={errorMessage(q.error)} onRetry={() => q.refetch()} />;
  const u = q.data!;
  const self = u.id === me?.id;
  const elevated = u.role !== "EMPLOYEE";
  const canManage = !self && (!elevated || me?.role === "SUPER_ADMIN");
  return (
    <div className="mx-auto max-w-5xl">
      <PageHeader back={{ to: "/admin/users", label: "Back to users" }} title={<span className="flex flex-wrap items-center gap-3">{u.displayName} <RoleBadge role={u.role} /> {u.isActive ? <Badge tone="green">Active</Badge> : <Badge tone="red">Disabled</Badge>}</span>} subtitle={u.email}
        actions={<>
          {(canManage || self) && <button className="btn-secondary" onClick={() => setDialog("edit")}><Pencil className="h-4 w-4" /> Edit</button>}
          {canManage && <button className="btn-secondary" onClick={() => setDialog("sessions")}><LogOut className="h-4 w-4" /> Sign out sessions</button>}
          {canManage && <button className={u.isActive ? "btn-danger" : "btn-success"} onClick={() => setDialog("status")}><Power className="h-4 w-4" /> {u.isActive ? "Deactivate" : "Activate"}</button>}
        </>} />
      {self && <Alert kind="info" className="mb-4">This is your own account. Status and role changes for your own account are not allowed here.</Alert>}
      {!self && elevated && me?.role !== "SUPER_ADMIN" && <Alert kind="warning" className="mb-4">Only a Super Admin can manage administrator accounts.</Alert>}
      <div className="grid gap-6 lg:grid-cols-3">
        <section className="card-pad lg:col-span-2">
          <h2 className="section-title mb-1">Account</h2>
          <dl className="divide-y divide-slate-100">
            <DetailRow label="Department">{u.department}</DetailRow><DetailRow label="Phone">{u.phone}</DetailRow>
            <DetailRow label="Registered">{formatDateTime(u.createdAt)}</DetailRow><DetailRow label="Last sign-in">{formatDateTime(u.lastLoginAt)}</DetailRow>
            <DetailRow label="Active sessions">{u.stats.activeSessions}</DetailRow>
            <DetailRow label="Lost / found reports"><Link className="link" to={`/admin/reports/all?creatorId=${u.id}`}>{u.stats.lostReports} lost · {u.stats.foundReports} found</Link></DetailRow>
            <DetailRow label="Claims">{Object.entries(u.stats.claims).map(([s, n]) => `${claimStatusLabel[s as keyof typeof claimStatusLabel]}: ${n}`).join(" · ") || "None"}</DetailRow>
          </dl>
        </section>
        <section className="card-pad">
          <h2 className="section-title mb-1 flex items-center gap-2"><UserCog className="h-4 w-4 text-primary" /> Role</h2>
          {me?.role === "SUPER_ADMIN" && !self ? (
            <>
              <p className="mb-3 text-xs text-ink-muted">Role changes are audit-logged and sign the user out.</p>
              <Select aria-label="Role" value={role} onChange={(e) => setRole(e.target.value as Role)}><option value="EMPLOYEE">Employee</option><option value="ADMIN">Admin</option><option value="SUPER_ADMIN">Super Admin</option></Select>
              <button className="btn-primary mt-3 w-full" disabled={role === u.role} onClick={() => setDialog("role")}><ShieldCheck className="h-4 w-4" /> Change role</button>
            </>
          ) : <p className="mt-2 text-sm text-ink-muted">{roleLabel[u.role]}. {self ? "" : "Only a Super Admin can change roles."}</p>}
        </section>
      </div>
      <section className="card-pad mt-6">
        <h2 className="section-title mb-3">Recent account activity</h2>
        {u.history.length === 0 ? <p className="text-sm text-ink-muted">No activity recorded.</p> : (
          <ul className="divide-y divide-slate-100 text-sm">{u.history.map((h) => <li key={h.id} className="flex justify-between gap-3 py-2"><span>{humanize(h.action)} <span className="text-ink-muted">by {h.actor?.displayName ?? "System"}</span></span><span className="shrink-0 text-xs text-ink-muted">{formatDateTime(h.createdAt)}</span></li>)}</ul>
        )}
      </section>
      <ConfirmDialog open={dialog === "status"} onClose={() => setDialog(null)} busy={status.isPending} tone={u.isActive ? "danger" : "success"} confirmLabel={u.isActive ? "Deactivate account" : "Activate account"}
        title={u.isActive ? `Deactivate ${u.displayName}?` : `Activate ${u.displayName}?`} message={u.isActive ? "The user will be signed out immediately and won't be able to sign in. Their reports and claims are kept." : "The user will be able to sign in again."}
        reason={{ label: "Reason", required: u.isActive }} onConfirm={(reason) => status.mutate({ isActive: !u.isActive, reason: reason || undefined })} />
      <ConfirmDialog open={dialog === "role"} onClose={() => setDialog(null)} busy={roleM.isPending} confirmLabel="Change role" title={`Change role to ${roleLabel[role]}?`} message="Elevated roles can access private claim evidence and administrative actions." reason={{ label: "Reason", required: true }} onConfirm={(reason) => roleM.mutate(reason)} />
      <ConfirmDialog open={dialog === "sessions"} onClose={() => setDialog(null)} busy={sessions.isPending} tone="danger" confirmLabel="Sign out everywhere" title="Sign this user out of all sessions?" message="They will need to sign in again." onConfirm={() => sessions.mutate()} />
      <Modal open={dialog === "edit"} onClose={() => setDialog(null)} title="Edit user" footer={<><button className="btn-secondary" onClick={() => setDialog(null)}>Cancel</button><button className="btn-primary" disabled={editM.isPending || edit.displayName.trim().length < 2} onClick={() => editM.mutate()}>Save</button></>}>
        <div className="space-y-4">
          <Field label="Full name" htmlFor="u-name" required><TextInput id="u-name" value={edit.displayName} onChange={(e) => setEdit({ ...edit, displayName: e.target.value })} /></Field>
          <Field label="Department" htmlFor="u-dept"><TextInput id="u-dept" value={edit.department} onChange={(e) => setEdit({ ...edit, department: e.target.value })} /></Field>
          <Field label="Phone" htmlFor="u-phone"><TextInput id="u-phone" value={edit.phone} onChange={(e) => setEdit({ ...edit, phone: e.target.value })} /></Field>
        </div>
      </Modal>
    </div>
  );
}

// ---------------------------------------------------------------- Screens 35 & 36 – Categories / Locations
type CatalogKind = "categories" | "locations";
type CatalogItem = (Category | Location) & { building?: string | null; floor?: string | null; description?: string | null; usageCount?: number };
export function AdminCatalogPage({ kind }: { kind: CatalogKind }) {
  const toast = useToast();
  const qc = useQueryClient();
  const isCat = kind === "categories";
  const [editing, setEditing] = useState<CatalogItem | "new" | null>(null);
  const [form, setForm] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState("");
  const [toggle, setToggle] = useState<CatalogItem | null>(null);
  const [remove, setRemove] = useState<CatalogItem | null>(null);
  const q = useQuery({ queryKey: ["admin", kind], queryFn: () => api<{ data: CatalogItem[] }>(`/admin/${kind}`).then((r) => r.data) });
  const invalidate = () => { void qc.invalidateQueries({ queryKey: ["admin", kind] }); void qc.invalidateQueries({ queryKey: [kind] }); };
  const save = useMutation({
    mutationFn: () => {
      const body = isCat ? { name: form.name?.trim(), description: form.description?.trim() || null } : { name: form.name?.trim(), building: form.building?.trim() || null, floor: form.floor?.trim() || null };
      return editing === "new" ? api(`/admin/${kind}`, { method: "POST", body }) : api(`/admin/${kind}/${(editing as CatalogItem).id}`, { method: "PATCH", body });
    },
    onSuccess: () => { toast.success(editing === "new" ? "Created." : "Saved."); setEditing(null); invalidate(); },
    onError: (e) => setFormError(e instanceof ApiError && e.details ? Object.values(e.details)[0][0] : errorMessage(e)),
  });
  const active = useMutation({ mutationFn: (i: CatalogItem) => api(`/admin/${kind}/${i.id}`, { method: "PATCH", body: { isActive: !i.isActive } }), onSuccess: () => { setToggle(null); toast.success("Status updated."); invalidate(); }, onError: (e) => toast.error(errorMessage(e)) });
  const del = useMutation({ mutationFn: (i: CatalogItem) => api(`/admin/${kind}/${i.id}`, { method: "DELETE" }), onSuccess: () => { setRemove(null); toast.success("Deleted."); invalidate(); }, onError: (e) => { setRemove(null); toast.error(errorMessage(e)); } });
  const open = (i: CatalogItem | "new") => { setFormError(""); setForm(i === "new" ? {} : { name: i.name, description: i.description ?? "", building: i.building ?? "", floor: i.floor ?? "" }); setEditing(i); };
  const label = isCat ? "category" : "location";
  return (
    <div>
      <PageHeader title={isCat ? "Category Management" : "Location Management"} subtitle={`Maintain the ${label} options used by reporting forms. ${isCat ? "Categories" : "Locations"} in use can't be deleted – deactivate them instead.`}
        actions={<button className="btn-primary" onClick={() => open("new")}><Plus className="h-4 w-4" /> Add {label}</button>} />
      {q.isLoading ? <PageLoader /> : q.isError ? <ErrorState message={errorMessage(q.error)} onRetry={() => q.refetch()} /> : q.data!.length === 0 ? <EmptyState title={`No ${kind} yet`} action={<button className="btn-primary" onClick={() => open("new")}>Add {label}</button>} /> : (
        <div className="card overflow-x-auto">
          <table className="table">
            <thead><tr><th>Name</th>{isCat ? <th className="hidden md:table-cell">Description</th> : <><th>Building</th><th>Floor</th></>}<th>Reports</th><th>Status</th><th className="text-right">Actions</th></tr></thead>
            <tbody>{q.data!.map((i) => (
              <tr key={i.id} className={i.isActive ? "" : "opacity-60"}>
                <td className="font-medium">{i.name}</td>
                {isCat ? <td className="hidden max-w-sm truncate text-ink-muted md:table-cell">{i.description ?? "—"}</td> : <><td>{i.building ?? "—"}</td><td>{i.floor ?? "—"}</td></>}
                <td>{i.usageCount ?? 0}</td>
                <td>{i.isActive ? <Badge tone="green">Active</Badge> : <Badge>Inactive</Badge>}</td>
                <td className="text-right"><div className="flex justify-end gap-1">
                  <button className="btn-ghost btn-sm" onClick={() => open(i)}><Pencil className="h-3.5 w-3.5" /> Edit</button>
                  <button className="btn-ghost btn-sm" onClick={() => setToggle(i)}><Power className="h-3.5 w-3.5" /> {i.isActive ? "Deactivate" : "Activate"}</button>
                  <button className="btn-ghost btn-sm text-red-600 disabled:text-ink-soft" disabled={(i.usageCount ?? 0) > 0} title={(i.usageCount ?? 0) > 0 ? "In use – deactivate instead" : "Delete"} onClick={() => setRemove(i)}><Trash2 className="h-3.5 w-3.5" /> Delete</button>
                </div></td>
              </tr>
            ))}</tbody>
          </table>
        </div>
      )}
      <Modal open={!!editing} onClose={() => setEditing(null)} title={editing === "new" ? `Add ${label}` : `Edit ${label}`}
        footer={<><button className="btn-secondary" onClick={() => setEditing(null)}>Cancel</button><button className="btn-primary" disabled={save.isPending} onClick={() => { if ((form.name ?? "").trim().length < 2) return setFormError("Name must be at least 2 characters"); setFormError(""); save.mutate(); }}>{save.isPending ? "Saving…" : "Save"}</button></>}>
        <div className="space-y-4">
          {formError && <Alert kind="error">{formError}</Alert>}
          <Field label="Name" htmlFor="c-name" required><TextInput id="c-name" value={form.name ?? ""} maxLength={80} onChange={(e) => setForm({ ...form, name: e.target.value })} /></Field>
          {isCat ? <Field label="Description" htmlFor="c-desc"><TextArea id="c-desc" value={form.description ?? ""} maxLength={300} onChange={(e) => setForm({ ...form, description: e.target.value })} /></Field> : (
            <div className="grid grid-cols-2 gap-3">
              <Field label="Building" htmlFor="c-bld" hint="Used for 'same building' matching"><TextInput id="c-bld" value={form.building ?? ""} onChange={(e) => setForm({ ...form, building: e.target.value })} /></Field>
              <Field label="Floor" htmlFor="c-floor"><TextInput id="c-floor" value={form.floor ?? ""} onChange={(e) => setForm({ ...form, floor: e.target.value })} /></Field>
            </div>
          )}
        </div>
      </Modal>
      <ConfirmDialog open={!!toggle} onClose={() => setToggle(null)} busy={active.isPending} tone={toggle?.isActive ? "danger" : "success"} confirmLabel={toggle?.isActive ? "Deactivate" : "Activate"}
        title={`${toggle?.isActive ? "Deactivate" : "Activate"} "${toggle?.name}"?`} message={toggle?.isActive ? `It will no longer be offered on reporting forms. Existing reports keep this ${label}.` : "It will be offered on reporting forms again."} onConfirm={() => { if (toggle) active.mutate(toggle); }} />
      <ConfirmDialog open={!!remove} onClose={() => setRemove(null)} busy={del.isPending} tone="danger" confirmLabel="Delete" title={`Delete "${remove?.name}"?`} message="This permanently removes the entry. This can't be undone." onConfirm={() => { if (remove) del.mutate(remove); }} />
    </div>
  );
}

// ---------------------------------------------------------------- Screen 37 – Audit Logs
export function AdminAuditPage() {
  const [params, setParams] = useSearchParams();
  const [keyword, setKeyword] = useState(params.get("q") ?? "");
  const [detail, setDetail] = useState<AuditEntry | null>(null);
  const f = { q: params.get("q") ?? "", action: params.get("action") ?? "", targetType: params.get("targetType") ?? "", outcome: params.get("outcome") ?? "", dateFrom: params.get("dateFrom") ?? "", dateTo: params.get("dateTo") ?? "", page: Number(params.get("page") ?? 1) };
  const set = (patch: Record<string, string>) => { const n = new URLSearchParams(params); for (const [k, v] of Object.entries(patch)) { if (v) n.set(k, v); else n.delete(k); } if (!("page" in patch)) n.delete("page"); setParams(n); };
  const q = useQuery({ queryKey: ["admin", "audit", f], queryFn: () => api<Paged<AuditEntry, { actions: string[] }>>(`/admin/audit-logs${toQuery({ ...f, pageSize: 25 })}`), placeholderData: keepPreviousData });
  return (
    <div>
      <PageHeader title="Audit Logs" subtitle="Immutable record of important actions: who did what, to which record, and when." />
      <form className="card-pad mb-5 grid gap-3 md:grid-cols-3 xl:grid-cols-7" onSubmit={(e: FormEvent) => { e.preventDefault(); set({ q: keyword.trim() }); }} role="search">
        <div className="relative md:col-span-3 xl:col-span-2"><Search className="absolute left-3 top-3 h-4 w-4 text-ink-soft" /><input className="input pl-9" placeholder="Actor, action or record id" aria-label="Search audit log" value={keyword} onChange={(e) => setKeyword(e.target.value)} /></div>
        <Select aria-label="Action" value={f.action} onChange={(e) => set({ action: e.target.value })}><option value="">All actions</option>{q.data?.meta.actions.map((a) => <option key={a} value={a}>{humanize(a)}</option>)}</Select>
        <Select aria-label="Record type" value={f.targetType} onChange={(e) => set({ targetType: e.target.value })}><option value="">All records</option>{["ItemReport", "Claim", "RecoveryRecord", "ItemMatch", "User", "Category", "Location", "AppConfig"].map((t) => <option key={t}>{t}</option>)}</Select>
        <Select aria-label="Outcome" value={f.outcome} onChange={(e) => set({ outcome: e.target.value })}><option value="">Any outcome</option><option value="SUCCESS">Success</option><option value="DENIED">Denied</option><option value="FAILED">Failed</option></Select>
        <input type="date" className="input" aria-label="From date" value={f.dateFrom} onChange={(e) => set({ dateFrom: e.target.value })} />
        <input type="date" className="input" aria-label="To date" value={f.dateTo} onChange={(e) => set({ dateTo: e.target.value })} />
      </form>
      {q.isLoading ? <PageLoader /> : q.isError ? <ErrorState message={errorMessage(q.error)} onRetry={() => q.refetch()} /> : q.data!.data.length === 0 ? <EmptyState title="No audit entries match" /> : (
        <>
          <div className="card overflow-x-auto">
            <table className="table">
              <thead><tr><th>When</th><th>Actor</th><th>Action</th><th className="hidden md:table-cell">Target</th><th>Outcome</th><th /></tr></thead>
              <tbody>{q.data!.data.map((a) => (
                <tr key={a.id}>
                  <td className="whitespace-nowrap text-xs">{formatDateTime(a.createdAt)}</td>
                  <td>{a.actor?.displayName ?? <span className="text-ink-muted">System</span>}</td>
                  <td className="font-medium">{humanize(a.action)}</td>
                  <td className="hidden font-mono text-xs text-ink-muted md:table-cell">{a.targetType}{a.targetId ? ` · ${a.targetId.slice(0, 8)}…` : ""}</td>
                  <td><Badge tone={a.outcome === "SUCCESS" ? "green" : "red"}>{humanize(a.outcome)}</Badge></td>
                  <td className="text-right"><button className="btn-ghost btn-sm text-primary" onClick={() => setDetail(a)}>Details</button></td>
                </tr>
              ))}</tbody>
            </table>
          </div>
          <Pagination meta={q.data!.meta} onPage={(p) => set({ page: String(p) })} />
        </>
      )}
      <Modal open={!!detail} onClose={() => setDetail(null)} title={detail ? humanize(detail.action) : ""} description={detail ? formatDateTime(detail.createdAt) : ""} size="lg">
        {detail && (
          <div className="space-y-4 text-sm">
            <dl className="divide-y divide-slate-100">
              <DetailRow label="Actor">{detail.actor ? `${detail.actor.displayName} (${detail.actor.email ?? ""})` : "System"}</DetailRow>
              <DetailRow label="Target"><span className="font-mono text-xs">{detail.targetType} {detail.targetId}</span></DetailRow>
              <DetailRow label="Outcome">{detail.outcome}</DetailRow>
              <DetailRow label="IP address">{detail.ipAddress ?? "—"}</DetailRow>
            </dl>
            <div className="grid gap-3 md:grid-cols-2">
              <div><p className="label">Before</p><pre className="max-h-64 overflow-auto rounded-lg bg-slate-50 p-3 text-xs">{detail.before ? JSON.stringify(detail.before, null, 2) : "—"}</pre></div>
              <div><p className="label">After</p><pre className="max-h-64 overflow-auto rounded-lg bg-slate-50 p-3 text-xs">{detail.after ? JSON.stringify(detail.after, null, 2) : "—"}</pre></div>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}

// ---------------------------------------------------------------- Screen 38 – Admin Settings
type SettingsResponse = { settings: Settings; system: { aiEnabled: boolean; ai: { enabled: boolean; reachable: boolean; mode: string; model: string | null; error?: string }; officeTimezone: string; maxItemImageBytes: number; maxEvidenceBytes: number; maxItemImages: number; maxEvidenceFiles: number; sessionTtlDays: number; environment: string } };
const WEIGHT_LABELS: Record<keyof Settings["matching"]["weights"], string> = { category: "Category", name: "Item name", description: "Description", brand: "Brand", color: "Color", identifyingMarks: "Identifying marks", location: "Location", date: "Date proximity", image: "Image similarity (AI only)" };
export function AdminSettingsPage() {
  const { user } = useAuth();
  const toast = useToast();
  const qc = useQueryClient();
  const [s, setS] = useState<Settings | null>(null);
  const [refreshAfter, setRefreshAfter] = useState(true);
  const q = useQuery({ queryKey: ["admin", "settings"], queryFn: () => api<{ data: SettingsResponse }>("/admin/settings").then((r) => r.data) });
  useEffect(() => { if (q.data) setS(q.data.settings); }, [q.data]);
  const save = useMutation({
    mutationFn: async () => { await api("/admin/settings", { method: "PUT", body: s }); if (refreshAfter) await api("/admin/matches/refresh", { method: "POST" }); },
    onSuccess: () => { toast.success(refreshAfter ? "Settings saved. Matching is being recalculated." : "Settings saved."); void qc.invalidateQueries({ queryKey: ["admin"] }); },
    onError: (e) => toast.error(errorMessage(e)),
  });
  if (q.isLoading || !s) return q.isError ? <ErrorState message={errorMessage(q.error)} onRetry={() => q.refetch()} /> : <PageLoader />;
  const sys = q.data!.system;
  const editable = user?.role === "SUPER_ADMIN";
  const num = (v: string, min: number, max: number) => Math.max(min, Math.min(max, Number(v) || 0));
  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <PageHeader title="Admin Settings" subtitle="Matching engine and privacy configuration" actions={editable && <button className="btn-primary" disabled={save.isPending} onClick={() => save.mutate()}>{save.isPending ? "Saving…" : "Save Changes"}</button>} />
      {!editable && <Alert kind="info">You can view these settings. Only a Super Admin can change application-level configuration.</Alert>}
      <section className="card-pad">
        <h2 className="section-title">Matching engine</h2>
        <p className="mb-4 text-sm text-ink-muted">Weights and thresholds are tuning hypotheses (PRD §6.5). Scores indicate similarity only and never approve ownership.</p>
        <div className="grid gap-4 sm:grid-cols-3">
          <Field label="Suggestion threshold (0–100)" htmlFor="s-th" hint="Minimum score to show a match"><TextInput id="s-th" type="number" min={1} max={100} disabled={!editable} value={s.matching.threshold} onChange={(e) => setS({ ...s, matching: { ...s.matching, threshold: num(e.target.value, 1, 100) } })} /></Field>
          <Field label="Date window (days)" htmlFor="s-win" hint="Only compare reports this close in time"><TextInput id="s-win" type="number" min={1} max={365} disabled={!editable} value={s.matching.dateWindowDays} onChange={(e) => setS({ ...s, matching: { ...s.matching, dateWindowDays: num(e.target.value, 1, 365) } })} /></Field>
          <Field label="Credit for missing fields (0–1)" htmlFor="s-unk" hint="Partial credit when a field is blank"><TextInput id="s-unk" type="number" step={0.05} min={0} max={1} disabled={!editable} value={s.matching.unknownSignalCredit} onChange={(e) => setS({ ...s, matching: { ...s.matching, unknownSignalCredit: Math.max(0, Math.min(1, Number(e.target.value))) } })} /></Field>
        </div>
        <h3 className="mb-3 mt-6 text-sm font-semibold">Signal weights</h3>
        <div className="grid gap-x-6 gap-y-3 sm:grid-cols-2">
          {(Object.keys(WEIGHT_LABELS) as (keyof Settings["matching"]["weights"])[]).map((k) => (
            <label key={k} className="flex items-center gap-3 text-sm">
              <span className="w-44 shrink-0">{WEIGHT_LABELS[k]}</span>
              <input type="range" min={0} max={50} disabled={!editable} value={s.matching.weights[k]} onChange={(e) => setS({ ...s, matching: { ...s.matching, weights: { ...s.matching.weights, [k]: Number(e.target.value) } } })} className="flex-1 accent-primary" aria-label={`${WEIGHT_LABELS[k]} weight`} />
              <span className="w-8 text-right font-semibold">{s.matching.weights[k]}</span>
            </label>
          ))}
        </div>
        {editable && <label className="mt-5 flex items-center gap-2 text-sm text-ink-muted"><input type="checkbox" className="h-4 w-4 rounded" checked={refreshAfter} onChange={(e) => setRefreshAfter(e.target.checked)} /> Recalculate matches for all open reports after saving</label>}
      </section>
      <section className="card-pad">
        <h2 className="section-title">Privacy &amp; claims policy</h2>
        <p className="mb-2 text-sm text-ink-muted">Defaults for open questions OQ-04 and OQ-07 – confirm with management.</p>
        <div className="divide-y divide-slate-100">
          <Toggle id="p-marks" label="Hide identifying marks on found items" description="Other employees can't see exact marks, so genuine owners can prove ownership in their claim." checked={s.privacy.hideFoundIdentifyingMarks} disabled={!editable} onChange={(v) => setS({ ...s, privacy: { ...s.privacy, hideFoundIdentifyingMarks: v } })} />
          <Toggle id="p-self" label="Allow claiming items you reported as found" checked={s.privacy.allowSelfClaim} disabled={!editable} onChange={(v) => setS({ ...s, privacy: { ...s.privacy, allowSelfClaim: v } })} />
          <Toggle id="p-name" label="Show reporter names to other employees" checked={s.privacy.showReporterName} disabled={!editable} onChange={(v) => setS({ ...s, privacy: { ...s.privacy, showReporterName: v } })} />
        </div>
      </section>
      <section className="card-pad">
        <h2 className="section-title mb-1">System (read-only, from server environment)</h2>
        <dl className="divide-y divide-slate-100">
          <DetailRow label="AI image matching">{sys.aiEnabled ? (sys.ai.reachable ? `Enabled – ${sys.ai.model ?? "local model"}` : `Enabled – AI service unreachable, using perceptual hashing + rules${sys.ai.error ? ` (${sys.ai.error})` : ""}`) : "Disabled (AI_ENABLED=false) – rule-based matching only"}</DetailRow>
          <DetailRow label="Office timezone">{sys.officeTimezone}</DetailRow>
          <DetailRow label="Item images">Up to {sys.maxItemImages} per report, {Math.round(sys.maxItemImageBytes / 1048576)} MB each</DetailRow>
          <DetailRow label="Claim evidence">Up to {sys.maxEvidenceFiles} per claim, {Math.round(sys.maxEvidenceBytes / 1048576)} MB each</DetailRow>
          <DetailRow label="Session lifetime">{sys.sessionTtlDays} days</DetailRow>
          <DetailRow label="Environment">{sys.environment}</DetailRow>
        </dl>
      </section>
    </div>
  );
}
