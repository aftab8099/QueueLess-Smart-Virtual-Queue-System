const Announcement = require("../models/Announcement");
const Token = require("../models/Token");
const User = require("../models/User");
const Service = require("../models/Service");
const ApiError = require("../utils/ApiError");
const { getQueueDate } = require("../utils/queueDate");
const { assertObjectId } = require("./queueService");
const notifications = require("./notificationService");

/**
 * Admin announcements (Phase 8). Audience:
 * - "all": every role-"user" account.
 * - "service": customers with an active token in that service
 *   today.
 * Delivery = persistent Notification per recipient (deduped by
 * announcement+user, so reactivation never duplicates) + live
 * socket push via notificationService. Deactivating stops future
 * delivery; already-delivered notifications remain in history.
 */

function presentAnnouncement(doc, serviceName) {
  return {
    id: doc._id.toString(),
    title: doc.title,
    message: doc.message,
    audience: doc.audience,
    service: doc.service
      ? { id: doc.service.toString(), name: serviceName || null }
      : null,
    isActive: doc.isActive,
    recipientCount: doc.recipientCount || 0,
    createdAt: doc.createdAt,
    updatedAt: doc.updatedAt,
  };
}

async function resolveRecipients(announcement) {
  if (announcement.audience === "service") {
    const tokens = await Token.find({
      service: announcement.service,
      queueDate: getQueueDate(),
      status: { $in: ["waiting", "serving"] },
    }).select("user");
    return [...new Set(tokens.map((t) => t.user.toString()))];
  }
  const users = await User.find({ role: "user", isActive: true }).select("_id");
  return users.map((u) => u._id.toString());
}

async function deliver(announcement) {
  const recipientIds = await resolveRecipients(announcement);
  // Honour announcementNotifications (default on): opted-out users
  // get no notification and do not consume the dedupe key, so a
  // later reactivation after opting back in can still deliver.
  const optedOut = new Set(
    (
      await User.find({ _id: { $in: recipientIds } }).select(
        "notificationPreferences"
      )
    )
      .filter(
        (u) => u.notificationPreferences?.announcementNotifications === false
      )
      .map((u) => u._id.toString())
  );
  const recipients = recipientIds.filter((id) => !optedOut.has(id));
  let delivered = 0;
  for (const userId of recipients) {
    const { created } = await notifications.createNotification({
      user: userId,
      title: announcement.title,
      message: announcement.message,
      type: "announcement",
      relatedAnnouncement: announcement._id,
      dedupeKey: `announcement:${announcement._id}:${userId}`,
    });
    if (created) delivered += 1;
  }
  announcement.recipientCount =
    (announcement.recipientCount || 0) + delivered;
  await announcement.save();
  return delivered;
}

async function listAnnouncements({ page = 1, limit = 20 } = {}) {
  const safePage = Math.max(1, parseInt(page, 10) || 1);
  const safeLimit = Math.min(100, Math.max(1, parseInt(limit, 10) || 20));
  const [total, docs] = await Promise.all([
    Announcement.countDocuments({}),
    Announcement.find({})
      .sort({ createdAt: -1 })
      .skip((safePage - 1) * safeLimit)
      .limit(safeLimit),
  ]);
  const serviceIds = docs.map((d) => d.service).filter(Boolean);
  const services = serviceIds.length
    ? await Service.find({ _id: { $in: serviceIds } }).select("name")
    : [];
  const nameById = new Map(services.map((s) => [s._id.toString(), s.name]));
  return {
    announcements: docs.map((d) =>
      presentAnnouncement(d, d.service ? nameById.get(d.service.toString()) : null)
    ),
    pagination: {
      page: safePage,
      limit: safeLimit,
      total,
      totalPages: Math.max(1, Math.ceil(total / safeLimit)),
    },
  };
}

async function createAnnouncement(admin, { title, message, audience, serviceId, isActive }) {
  const cleanTitle = String(title || "").trim();
  const cleanMessage = String(message || "").trim();
  if (cleanTitle.length < 3 || cleanTitle.length > 120) {
    throw new ApiError(400, "Announcement title must be 3-120 characters.");
  }
  if (cleanMessage.length < 3 || cleanMessage.length > 600) {
    throw new ApiError(400, "Announcement message must be 3-600 characters.");
  }
  const cleanAudience = audience || "all";
  if (!["all", "service"].includes(cleanAudience)) {
    throw new ApiError(400, "Audience must be 'all' or 'service'.");
  }
  let service = null;
  if (cleanAudience === "service") {
    assertObjectId(serviceId, "service id");
    service = await Service.findById(serviceId);
    if (!service) throw new ApiError(404, "Service not found.");
  }
  const announcement = await Announcement.create({
    title: cleanTitle,
    message: cleanMessage,
    audience: cleanAudience,
    service: service ? service._id : null,
    isActive: isActive !== false,
    createdBy: admin._id,
  });
  let delivered = 0;
  if (announcement.isActive) {
    delivered = await deliver(announcement);
  }
  return {
    announcement: presentAnnouncement(announcement, service ? service.name : null),
    delivered,
  };
}

async function updateAnnouncement(id, { title, message, isActive }) {
  assertObjectId(id, "announcement id");
  const announcement = await Announcement.findById(id);
  if (!announcement) throw new ApiError(404, "Announcement not found.");
  if (title !== undefined) {
    const clean = String(title).trim();
    if (clean.length < 3 || clean.length > 120) {
      throw new ApiError(400, "Announcement title must be 3-120 characters.");
    }
    announcement.title = clean;
  }
  if (message !== undefined) {
    const clean = String(message).trim();
    if (clean.length < 3 || clean.length > 600) {
      throw new ApiError(400, "Announcement message must be 3-600 characters.");
    }
    announcement.message = clean;
  }
  const wasActive = announcement.isActive;
  if (isActive !== undefined) announcement.isActive = Boolean(isActive);
  await announcement.save();
  // Reactivation delivers to anyone who has not received it yet
  // (dedupe prevents repeats for earlier recipients).
  let delivered = 0;
  if (!wasActive && announcement.isActive) {
    delivered = await deliver(announcement);
  }
  const service = announcement.service
    ? await Service.findById(announcement.service).select("name")
    : null;
  return {
    announcement: presentAnnouncement(announcement, service ? service.name : null),
    delivered,
  };
}

module.exports = { listAnnouncements, createAnnouncement, updateAnnouncement };
