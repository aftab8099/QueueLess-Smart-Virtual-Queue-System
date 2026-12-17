import api from "./api";

/**
 * Queue API calls (Phase 5) — all data is real backend/MongoDB data.
 * Errors propagate as Axios errors; use normalizeApiError from
 * services/api.js for a consistent { message, status, errors, data }.
 */

export async function fetchMyStats() {
  const response = await api.get("/queue/my-stats");
  return response.data.data;
}

export async function fetchMyActiveTokens() {
  const response = await api.get("/queue/my-token");
  return response.data.data; // { token, activeCount, activeTokens }
}

export async function joinQueue(serviceId) {
  const response = await api.post("/queue/join", { serviceId });
  return response.data.data.token;
}

export async function cancelToken(tokenId) {
  const response = await api.patch(`/queue/${tokenId}/cancel`);
  return response.data.data; // { token, queue }
}

export async function fetchMyHistory({ page = 1, limit = 10, status = "all" } = {}) {
  const response = await api.get("/queue/my-history", {
    params: { page, limit, status },
  });
  return response.data.data; // { tokens, pagination }
}

export async function fetchQueueStatus(serviceId) {
  const response = await api.get(`/queue/status/${serviceId}`);
  return response.data.data.queue;
}

/** Admin dashboard aggregates (Phase 6). */
export async function fetchAdminStats() {
  const response = await api.get("/queue/admin-stats");
  return response.data.data.stats;
}

/** Staff assigned-counter queue (Phase 6). */
export async function fetchCounterQueue(counterId) {
  const response = await api.get("/queue/counter-queue", {
    params: counterId ? { counterId } : {},
  });
  return response.data.data;
}

export async function callToken(tokenId, counterId) {
  const response = await api.post(`/queue/${tokenId}/call`, { counterId });
  return response.data.data;
}

export async function completeToken(tokenId) {
  const response = await api.post(`/queue/${tokenId}/complete`);
  return response.data.data;
}

export async function skipToken(tokenId) {
  const response = await api.post(`/queue/${tokenId}/skip`);
  return response.data.data;
}

export async function pauseCounter(counterId) {
  const response = await api.patch(`/queue/counters/${counterId}/pause`);
  return response.data.data.counter;
}

export async function resumeCounter(counterId) {
  const response = await api.patch(`/queue/counters/${counterId}/resume`);
  return response.data.data.counter;
}

/** QR verification (Phase 8) — staff/admin, server-side check. */
export async function verifyQrCode(payload) {
  const response = await api.post("/queue/verify-qr", { payload });
  return response.data.data; // { valid, alreadyVerified, token, ... }
}
