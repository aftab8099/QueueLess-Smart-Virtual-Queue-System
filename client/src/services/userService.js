import api from "./api";

/** Own-profile API calls (Phase 5). The backend identifies the user
 * from the HttpOnly cookie — no user id is ever sent by the client. */

export async function fetchProfile() {
  const response = await api.get("/users/profile");
  return response.data.user;
}

export async function updateProfile({ fullName, avatar, notificationPreferences }) {
  const payload = {};
  if (fullName !== undefined) payload.fullName = fullName;
  if (avatar !== undefined) payload.avatar = avatar;
  if (notificationPreferences !== undefined) {
    payload.notificationPreferences = notificationPreferences;
  }
  const response = await api.patch("/users/profile", payload);
  return response.data.user;
}

/**
 * Change own password. Backend: PATCH /api/users/change-password
 * { currentPassword, newPassword }. Errors propagate; a 404 means
 * the endpoint is not deployed yet and the UI must say so honestly.
 */
export async function changePassword({ currentPassword, newPassword }) {
  const response = await api.patch("/users/change-password", {
    currentPassword,
    newPassword,
  });
  return response.data;
}
