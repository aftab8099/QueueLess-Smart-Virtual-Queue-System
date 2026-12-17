import api from "./api";

/**
 * Admin API calls (Phase 7) — dashboard stats, analytics, token
 * search, staff management, service/counter management. All data is
 * real backend/MongoDB data; errors propagate for normalizeApiError.
 */

export async function fetchDashboardStats() {
  const response = await api.get("/admin/dashboard/stats");
  return response.data.data.stats;
}

export async function fetchAnalytics({ from, to, serviceId } = {}) {
  const response = await api.get("/admin/analytics", {
    params: { from, to, ...(serviceId ? { serviceId } : {}) },
  });
  return response.data.data.analytics;
}

// --- Announcements (Phase 8) ---
export async function fetchAnnouncements(params = {}) {
  const response = await api.get("/admin/announcements", { params });
  return response.data.data; // { announcements, pagination }
}

export async function createAnnouncement(payload) {
  const response = await api.post("/admin/announcements", payload);
  return response.data; // { message, data: { announcement, delivered } }
}

export async function updateAnnouncement(id, payload) {
  const response = await api.patch(`/admin/announcements/${id}`, payload);
  return response.data;
}

export async function searchAdminTokens(params = {}) {
  const response = await api.get("/admin/tokens", { params });
  return response.data.data; // { tokens, pagination }
}

// --- Staff management ---
export async function fetchStaff(params = {}) {
  const response = await api.get("/admin/staff", { params });
  return response.data.data; // { staff, pagination }
}

export async function createStaff(payload) {
  const response = await api.post("/admin/staff", payload);
  return response.data.data.staff;
}

export async function updateStaff(staffId, payload) {
  const response = await api.patch(`/admin/staff/${staffId}`, payload);
  return response.data.data.staff;
}

export async function setStaffStatus(staffId, isActive) {
  const response = await api.patch(`/admin/staff/${staffId}/status`, {
    isActive,
  });
  return response.data.data; // { staff, unassignedFromCounter }
}

// --- Service management ---
export async function fetchAllServices() {
  const response = await api.get("/services", {
    params: { includeInactive: true },
  });
  return response.data.data.services;
}

export async function createService(payload) {
  const response = await api.post("/services", payload);
  return response.data.data.service;
}

export async function updateService(serviceId, payload) {
  const response = await api.patch(`/services/${serviceId}`, payload);
  return response.data.data.service;
}

export async function deleteService(serviceId) {
  const response = await api.delete(`/services/${serviceId}`);
  return response.data; // { message, data: { service, deactivated } }
}

// --- Counter management ---
export async function fetchCounters(params = {}) {
  const response = await api.get("/counters", { params });
  return response.data.data; // { counters, pagination }
}

export async function createCounter(payload) {
  const response = await api.post("/counters", payload);
  return response.data.data.counter;
}

export async function updateCounter(counterId, payload) {
  const response = await api.patch(`/counters/${counterId}`, payload);
  return response.data.data.counter;
}

export async function assignStaffToCounter(counterId, staffId) {
  const response = await api.patch(`/counters/${counterId}/assign-staff`, {
    staffId,
  });
  return response.data.data.counter;
}

export async function setCounterStatus(counterId, status) {
  const response = await api.patch(`/counters/${counterId}/status`, {
    status,
  });
  return response.data.data.counter;
}

export async function deleteCounter(counterId) {
  const response = await api.delete(`/counters/${counterId}`);
  return response.data; // { message, data: { counter, deactivated } }
}
