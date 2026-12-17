import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { useToast } from "./ToastContext";
import {
  fetchCurrentUser,
  loginRequest,
  logoutRequest,
  registerRequest,
} from "../services/authService";

const AuthContext = createContext(null);

/** Home dashboard for each role. */
export function roleHomePath(role) {
  if (role === "admin") return "/admin";
  if (role === "staff") return "/staff";
  return "/dashboard";
}

export function roleLabel(role) {
  if (role === "admin") return "Administrator";
  if (role === "staff") return "Staff";
  return "Customer";
}

/**
 * Authentication provider (Phase 3).
 * Session state comes from the backend HttpOnly cookie via
 * GET /api/auth/me on mount (page-refresh persistence). No token is
 * ever stored in localStorage.
 */
export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);
  const navigate = useNavigate();
  const location = useLocation();
  const { toastError } = useToast();

  useEffect(() => {
    let cancelled = false;
    fetchCurrentUser()
      .then((currentUser) => {
        if (!cancelled) setUser(currentUser);
      })
      .catch(() => {
        if (!cancelled) setUser(null);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  // A 401 from an authenticated API mid-session (cookie expired):
  // clear state, explain, and send the user to login with a redirect
  // back. Guarded so it cannot loop on the login page itself.
  useEffect(() => {
    if (!user) return undefined;
    const onSessionExpired = () => {
      setUser(null);
      toastError("Your session has expired. Please log in again.");
      if (!location.pathname.startsWith("/login")) {
        navigate(
          `/login?redirect=${encodeURIComponent(location.pathname)}`,
          { replace: true }
        );
      }
    };
    window.addEventListener("queueless:session-expired", onSessionExpired);
    return () =>
      window.removeEventListener("queueless:session-expired", onSessionExpired);
  }, [user, location.pathname, navigate, toastError]);

  const login = useCallback(async (credentials) => {
    const loggedInUser = await loginRequest(credentials);
    setUser(loggedInUser);
    return loggedInUser;
  }, []);

  const register = useCallback(async (details) => {
    const registeredUser = await registerRequest(details);
    setUser(registeredUser);
    return registeredUser;
  }, []);

  const logout = useCallback(async () => {
    try {
      await logoutRequest();
    } finally {
      setUser(null);
    }
  }, []);

  const updateUser = useCallback((updatedUser) => {
    setUser(updatedUser);
  }, []);

  const value = useMemo(
    () => ({ user, loading, login, register, logout, updateUser }),
    [user, loading, login, register, logout, updateUser]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) throw new Error("useAuth must be used within AuthProvider");
  return context;
}
