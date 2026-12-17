import api from "./api";

/**
 * Fetch the backend health status.
 * Returns the API payload: { success, message, timestamp, database }.
 * Throws on network/server errors so callers can show an error state.
 */
export async function fetchHealthStatus() {
  const response = await api.get("/health");
  return response.data;
}
