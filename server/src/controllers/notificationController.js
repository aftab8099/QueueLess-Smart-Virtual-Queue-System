const notificationService = require("../services/notificationService");

/** Persistent notifications (Phase 8) — own notifications only. */

async function listNotifications(req, res, next) {
  try {
    const data = await notificationService.listNotifications(req.user, {
      page: req.query.page,
      limit: req.query.limit,
      unreadOnly: req.query.unreadOnly,
    });
    res.json({ success: true, message: "Notifications fetched successfully", data });
  } catch (error) {
    next(error);
  }
}

async function getUnreadCount(req, res, next) {
  try {
    const unreadCount = await notificationService.unreadCountFor(req.user._id);
    res.json({
      success: true,
      message: "Unread count fetched successfully",
      data: { unreadCount },
    });
  } catch (error) {
    next(error);
  }
}

async function markRead(req, res, next) {
  try {
    const data = await notificationService.markRead(req.user, req.params.id);
    res.json({ success: true, message: "Notification marked as read", data });
  } catch (error) {
    next(error);
  }
}

async function markAllRead(req, res, next) {
  try {
    const data = await notificationService.markAllRead(req.user);
    res.json({ success: true, message: "All notifications marked as read", data });
  } catch (error) {
    next(error);
  }
}

async function deleteNotification(req, res, next) {
  try {
    const data = await notificationService.deleteNotification(req.user, req.params.id);
    res.json({ success: true, message: "Notification deleted successfully", data });
  } catch (error) {
    next(error);
  }
}

module.exports = {
  listNotifications,
  getUnreadCount,
  markRead,
  markAllRead,
  deleteNotification,
};
