const Notification = require("../models/Notification");
const Token = require("../models/Token");
const Service = require("../models/Service");
const Counter = require("../models/Counter");
const User = require("../models/User");
const ApiError = require("../utils/ApiError");
const { EVENTS, rooms } = require("../socket/socketEvents");
const realtime = require("./realtimeService");
const { sendQueueEmail } = require("./emailService");

/**
 * Persistent notifications (Phase 8).
 *
 * Every lifecycle hook runs AFTER the MongoDB queue operation has
 * succeeded and is wrapped so a notification/email failure can
 * never break the queue operation. dedupeKey (unique sparse index)
 * makes each event idempotent — repeated processing creates no
 * duplicates, and email is sent only when the notification was
 * newly created. Live delivery uses the existing authenticated
 * user:<id> socket room; the database remains the source of truth.
 */

async function unreadCountFor(userId) {
  return Notification.countDocuments({ user: userId, isRead: false });
}

async function emitNotification(notification) {
  const io = realtime.getIO();
  if (!io) return;
  try {
    const unreadCount = await unreadCountFor(notification.user);
    io.to(rooms.user(notification.user.toString())).emit(
      EVENTS.NOTIFICATION_NEW,
      {
        event: EVENTS.NOTIFICATION_NEW,
        timestamp: new Date().toISOString(),
        notification: notification.toSafeJSON(),
        unreadCount,
      }
    );
  } catch (error) {
    console.error("[QueueLess] notification emit failed:", error.message);
  }
}

/**
 * Create one notification (deduped). Returns { notification,
 * created } — created=false when the dedupeKey already existed.
 */
async function createNotification({
  user,
  title,
  message,
  type = "system",
  relatedToken = null,
  relatedAnnouncement = null,
  dedupeKey,
}) {
  try {
    const notification = await Notification.create({
      user,
      title,
      message,
      type,
      relatedToken,
      relatedAnnouncement,
      ...(dedupeKey ? { dedupeKey } : {}),
    });
    await emitNotification(notification);
    return { notification, created: true };
  } catch (error) {
    if (error.code === 11000 && dedupeKey) {
      const existing = await Notification.findOne({ dedupeKey });
      return { notification: existing, created: false };
    }
    console.error("[QueueLess] notification create failed:", error.message);
    return { notification: null, created: false };
  }
}

async function serviceAndCounterNames(token) {
  const [service, counter] = await Promise.all([
    Service.findById(token.service).select("name"),
    token.counter ? Counter.findById(token.counter).select("name") : null,
  ]);
  return {
    serviceName: service ? service.name : "your service",
    counterName: counter ? counter.name : null,
  };
}

const TOKEN_EVENT_COPY = {
  joined: {
    type: "queue_joined",
    title: (t) => `Token ${t.tokenNumber} confirmed`,
    message: (t, s) =>
      `You joined the ${s} queue with token ${t.tokenNumber}. Track your position live and show your QR code at the counter.`,
    email: "joined",
  },
  called: {
    type: "token_called",
    title: (t) => `Token ${t.tokenNumber} called`,
    message: (t, s, c) =>
      `Your token ${t.tokenNumber} for ${s} has been called${c ? ` at ${c}` : ""}. Please proceed to the counter.`,
    email: "called",
  },
  completed: {
    type: "token_completed",
    title: (t) => `Token ${t.tokenNumber} completed`,
    message: (t, s) =>
      `Your ${s} service for token ${t.tokenNumber} is complete. Thank you for using QueueLess.`,
    email: "completed",
  },
  cancelled: {
    type: "token_cancelled",
    title: (t) => `Token ${t.tokenNumber} cancelled`,
    message: (t, s) =>
      `Your token ${t.tokenNumber} for ${s} has been cancelled. You can join the queue again anytime.`,
  },
  skipped: {
    type: "token_skipped",
    title: (t) => `Token ${t.tokenNumber} skipped`,
    message: (t, s) =>
      `Your token ${t.tokenNumber} for ${s} was skipped. Please join the queue again if you still need service.`,
  },
};

