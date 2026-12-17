import { Navigate, Outlet, useLocation } from "react-router-dom";
import LoadingState from "./LoadingState";
import { roleHomePath, useAuth } from "../context/AuthContext";

/**
 * Route protection (Phase 3). Frontend guard only — the backend
 * independently authorizes every API request, so this is UX, not
 * the security boundary.
 */
export function ProtectedRoute() {
  const { user, loading } = useAuth();
  const location = useLocation();

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-app-bg dark:bg-slate-950">
        <LoadingState message="Checking your session…" />
      </div>
    );
  }

  if (!user) {
    const redirect = encodeURIComponent(location.pathname);
    return <Navigate to={`/login?redirect=${redirect}`} replace />;
  }

  return <Outlet />;
}

/** Like ProtectedRoute, plus the user's role must be allowed. */
export function RoleProtectedRoute({ roles }) {
  const { user, loading } = useAuth();
  const location = useLocation();

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-app-bg dark:bg-slate-950">
        <LoadingState message="Checking your session…" />
      </div>
    );
  }

  if (!user) {
    const redirect = encodeURIComponent(location.pathname);
    return <Navigate to={`/login?redirect=${redirect}`} replace />;
  }

  if (!roles.includes(user.role)) {
    return <Navigate to={roleHomePath(user.role)} replace />;
  }

  return <Outlet />;
}
