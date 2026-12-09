import {
  Bell, ClipboardCheck, ClipboardList, FileSearch, FolderKanban, GitCompareArrows, Handshake, LayoutDashboard, ListChecks, LogOut, MapPin,
  Menu, PackagePlus, PackageSearch, ScrollText, Search, Settings, ShieldCheck, Tags, UserRound, Users, X, type LucideIcon,
} from "lucide-react";
import { useEffect, useState, type FormEvent } from "react";
import { Link, NavLink, Outlet, useLocation, useNavigate } from "react-router-dom";
import { useAuth } from "../features/auth/AuthContext";
import { SessionExpiredDialog } from "../features/auth/SessionExpiredDialog";
import { useUnreadCount } from "../hooks/queries";
import { isAdminRole, roleLabel } from "../utils/format";
import { Logo } from "./Logo";

type NavItem = { to: string; label: string; icon: LucideIcon; end?: boolean };

const employeeNav: NavItem[] = [
  { to: "/dashboard", label: "Dashboard", icon: LayoutDashboard },
  { to: "/report/lost", label: "Report Lost", icon: FileSearch },
  { to: "/report/found", label: "Report Found", icon: PackagePlus },
  { to: "/browse", label: "Browse Items", icon: PackageSearch },
  { to: "/matches", label: "Potential Matches", icon: GitCompareArrows },
  { to: "/my-reports", label: "My Reports", icon: ClipboardList },
  { to: "/claims", label: "My Claims", icon: ClipboardCheck },
  { to: "/notifications", label: "Notifications", icon: Bell },
  { to: "/settings", label: "Settings", icon: Settings },
];

const adminNav: NavItem[] = [
  { to: "/admin", label: "Admin Dashboard", icon: ShieldCheck, end: true },
  { to: "/admin/reports/lost", label: "Lost Reports", icon: FileSearch },
  { to: "/admin/reports/found", label: "Found Reports", icon: FolderKanban },
  { to: "/admin/matches", label: "Matches", icon: GitCompareArrows },
  { to: "/admin/claims", label: "Claims Review", icon: ListChecks },
  { to: "/admin/recovery", label: "Handover / Recovery", icon: Handshake },
  { to: "/admin/users", label: "Users", icon: Users },
  { to: "/admin/categories", label: "Categories", icon: Tags },
  { to: "/admin/locations", label: "Locations", icon: MapPin },
  { to: "/admin/audit-logs", label: "Audit Logs", icon: ScrollText },
  { to: "/admin/settings", label: "Admin Settings", icon: Settings },
];

function NavSection({ title, items, onNavigate, badge }: { title?: string; items: NavItem[]; onNavigate: () => void; badge?: Record<string, number | undefined> }) {
  return (
    <div>
      {title && <p className="mb-2 mt-6 px-3 text-[11px] font-semibold uppercase tracking-wider text-slate-400">{title}</p>}
      <ul className="space-y-0.5">
        {items.map(({ to, label, icon: Icon, end }) => (
          <li key={to}>
            <NavLink to={to} end={end} onClick={onNavigate}
              className={({ isActive }) => `flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition-colors ${isActive ? "bg-primary text-white shadow-sm" : "text-slate-300 hover:bg-white/10 hover:text-white"}`}>
              <Icon className="h-[18px] w-[18px] shrink-0" />
              <span className="flex-1">{label}</span>
              {badge?.[to] ? <span className="rounded-full bg-red-500 px-1.5 text-[11px] font-bold text-white">{badge[to]}</span> : null}
            </NavLink>
          </li>
        ))}
      </ul>
    </div>
  );
}

