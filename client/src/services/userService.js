import api from "./api";

/** Own-profile API calls (Phase 5). The backend identifies the user
 * from the HttpOnly cookie — no user id is ever sent by the client. */

export async function fetchProfile() {
  const response = await api.get("/users/profile");
  return response.data.user;
}

export async function updateProfile({ fullName, avatar }) {
  const payload = {};
  if (fullName !== undefined) payload.fullName = fullName;
  if (avatar !== undefined) payload.avatar = avatar;
  const response = await api.patch("/users/profile", payload);
  return response.data.user;
}
