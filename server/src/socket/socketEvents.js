/**
 * Central Socket.io event names (Phase 6).
 * Payload shape (all events):
 *   { event, action, timestamp, serviceId, counterId, token, queue,
 *     counter, stats }
 * `token` is the serialized live token (no email/password; userId is
 * stripped for shared rooms), `queue` is the public queue-status
 * summary, `stats` is the admin dashboard aggregate (admins only).
 */
const EVENTS = {
  // User events (own user:<id> room)
  QUEUE_JOINED: "queue:joined",
  QUEUE_POSITION_UPDATED: "queue:position_updated",
  QUEUE_TOKEN_CALLED: "queue:token_called",
  QUEUE_TOKEN_COMPLETED: "queue:token_completed",
  QUEUE_TOKEN_CANCELLED: "queue:token_cancelled",
  QUEUE_TOKEN_SKIPPED: "queue:token_skipped",
  QUEUE_STATUS_UPDATED: "queue:status_updated",
  QUEUE_WAIT_TIME_UPDATED: "queue:wait_time_updated",
  // Staff events (counter:<id> + staff rooms)
  COUNTER_QUEUE_UPDATED: "counter:queue_updated",
  COUNTER_TOKEN_CALLED: "counter:token_called",
  COUNTER_TOKEN_COMPLETED: "counter:token_completed",
  COUNTER_TOKEN_SKIPPED: "counter:token_skipped",
  COUNTER_STATUS_UPDATED: "counter:status_updated",
  // Admin events (admins room)
  ADMIN_DASHBOARD_UPDATED: "admin:dashboard_updated",
  ADMIN_QUEUE_UPDATED: "admin:queue_updated",
  ADMIN_COUNTER_UPDATED: "admin:counter_updated",
  ADMIN_SERVICE_UPDATED: "admin:service_updated",
  // Phase 7 management events
  SERVICE_STATUS_UPDATED: "service:status_updated",
  STAFF_ASSIGNMENT_CHANGED: "staff:assignment_changed",
  SETTINGS_UPDATED: "settings:updated",
  // Phase 8 persistent notifications (own user:<id> room)
  NOTIFICATION_NEW: "notification:new",
  // Connection lifecycle
  SOCKET_READY: "socket:ready",
  ROOM_JOIN: "room:join",
  ROOM_LEAVE: "room:leave",
};

const rooms = {
  user: (userId) => `user:${userId}`,
  service: (serviceId) => `service:${serviceId}`,
  counter: (counterId) => `counter:${counterId}`,
  admins: () => "admins",
  staff: () => "staff",
  // Non-private queue status (token numbers/counts only) for every
  // authenticated socket — powers live service-card counts.
  publicQueue: () => "queue:public",
};

module.exports = { EVENTS, rooms };
