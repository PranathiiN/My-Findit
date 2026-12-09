import { Compass, LogIn, ShieldX, TimerOff } from "lucide-react";
import { Link } from "react-router-dom";
import { useAuth } from "../../features/auth/AuthContext";

function Shell({ icon, code, title, message, children }: { icon: React.ReactNode; code?: string; title: string; message: string; children: React.ReactNode }) {
  return (
    <div className="flex min-h-[70vh] flex-col items-center justify-center px-6 text-center">
      <div className="mb-5 flex h-16 w-16 items-center justify-center rounded-2xl bg-primary-50 text-primary">{icon}</div>
      {code && <p className="text-sm font-bold tracking-widest text-primary">{code}</p>}
      <h1 className="mt-1 text-3xl">{title}</h1>
      <p className="mt-3 max-w-md text-ink-muted">{message}</p>
      <div className="mt-8 flex gap-3">{children}</div>
    </div>
  );
}

const home = (role?: string) => (role && role !== "EMPLOYEE" ? "/admin" : "/dashboard");

/** Screen 42 */
export function NotFoundPage() {
  const { user } = useAuth();
  return (
    <Shell icon={<Compass className="h-8 w-8" />} code="404" title="Page not found" message="The page you're looking for doesn't exist or may have been moved.">
      <Link to={user ? home(user.role) : "/login"} className="btn-primary">Go to {user ? "dashboard" : "sign in"}</Link>
    </Shell>
  );
}

/** Screens 5 & 43 – Access denied / Forbidden */
export function ForbiddenPage() {
  const { user } = useAuth();
  return (
    <Shell icon={<ShieldX className="h-8 w-8" />} code="403" title="Access denied" message="You don't have permission to view this area. If you believe this is a mistake, contact a FindIt administrator.">
      <Link to={home(user?.role)} className="btn-primary">Return to dashboard</Link>
    </Shell>
  );
}

/** Screen 6 (standalone route) – session expired */
export function SessionExpiredPage() {
  return (
    <div className="min-h-screen bg-canvas">
      <Shell icon={<TimerOff className="h-8 w-8" />} title="Your session has expired" message="For your security, you were signed out after a period of inactivity. Please sign in again to continue.">
        <Link to="/login" className="btn-primary"><LogIn className="h-4 w-4" /> Sign in again</Link>
      </Shell>
    </div>
  );
}
