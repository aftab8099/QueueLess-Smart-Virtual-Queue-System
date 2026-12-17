import { Suspense, lazy } from "react";
import { Route, Routes } from "react-router-dom";
import LoadingState from "../components/LoadingState";
import { RoleProtectedRoute } from "../components/ProtectedRoute";
import AppLayout from "../layouts/AppLayout";
import AuthLayout from "../layouts/AuthLayout";
import DashboardLayout from "../layouts/DashboardLayout";
import LandingPage from "../pages/LandingPage";
import LoginPage from "../pages/LoginPage";
import RegisterPage from "../pages/RegisterPage";
import ForgotPasswordPage from "../pages/ForgotPasswordPage";
import DashboardPage from "../pages/dashboard/DashboardPage";
import ServicesPage from "../pages/dashboard/ServicesPage";
import MyTokenPage from "../pages/dashboard/MyTokenPage";
import TokensPage from "../pages/dashboard/TokensPage";
import HistoryPage from "../pages/dashboard/HistoryPage";
import NotificationsPage from "../pages/dashboard/NotificationsPage";
import SettingsPage from "../pages/dashboard/SettingsPage";
// Lazy-loaded so Recharts only downloads on admin chart routes.
const AdminPage = lazy(() => import("../pages/AdminPage"));
const AdminAnalyticsPage = lazy(() => import("../pages/admin/AdminAnalyticsPage"));
// Phase 9: admin/staff screens are lazy chunks so customers never
// download management code they cannot open.
const AdminServicesPage = lazy(() => import("../pages/admin/AdminServicesPage"));
const AdminCountersPage = lazy(() => import("../pages/admin/AdminCountersPage"));
const AdminStaffPage = lazy(() => import("../pages/admin/AdminStaffPage"));
const AdminSettingsPage = lazy(() => import("../pages/admin/AdminSettingsPage"));
const AdminAnnouncementsPage = lazy(() => import("../pages/admin/AdminAnnouncementsPage"));
const StaffPage = lazy(() => import("../pages/StaffPage"));

function lazyPage(Page, message) {
  return (
    <Suspense fallback={<LoadingState message={message} />}>
      <Page />
    </Suspense>
  );
}
import NotFoundPage from "../pages/NotFoundPage";

/**
 * Central route definitions (Phase 3).
 * Dashboard pages require a signed-in "user", /admin requires the
 * "admin" role and /staff requires the "staff" role. The backend
 * authorizes every API call independently — these guards are UX.
 */
export default function AppRoutes() {
  return (
    <Routes>
      <Route element={<AppLayout />}>
        <Route index element={<LandingPage />} />
        <Route path="*" element={<NotFoundPage />} />
      </Route>

      <Route element={<AuthLayout />}>
        <Route path="/login" element={<LoginPage />} />
        <Route path="/register" element={<RegisterPage />} />
        <Route path="/forgot-password" element={<ForgotPasswordPage />} />
      </Route>

      <Route element={<RoleProtectedRoute roles={["user"]} />}>
        <Route element={<DashboardLayout variant="user" />}>
          <Route path="/dashboard" element={<DashboardPage />} />
          <Route path="/dashboard/services" element={<ServicesPage />} />
          <Route path="/dashboard/my-token" element={<MyTokenPage />} />
          <Route path="/dashboard/tokens" element={<TokensPage />} />
          <Route path="/dashboard/history" element={<HistoryPage />} />
          <Route path="/dashboard/notifications" element={<NotificationsPage />} />
          <Route path="/dashboard/settings" element={<SettingsPage />} />
        </Route>
      </Route>

      <Route element={<RoleProtectedRoute roles={["admin"]} />}>
        <Route element={<DashboardLayout variant="admin" />}>
          <Route
            path="/admin"
            element={
              <Suspense fallback={<LoadingState message="Loading admin dashboard…" />}>
                <AdminPage />
              </Suspense>
            }
          />
          <Route path="/admin/services" element={lazyPage(AdminServicesPage, "Loading services…")} />
          <Route path="/admin/counters" element={lazyPage(AdminCountersPage, "Loading counters…")} />
          <Route path="/admin/staff" element={lazyPage(AdminStaffPage, "Loading staff…")} />
          <Route
            path="/admin/analytics"
            element={
              <Suspense fallback={<LoadingState message="Loading analytics…" />}>
                <AdminAnalyticsPage />
              </Suspense>
            }
          />
          <Route path="/admin/announcements" element={lazyPage(AdminAnnouncementsPage, "Loading announcements…")} />
          <Route path="/admin/notifications" element={<NotificationsPage />} />
          <Route path="/admin/settings" element={lazyPage(AdminSettingsPage, "Loading settings…")} />
        </Route>
      </Route>

      <Route element={<RoleProtectedRoute roles={["staff"]} />}>
        <Route element={<DashboardLayout variant="staff" />}>
          <Route path="/staff" element={lazyPage(StaffPage, "Loading staff console…")} />
          <Route path="/staff/notifications" element={<NotificationsPage />} />
        </Route>
      </Route>
    </Routes>
  );
}