/** Notify the token owner about a lifecycle event (+ optional email). */
async function notifyTokenEvent(action, token) {
  try {
    const copy = TOKEN_EVENT_COPY[action];
    if (!copy || !token) return;
    const { serviceName, counterName } = await serviceAndCounterNames(token);
    const { created } = await createNotification({
      user: token.user,
      title: copy.title(token),
      message: copy.message(token, serviceName, counterName),
      type: copy.type,
      relatedToken: token._id,
      dedupeKey: `token:${token._id}:${action}`,
    });
    if (created && copy.email) {
      const owner = await User.findById(token.user).select(
        "fullName email notificationPreferences"
      );
      // Honour the user's email preference (default on).
      if (owner?.notificationPreferences?.emailNotifications === false) return;
      // Fire-and-forget: email failure never affects the queue.
      sendQueueEmail({
        event: copy.email,
        user: owner,
        token,
        serviceName,
        counterName,
      }).catch(() => {});
    }
  } catch (error) {
    console.error("[QueueLess] token notification failed:", error.message);
  }
}

/**
 * "You are next / almost your turn" milestones. Only waiting users
 * with peopleAhead <= 1 are notified, deduped per token + level,
 * so the bell never spams on every position change.
 */
async function notifyPositionMilestones(serviceId, queueDate) {
  try {
    const [waiting, servingCount] = await Promise.all([
      Token.find({ service: serviceId, queueDate, status: "waiting" })
        .sort({ sequenceNumber: 1 })
        .limit(3),
      Token.countDocuments({ service: serviceId, queueDate, status: "serving" }),
    ]);
    const candidates = waiting.filter(
      (token, index) => index + servingCount <= 1
    );
    const owners = candidates.length
      ? await User.find({ _id: { $in: candidates.map((t) => t.user) } }).select(
          "notificationPreferences"
        )
      : [];
    const optedOut = new Set(
      owners
        .filter(
          (u) =>
            u.notificationPreferences?.positionUpdateNotifications === false
        )
        .map((u) => u._id.toString())
    );
    for (const [index, token] of waiting.entries()) {
      const peopleAhead = index + servingCount;
      if (peopleAhead > 1) continue;
      // Honour the position-updates preference (default on). No
      // notification is created, so re-enabling later can still
      // deliver a future milestone (dedupe key not consumed).
      if (optedOut.has(token.user.toString())) continue;
      await createNotification({
        user: token.user,
        title:
          peopleAhead === 0
            ? `You are next (${token.tokenNumber})`
            : `Almost your turn (${token.tokenNumber})`,
        message:
          peopleAhead === 0
            ? `Token ${token.tokenNumber} is next in line. Please stay nearby and keep your QR code ready.`
            : `Only 1 person is ahead of token ${token.tokenNumber}. Please stay nearby.`,
        type: "position_updated",
        relatedToken: token._id,
        dedupeKey: `token:${token._id}:position:${peopleAhead}`,
      });
    }
  } catch (error) {
    console.error("[QueueLess] position notification failed:", error.message);
  }
}

/** Counter paused/resumed: tell everyone waiting in that service. */
async function notifyCounterStatus(counter) {
  try {
    if (!["paused", "active"].includes(counter.status)) return;
    const { getQueueDate } = require("../utils/queueDate");
    const queueDate = getQueueDate();
    const [service, waiting] = await Promise.all([
      Service.findById(counter.service).select("name"),
      Token.find({
        service: counter.service,
        queueDate,
        status: "waiting",
      }).select("user tokenNumber"),
    ]);
    if (!waiting.length) return;
    const bucket = Math.floor(Date.now() / 60000); // 1-minute dedupe bucket
    for (const token of waiting) {
      await createNotification({
        user: token.user,
        title:
          counter.status === "paused"
            ? "Counter paused"
            : "Counter resumed",
        message:
          counter.status === "paused"
            ? `${counter.name} for ${service ? service.name : "your service"} is temporarily paused. Your token ${token.tokenNumber} keeps its place in the queue.`
            : `${counter.name} for ${service ? service.name : "your service"} has resumed. Token ${token.tokenNumber} is still in the queue.`,
        type: "counter_changed",
        relatedToken: token._id,
        dedupeKey: `counter:${counter._id}:${counter.status}:${token._id}:${bucket}`,
      });
    }
  } catch (error) {
    console.error("[QueueLess] counter notification failed:", error.message);
  }
}

