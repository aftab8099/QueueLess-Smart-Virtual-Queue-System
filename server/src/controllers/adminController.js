const adminService = require("../services/adminService");
const {
  getAdminStats,
  getAnalytics,
  getDailyAnalytics,
  getServiceAnalytics,
} = require("../services/adminStatsService");
const settingsService = require("../services/settingsService");
const announcementService = require("../services/announcementService");

/**
 * Admin endpoints (Phase 7). All routes sit behind authMiddleware +
 * authorizeRoles("admin"). Dashboard stats reuse the Phase 6
 * getAdminStats service (also served at GET /api/queue/admin-stats).
 */

async function getDashboardStats(req, res, next) {
  try {
    const stats = await getAdminStats();
    res.json({
      success: true,
      message: "Admin dashboard statistics fetched successfully",
      data: { stats },
    });
  } catch (error) {
    next(error);
  }
}

async function getAnalyticsReport(req, res, next) {
  try {
    const analytics = await getAnalytics(req.query);
    res.json({
      success: true,
      message: "Analytics fetched successfully",
      data: { analytics },
    });
  } catch (error) {
    next(error);
  }
}

async function getDailyReport(req, res, next) {
  try {
    const data = await getDailyAnalytics(req.query);
    res.json({
      success: true,
      message: "Daily analytics fetched successfully",
      data,
    });
  } catch (error) {
    next(error);
  }
}

async function getServicesReport(req, res, next) {
  try {
    const data = await getServiceAnalytics(req.query);
    res.json({
      success: true,
      message: "Service analytics fetched successfully",
      data,
    });
  } catch (error) {
    next(error);
  }
}

async function searchTokens(req, res, next) {
  try {
    const data = await adminService.searchTokens(req.query);
    res.json({ success: true, message: "Tokens fetched successfully", data });
  } catch (error) {
    next(error);
  }
}

async function listStaff(req, res, next) {
  try {
    const data = await adminService.listStaff(req.query);
    res.json({
      success: true,
      message: "Staff members fetched successfully",
      data,
    });
  } catch (error) {
    next(error);
  }
}

async function createStaff(req, res, next) {
  try {
    const staff = await adminService.createStaff(req.body);
    res.status(201).json({
      success: true,
      message: "Staff account created successfully",
      data: { staff },
    });
  } catch (error) {
    next(error);
  }
}

async function updateStaff(req, res, next) {
  try {
    const staff = await adminService.updateStaff(req.params.id, req.body);
    res.json({
      success: true,
      message: "Staff member updated successfully",
      data: { staff },
    });
  } catch (error) {
    next(error);
  }
}

async function setStaffStatus(req, res, next) {
  try {
    const data = await adminService.setStaffStatus(
      req.params.id,
      req.body.isActive
    );
    res.json({
      success: true,
      message: req.body.isActive
        ? "Staff member activated successfully"
        : data.unassignedFromCounter
          ? `Staff member deactivated and unassigned from ${data.unassignedFromCounter.name}`
          : "Staff member deactivated successfully",
      data,
    });
  } catch (error) {
    next(error);
  }
}

async function getSettings(req, res, next) {
  try {
    const settings = await settingsService.getSettings();
    res.json({
      success: true,
      message: "System settings fetched successfully",
      data: { settings: settings.toSafeJSON() },
    });
  } catch (error) {
    next(error);
  }
}

async function updateSettings(req, res, next) {
  try {
    const settings = await settingsService.updateSettings(req.body);
    res.json({
      success: true,
      message: "System settings updated successfully",
      data: { settings: settings.toSafeJSON() },
    });
  } catch (error) {
    next(error);
  }
}

async function listAnnouncements(req, res, next) {
  try {
    const data = await announcementService.listAnnouncements({
      page: req.query.page,
      limit: req.query.limit,
    });
    res.json({ success: true, message: "Announcements fetched successfully", data });
  } catch (error) {
    next(error);
  }
}

async function createAnnouncement(req, res, next) {
  try {
    const data = await announcementService.createAnnouncement(req.user, req.body);
    res.status(201).json({
      success: true,
      message: data.announcement.isActive
        ? `Announcement sent to ${data.delivered} recipient${data.delivered === 1 ? "" : "s"}`
        : "Announcement saved as inactive",
      data,
    });
  } catch (error) {
    next(error);
  }
}

async function updateAnnouncement(req, res, next) {
  try {
    const data = await announcementService.updateAnnouncement(req.params.id, req.body);
    res.json({
      success: true,
      message: data.delivered
        ? `Announcement activated and sent to ${data.delivered} new recipient${data.delivered === 1 ? "" : "s"}`
        : "Announcement updated successfully",
      data,
    });
  } catch (error) {
    next(error);
  }
}

module.exports = {
  listAnnouncements,
  createAnnouncement,
  updateAnnouncement,
  getDashboardStats,
  getAnalyticsReport,
  getDailyReport,
  getServicesReport,
  searchTokens,
  listStaff,
  createStaff,
  updateStaff,
  setStaffStatus,
  getSettings,
  updateSettings,
};
