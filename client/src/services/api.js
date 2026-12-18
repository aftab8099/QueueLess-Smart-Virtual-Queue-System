import axios from "axios";

/**
 * Shared Axios instance for all QueueLess API requests.
 * The base URL comes from the VITE_API_URL environment variable so
 * environments (local, staging, production) can point at different
 * backends without code changes. No secrets belong in frontend code.
 */
const api = axios.create({
  baseURL: import.meta.env.VITE_API_URL || "http://localhost:5000/api",
  headers: {
    "Content-Type": "application/json",
  },
  timeout: 10000,
  // Send/receive the HttpOnly auth cookie (Phase 3).
  withCredentials: true,
});

/**
 * Session-expiry handling (Phase 5): a 401 from an authenticated API
 * (not the /auth/me probe or login/register/logout) means the cookie
 * session ended. AuthContext listens for this event, clears the user,
 * toasts and redirects to login. Public endpoints never trigger it.
 */
const AUTH_EXEMPT = [
  "/auth/me",
  "/auth/login",
  "/auth/register",
  "/auth/logout",
  "/users/change-password",
];
api.interceptors.response.use(
  (response) => response,
  (error) => {
    const url = (error.config && error.config.url) || "";
    if (
      error.response &&
      error.response.status === 401 &&
      !AUTH_EXEMPT.some((path) => url.includes(path))
    ) {
      window.dispatchEvent(new CustomEvent("queueless:session-expired"));
    }
    return Promise.reject(error);
  }
);

/** Consistent error shape for UI code: { message, status, errors, data }. */
export function normalizeApiError(error, fallback = "Something went wrong. Please try again.") {
  const data = error && error.response ? error.response.data : null;
  if (data && data.message) {
    return {
      message: data.message,
      status: error.response.status,
      errors: Array.isArray(data.errors) ? data.errors : [],
      data: data.data || null,
    };
  }
  if (error && error.code === "ERR_NETWORK") {
    return {
      message: "Cannot reach the server. Please check your connection and try again.",
      status: 0,
      errors: [],
      data: null,
    };
  }
  return { message: fallback, status: 0, errors: [], data: null };
}

export default api;
