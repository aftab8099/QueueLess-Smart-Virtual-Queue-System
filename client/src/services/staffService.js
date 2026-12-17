import api from "./api";

/**
 * Staff API calls (Phase 7). The assigned counter is resolved by
 * the backend from the signed-in staff account — no counter id is
 * ever sent for my-counter/my-queue/call-next.
 */

export async function fetchMyCounter() {
  const response = await api.get("/staff/my-counter");
  return response.data.data;
}

export async function fetchMyQueue() {
  const response = await api.get("/staff/my-queue");
  return response.data.data;
}

export async function callNextToken() {
  const response = await api.post("/staff/call-next");
  return response.data.data; // { token, queue }
}
