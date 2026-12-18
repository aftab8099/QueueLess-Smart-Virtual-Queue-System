import { useEffect, useState } from "react";
import { Outlet, useLocation, useNavigate } from "react-router-dom";
import {
  BarChart3,
  Bell,
  History,
  Layers,
  LayoutDashboard,
  ListPlus,
  Megaphone,
  MonitorSmartphone,
  Settings,
  Ticket,
  Users,
} from "lucide-react";
import Sidebar from "../components/Sidebar";
import Header from "../components/Header";
import { roleLabel, useAuth } from "../context/AuthContext";
import { useSettings } from "../context/SettingsContext";

const VARIANTS = {
  user: {
    home: "/dashboard",
    homeLabel: "Dashboard",
    nav: [
      { to: "/dashboard", label: "Overview", icon: LayoutDashboard, end: true },
      { to: "/dashboard/services", label: "Join a Queue", icon: ListPlus },
      { to: "/dashboard/my-token", label: "My Token", icon: Ticket },
      { to: "/dashboard/history", label: "Queue History", icon: History },
      { to: "/dashboard/notifications", label: "Notifications", icon: Bell },
      { to: "/dashboard/settings", label: "Settings", icon: Settings },
    ],
  },
  admin: {
    home: "/admin",
    homeLabel: "Admin",
    nav: [
      { to: "/admin", label: "Overview", icon: LayoutDashboard, end: true },
      { to: "/admin/services", label: "Services", icon: Layers },
      { to: "/admin/counters", label: "Counters", icon: MonitorSmartphone },
      { to: "/admin/staff", label: "Staff", icon: Users },
      { to: "/admin/analytics", label: "Analytics", icon: BarChart3 },
      { to: "/admin/announcements", label: "Announcements", icon: Megaphone },
      { to: "/admin/notifications", label: "Notifications", icon: Bell },
      { to: "/admin/settings", label: "Settings", icon: Settings },
    ],
  },
  staff: {
    home: "/staff",
    homeLabel: "Staff",
    nav: [
      { to: "/staff", label: "Overview", icon: LayoutDashboard, end: true },
      { to: "/staff/notifications", label: "Notifications", icon: Bell },
    ],
  },
};

const PAGE_TITLES = {
  "/dashboard": "Overview",
  "/dashboard/services": "Join a Queue",
  "/dashboard/my-token": "My Token",
  "/dashboard/tokens": "My Tokens",
  "/dashboard/history": "Queue History",
  "/dashboard/notifications": "Notifications",
  "/dashboard/settings": "Settings",
  "/admin": "Admin Overview",
  "/admin/services": "Service Management",
  "/admin/counters": "Counter Management",
  "/admin/staff": "Staff Management",
  "/admin/analytics": "Queue Analytics",
  "/admin/announcements": "Announcements",
  "/admin/notifications": "Notifications",
  "/admin/settings": "System Settings",
  "/staff": "Staff Console",
  "/staff/notifications": "Notifications",
};

/**
 * Routes whose page actually consumes the header search via outlet
 * context. Everywhere else the search box is hidden rather than
 * shown inert (admin pages have their own search inputs).
 */
const SEARCH_PATHS = new Set([
  "/dashboard/services",
  "/dashboard/tokens",
  "/dashboard/history",
  "/staff",
]);

/**
 * Shared dashboard shell for user / admin / staff (Phase 3).
 * Identity shown in the shell is the real signed-in user from
 * AuthContext. User pages are connected to the real queue backend
 * (Phase 5); admin/staff pages are connected to real data with
 * Socket.io live updates (Phase 6).
 */
export default function DashboardLayout({ variant = "user" }) {
  const config = VARIANTS[variant];
  const location = useLocation();
  const navigate = useNavigate();
  const { user, logout } = useAuth();
  const { appName } = useSettings();
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [search, setSearch] = useState("");

  useEffect(() => {
    setSearch("");
    setMobileOpen(false);
  }, [location.pathname]);

  const profile = {
    name: user ? user.fullName : "",
    email: user ? user.email : "",
    role: user ? roleLabel(user.role) : "",
    userRole: user ? user.role : variant,
  };

  const handleLogout = async () => {
    await logout();
    navigate("/login", { replace: true });
  };

  const title = PAGE_TITLES[location.pathname] || "Dashboard";
  const breadcrumbs =
    location.pathname === config.home
      ? [{ label: appName, to: "/" }, { label: title }]
      : [
          { label: appName, to: "/" },
          { label: config.homeLabel, to: config.home },
          { label: title },
        ];

  return (
    <div className="flex min-h-screen bg-app-bg dark:bg-slate-950">
      <Sidebar
        navItems={config.nav}
        profile={profile}
        onLogout={handleLogout}
        collapsed={collapsed}
        onToggleCollapse={() => setCollapsed((v) => !v)}
        mobileOpen={mobileOpen}
        onCloseMobile={() => setMobileOpen(false)}
      />
      <div className="flex min-w-0 flex-1 flex-col">
        <Header
          title={title}
          breadcrumbs={breadcrumbs}
          profile={profile}
          onLogout={handleLogout}
          search={search}
          onSearch={setSearch}
          searchEnabled={SEARCH_PATHS.has(location.pathname)}
          onOpenMobile={() => setMobileOpen(true)}
          mobileOpen={mobileOpen}
        />
        <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-6 sm:px-6 lg:px-8">
          <Outlet context={{ search }} />
        </main>
        <footer className="px-4 pb-6 text-center text-xs text-body dark:text-slate-500 sm:px-6 lg:px-8">
          {appName} — skip the wait, own your time. Live updates via
          Socket.io; REST data remains authoritative.
        </footer>
      </div>
    </div>
  );
}
