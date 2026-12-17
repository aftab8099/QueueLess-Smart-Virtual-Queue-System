import { Outlet } from "react-router-dom";

/**
 * Public shell. The landing page renders its own navbar and footer;
 * auth pages use AuthLayout and dashboards use DashboardLayout.
 */
export default function AppLayout() {
  return (
    <div className="min-h-screen bg-app-bg text-heading dark:bg-slate-950 dark:text-slate-100">
      <Outlet />
    </div>
  );
}
