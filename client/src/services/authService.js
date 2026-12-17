import api from "./api";

/**
 * Authentication API calls (Phase 3).
 * The JWT lives in an HttpOnly cookie set by the backend; Axios sends
 * it automatically because the shared instance uses withCredentials.
 */

export async function registerRequest({ fullName, email, password }) {
  const response = await api.post("/auth/register", { fullName, email, password });
  return response.data.user;
}

export async function loginRequest({ email, password, rememberMe }) {
  const response = await api.post("/auth/login", { email, password, rememberMe });
  return response.data.user;
}

export async function logoutRequest() {
  await api.post("/auth/logout");
}

export async function fetchCurrentUser() {
  const response = await api.get("/auth/me");
  return response.data.user;
}

export async function updateProfileRequest({ fullName, avatar }) {
  const payload = {};
  if (fullName !== undefined) payload.fullName = fullName;
  if (avatar !== undefined) payload.avatar = avatar;
  const response = await api.patch("/users/profile", payload);
  return response.data.user;
}

/** Extract a safe, user-facing message from an API error. */
export function authErrorMessage(error, fallback = "Something went wrong. Please try again.") {
  if (error && error.response && error.response.data && error.response.data.message) {
    return error.response.data.message;
  }
  if (error && error.code === "ERR_NETWORK") {
    return "Cannot reach the server. Please check your connection and try again.";
  }
  return fallback;
}

/** Field-level validation errors from the backend, keyed by field. */
export function authFieldErrors(error) {
  const list =
    error && error.response && error.response.data && error.response.data.errors;
  if (!Array.isArray(list)) return {};
  return Object.fromEntries(list.map((item) => [item.field, item.message]));
}
