import api from "./api";

/** System settings API calls (Phase 7). */

export async function fetchPublicSettings() {
  const response = await api.get("/settings/public");
  return response.data.data.settings;
}

export async function fetchAdminSettings() {
  const response = await api.get("/admin/settings");
  return response.data.data.settings;
}

export async function updateAdminSettings(updates) {
  const response = await api.patch("/admin/settings", updates);
  return response.data.data.settings;
}
