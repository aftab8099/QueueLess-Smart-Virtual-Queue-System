import api from "./api";

/** Persistent notifications API (Phase 8) — own notifications only. */

export async function fetchNotifications({ page = 1, limit = 20, unreadOnly = false } = {}) {
  const response = await api.get("/notifications", {
    params: { page, limit, ...(unreadOnly ? { unreadOnly: true } : {}) },
  });
  return response.data.data; // { notifications, unreadCount, pagination }
}

export async function fetchUnreadCount() {
  const response = await api.get("/notifications/unread-count");
  return response.data.data.unreadCount;
}

export async function markNotificationRead(id) {
  const response = await api.patch(`/notifications/${id}/read`);
  return response.data.data; // { notification, unreadCount }
}

export async function markAllNotificationsRead() {
  const response = await api.patch("/notifications/read-all");
  return response.data.data; // { unreadCount }
}

export async function deleteNotification(id) {
  const response = await api.delete(`/notifications/${id}`);
  return response.data.data; // { unreadCount }
}
