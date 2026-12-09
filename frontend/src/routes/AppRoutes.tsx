import { Navigate, Route, Routes } from "react-router-dom";
import { AppLayout } from "../layouts/AppLayout";
import { AuthLayout } from "../layouts/AuthLayout";
import { GuestRoute, ProtectedRoute, RoleRoute } from "../features/auth/guards";
import { ForgotPasswordPage, LoginPage, RegisterPage, ResetPasswordPage } from "../pages/auth/AuthPages";
import { ForbiddenPage, NotFoundPage, SessionExpiredPage } from "../pages/system/SystemPages";
import { DashboardPage } from "../pages/employee/DashboardPage";
import { ReportFormPage } from "../pages/employee/ReportFormPage";
import { BrowsePage } from "../pages/employee/BrowsePage";
import { ItemDetailsPage } from "../pages/employee/ItemDetailsPage";
import { MatchDetailsPage, MatchesPage } from "../pages/employee/MatchPages";
import { MyReportsPage } from "../pages/employee/MyReportsPage";
import { ClaimDetailsPage, ClaimFormPage, MyClaimsPage } from "../pages/employee/ClaimPages";
import { AccountSettingsPage, NotificationsPage, ProfilePage, RecoveryDetailsPage } from "../pages/employee/AccountPages";
import { AdminDashboardPage } from "../pages/admin/AdminDashboardPage";
import { AdminReportDetailsPage, AdminReportsPage } from "../pages/admin/AdminReportPages";
import { AdminClaimReviewPage, AdminClaimsPage, AdminMatchesPage, AdminRecoveryPage } from "../pages/admin/AdminWorkflowPages";
import { AdminAuditPage, AdminCatalogPage, AdminSettingsPage, AdminUserDetailsPage, AdminUsersPage } from "../pages/admin/AdminManagementPages";
import { useAuth } from "../features/auth/AuthContext";

function Home() {
  const { user } = useAuth();
  return <Navigate to={user && user.role !== "EMPLOYEE" ? "/admin" : "/dashboard"} replace />;
}

export function AppRoutes() {
  return (
    <Routes>
      <Route element={<GuestRoute />}>
        <Route element={<AuthLayout />}>
          <Route path="/login" element={<LoginPage />} />
          <Route path="/register" element={<RegisterPage />} />
          <Route path="/forgot-password" element={<ForgotPasswordPage />} />
          <Route path="/reset-password" element={<ResetPasswordPage />} />
        </Route>
      </Route>
      <Route path="/session-expired" element={<SessionExpiredPage />} />

      <Route element={<ProtectedRoute />}>
        <Route element={<AppLayout />}>
          <Route path="/" element={<Home />} />
          <Route path="/dashboard" element={<DashboardPage />} />
          <Route path="/report/lost" element={<ReportFormPage key="lost" type="LOST" />} />
          <Route path="/report/found" element={<ReportFormPage key="found" type="FOUND" />} />
          <Route path="/browse" element={<BrowsePage />} />
          <Route path="/items/:id" element={<ItemDetailsPage />} />
          <Route path="/items/:id/edit" element={<ReportFormPage />} />
          <Route path="/items/:id/claim" element={<ClaimFormPage />} />
          <Route path="/matches" element={<MatchesPage />} />
          <Route path="/matches/:id" element={<MatchDetailsPage />} />
          <Route path="/my-reports" element={<MyReportsPage />} />
          <Route path="/claims" element={<MyClaimsPage />} />
          <Route path="/claims/:id" element={<ClaimDetailsPage />} />
          <Route path="/recoveries/:id" element={<RecoveryDetailsPage />} />
          <Route path="/notifications" element={<NotificationsPage />} />
          <Route path="/profile" element={<ProfilePage />} />
          <Route path="/settings" element={<AccountSettingsPage />} />
          <Route path="/forbidden" element={<ForbiddenPage />} />
          <Route path="/access-denied" element={<ForbiddenPage />} />

          <Route element={<RoleRoute roles={["ADMIN", "SUPER_ADMIN"]} />}>
            <Route path="/admin" element={<AdminDashboardPage />} />
            <Route path="/admin/reports" element={<Navigate to="/admin/reports/all" replace />} />
            <Route path="/admin/reports/manage/:id" element={<AdminReportDetailsPage />} />
            <Route path="/admin/reports/:kind" element={<AdminReportsPage />} />
            <Route path="/admin/matches" element={<AdminMatchesPage />} />
            <Route path="/admin/matches/:id" element={<MatchDetailsPage adminView />} />
            <Route path="/admin/claims" element={<AdminClaimsPage />} />
            <Route path="/admin/claims/:id" element={<AdminClaimReviewPage />} />
            <Route path="/admin/recovery" element={<AdminRecoveryPage />} />
            <Route path="/admin/recovery/:id" element={<RecoveryDetailsPage adminView />} />
            <Route path="/admin/users" element={<AdminUsersPage />} />
            <Route path="/admin/users/:id" element={<AdminUserDetailsPage />} />
            <Route path="/admin/categories" element={<AdminCatalogPage key="categories" kind="categories" />} />
            <Route path="/admin/locations" element={<AdminCatalogPage key="locations" kind="locations" />} />
            <Route path="/admin/audit-logs" element={<AdminAuditPage />} />
            <Route path="/admin/settings" element={<AdminSettingsPage />} />
          </Route>
          <Route path="*" element={<NotFoundPage />} />
        </Route>
      </Route>
    </Routes>
  );
}