/** Staff counter assignment changed (assign / unassign). */
async function notifyStaffAssignment(staffId, counter) {
  try {
    if (!staffId) return;
    const service = counter
      ? await Service.findById(counter.service).select("name")
      : null;
    const bucket = Math.floor(Date.now() / 60000);
    await createNotification({
      user: staffId,
      title: counter ? "Counter assignment updated" : "Counter assignment removed",
      message: counter
        ? `You have been assigned to ${counter.name}${service ? ` (${service.name})` : ""}.`
        : "Your counter assignment has been removed. Please contact your administrator.",
      type: "counter_changed",
      dedupeKey: `assignment:${staffId}:${counter ? counter._id : "none"}:${bucket}`,
    });
  } catch (error) {
    console.error("[QueueLess] assignment notification failed:", error.message);
  }
}

// --- Recipient-facing queries (own notifications only) ---

async function listNotifications(user, { page = 1, limit = 20, unreadOnly } = {}) {
  const safePage = Math.max(1, parseInt(page, 10) || 1);
  const safeLimit = Math.min(100, Math.max(1, parseInt(limit, 10) || 20));
  const filter = { user: user._id };
  if (unreadOnly === true || unreadOnly === "true") filter.isRead = false;
  const [total, unreadCount, notifications] = await Promise.all([
    Notification.countDocuments(filter),
    unreadCountFor(user._id),
    Notification.find(filter)
      .sort({ createdAt: -1 })
      .skip((safePage - 1) * safeLimit)
      .limit(safeLimit),
  ]);
  return {
    notifications: notifications.map((n) => n.toSafeJSON()),
    unreadCount,
    pagination: {
      page: safePage,
      limit: safeLimit,
      total,
      totalPages: Math.max(1, Math.ceil(total / safeLimit)),
    },
  };
}

async function markRead(user, notificationId) {
  const mongoose = require("mongoose");
  if (!mongoose.isValidObjectId(notificationId)) {
    throw new ApiError(404, "Notification not found.");
  }
  // Ownership in the filter: someone else's id looks like a 404.
  const notification = await Notification.findOneAndUpdate(
    { _id: notificationId, user: user._id },
    { $set: { isRead: true } },
    { returnDocument: 'after' }
  );
  if (!notification) throw new ApiError(404, "Notification not found.");
  return {
    notification: notification.toSafeJSON(),
    unreadCount: await unreadCountFor(user._id),
  };
}

async function markAllRead(user) {
  await Notification.updateMany(
    { user: user._id, isRead: false },
    { $set: { isRead: true } }
  );
  // Report the real remaining count (a notification may have
  // arrived concurrently) instead of assuming zero.
  return { unreadCount: await unreadCountFor(user._id) };
}

async function deleteNotification(user, notificationId) {
  const mongoose = require("mongoose");
  if (!mongoose.isValidObjectId(notificationId)) {
    throw new ApiError(404, "Notification not found.");
  }
  const deleted = await Notification.findOneAndDelete({
    _id: notificationId,
    user: user._id,
  });
  if (!deleted) throw new ApiError(404, "Notification not found.");
  return { unreadCount: await unreadCountFor(user._id) };
}

module.exports = {
  createNotification,
  notifyTokenEvent,
  notifyPositionMilestones,
  notifyCounterStatus,
  notifyStaffAssignment,
  listNotifications,
  unreadCountFor,
  markRead,
  markAllRead,
  deleteNotification,
};
