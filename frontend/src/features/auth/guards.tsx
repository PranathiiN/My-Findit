import { Navigate, Outlet, useLocation } from "react-router-dom";
import { PageLoader } from "../../components/ui/Feedback";
import type { Role } from "../../types";
import { useAuth } from "./AuthContext";

/** Requires a signed-in user. UI guard only – the API enforces authorization independently. */
export function ProtectedRoute() {
  const { user, loading } = useAuth();
  const location = useLocation();
  if (loading) return <PageLoader label="Restoring your session…" />;
  return user ? <Outlet /> : <Navigate to="/login" replace state={{ from: location.pathname + location.search }} />;
}

export function RoleRoute({ roles }: { roles: Role[] }) {
  const { user } = useAuth();
  return user && roles.includes(user.role) ? <Outlet /> : <Navigate to="/forbidden" replace />;
}

/** Auth pages redirect signed-in users to their home. */
export function GuestRoute() {
  const { user, loading } = useAuth();
  if (loading) return <PageLoader />;
  if (user) return <Navigate to={user.role === "EMPLOYEE" ? "/dashboard" : "/admin"} replace />;
  return <Outlet />;
}
