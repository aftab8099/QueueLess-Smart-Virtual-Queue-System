import api from "./api";

/**
 * Service catalogue API calls (Phase 5). Each service includes a
 * live `queue` summary from the backend (isOpen, waitingCount,
 * nowServing, estimatedWaitForNewJoiner).
 */

export async function fetchServices() {
  const response = await api.get("/services");
  return response.data.data.services;
}

export async function fetchService(serviceId) {
  const response = await api.get(`/services/${serviceId}`);
  return response.data.data.service;
}