export function AppLayout() {
  const { user, logout } = useAuth();
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState("");
  const navigate = useNavigate();
  const location = useLocation();
  const { data: unread } = useUnreadCount();
  const admin = isAdminRole(user?.role);
  useEffect(() => setOpen(false), [location.pathname]);

  const initials = (user?.displayName ?? "?").split(/\s+/).map((p) => p[0]).slice(0, 2).join("").toUpperCase();
  function submitSearch(e: FormEvent) {
    e.preventDefault();
    navigate(`${admin && location.pathname.startsWith("/admin") ? "/admin/reports/all" : "/browse"}?q=${encodeURIComponent(search.trim())}`);
  }

  const sidebar = (
    <div className="flex h-full flex-col bg-navy px-4 py-5 text-white">
      <div className="flex items-center justify-between px-2">
        <Link to={admin ? "/admin" : "/dashboard"} aria-label="FindIt home"><Logo dark /></Link>
        <button className="btn-icon text-slate-300 hover:bg-white/10 lg:hidden" onClick={() => setOpen(false)} aria-label="Close menu"><X className="h-5 w-5" /></button>
      </div>
      <nav className="mt-6 flex-1 overflow-y-auto pr-1" aria-label="Main navigation">
        <NavSection items={employeeNav} onNavigate={() => setOpen(false)} badge={{ "/notifications": unread }} />
        {admin && <NavSection title="Administration" items={adminNav} onNavigate={() => setOpen(false)} />}
      </nav>
      <div className="mt-4 border-t border-white/10 pt-4">
        <Link to="/profile" className="flex items-center gap-3 rounded-lg px-2 py-2 hover:bg-white/10">
          <span className="flex h-9 w-9 items-center justify-center rounded-full bg-primary text-sm font-bold">{initials}</span>
          <span className="min-w-0 flex-1"><span className="block truncate text-sm font-semibold">{user?.displayName}</span><span className="block text-xs text-slate-400">{user && roleLabel[user.role]}</span></span>
        </Link>
        <button className="mt-1 flex w-full items-center gap-3 rounded-lg px-3 py-2 text-sm text-slate-300 hover:bg-white/10 hover:text-white" onClick={async () => { await logout(); navigate("/login"); }}>
          <LogOut className="h-[18px] w-[18px]" /> Sign out
        </button>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen lg:pl-64">
      <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:left-2 focus:top-2 focus:z-[70] focus:rounded focus:bg-white focus:px-3 focus:py-2">Skip to content</a>
      <aside className="fixed inset-y-0 left-0 z-40 hidden w-64 lg:block">{sidebar}</aside>
      {open && (
        <div className="fixed inset-0 z-50 lg:hidden">
          <div className="absolute inset-0 bg-navy/50" onClick={() => setOpen(false)} aria-hidden />
          <aside className="absolute inset-y-0 left-0 w-72 max-w-[85vw] shadow-pop">{sidebar}</aside>
        </div>
      )}
      <header className="sticky top-0 z-30 flex h-16 items-center gap-3 border-b border-slate-200 bg-white/90 px-4 backdrop-blur sm:px-6">
        <button className="btn-icon lg:hidden" onClick={() => setOpen(true)} aria-label="Open menu"><Menu className="h-5 w-5" /></button>
        <form onSubmit={submitSearch} className="relative max-w-md flex-1" role="search">
          <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-ink-soft" />
          <input className="input rounded-full border-slate-200 bg-slate-50 py-2 pl-9" placeholder="Search items…" aria-label="Search items" value={search} onChange={(e) => setSearch(e.target.value)} />
        </form>
        <div className="ml-auto flex items-center gap-1">
          <Link to="/notifications" className="btn-icon relative" aria-label={`Notifications${unread ? ` (${unread} unread)` : ""}`}>
            <Bell className="h-5 w-5" />
            {!!unread && <span className="absolute right-1 top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-red-500 px-1 text-[10px] font-bold text-white">{unread > 99 ? "99+" : unread}</span>}
          </Link>
          <Link to="/profile" className="ml-1 flex items-center gap-2 rounded-full py-1 pl-1 pr-3 hover:bg-slate-100" aria-label="Your profile">
            <span className="flex h-8 w-8 items-center justify-center rounded-full bg-primary text-xs font-bold text-white">{initials}</span>
            <span className="hidden text-sm font-medium sm:block">{user?.displayName.split(" ")[0]}</span>
          </Link>
        </div>
      </header>
      <main id="main" className="mx-auto max-w-7xl px-4 py-6 sm:px-6 lg:px-8 lg:py-8">
        <Outlet />
      </main>
      <SessionExpiredDialog />
    </div>
  );
}
