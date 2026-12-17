const express = require("express");
const { body } = require("express-validator");
const authMiddleware = require("../middleware/authMiddleware");
const authorizeRoles = require("../middleware/roleMiddleware");
const validate = require("../middleware/validate");
const adminController = require("../controllers/adminController");

const router = express.Router();

// Every admin endpoint: authenticated admin only. Frontend route
// guards are UX; this is the real authorization boundary.
router.use(authMiddleware, authorizeRoles("admin"));

router.get("/dashboard/stats", adminController.getDashboardStats);
router.get("/analytics", adminController.getAnalyticsReport);
router.get("/analytics/daily", adminController.getDailyReport);
router.get("/analytics/services", adminController.getServicesReport);
router.get("/tokens", adminController.searchTokens);

const passwordRules = (field, label) =>
  body(field)
    .isString()
    .withMessage(`${label} is required.`)
    .isLength({ min: 8, max: 128 })
    .withMessage(`${label} must be at least 8 characters long.`)
    .matches(/[A-Za-z]/)
    .withMessage(`${label} must contain at least one letter.`)
    .matches(/\d/)
    .withMessage(`${label} must contain at least one number.`);

router.get("/staff", adminController.listStaff);
router.post(
  "/staff",
  [
    body("fullName")
      .isString()
      .trim()
      .isLength({ min: 3, max: 80 })
      .withMessage("Please enter the staff member's full name."),
    body("email")
      .isString()
      .trim()
      .isEmail()
      .withMessage("Please enter a valid email address.")
      .normalizeEmail(),
    passwordRules("temporaryPassword", "Temporary password"),
  ],
  validate,
  adminController.createStaff
);
router.patch(
  "/staff/:id",
  [
    body("fullName")
      .optional()
      .isString()
      .trim()
      .isLength({ min: 3, max: 80 })
      .withMessage("Please enter the staff member's full name."),
    passwordRules("newPassword", "New password").optional(),
  ],
  validate,
  adminController.updateStaff
);
router.patch(
  "/staff/:id/status",
  [
    body("isActive")
      .isBoolean()
      .withMessage("isActive must be true or false.")
      .toBoolean(),
  ],
  validate,
  adminController.setStaffStatus
);

// Announcements (Phase 8) — admin only (router-level guard).
router.get("/announcements", adminController.listAnnouncements);
router.post(
  "/announcements",
  [
    body("title").isString().trim().isLength({ min: 3, max: 120 })
      .withMessage("Announcement title must be 3-120 characters."),
    body("message").isString().trim().isLength({ min: 3, max: 600 })
      .withMessage("Announcement message must be 3-600 characters."),
    body("audience").optional().isIn(["all", "service"])
      .withMessage("Audience must be 'all' or 'service'."),
    body("serviceId").optional({ values: "null" }).isString(),
    body("isActive").optional().isBoolean().toBoolean(),
  ],
  validate,
  adminController.createAnnouncement
);
router.patch(
  "/announcements/:id",
  [
    body("title").optional().isString().trim().isLength({ min: 3, max: 120 })
      .withMessage("Announcement title must be 3-120 characters."),
    body("message").optional().isString().trim().isLength({ min: 3, max: 600 })
      .withMessage("Announcement message must be 3-600 characters."),
    body("isActive").optional().isBoolean().toBoolean(),
  ],
  validate,
  adminController.updateAnnouncement
);

router.get("/settings", adminController.getSettings);
router.patch(
  "/settings",
  [
    body("appName")
      .optional()
      .isString()
      .trim()
      .isLength({ min: 2, max: 60 })
      .withMessage("Application name must be 2-60 characters."),
    body("defaultAverageServiceTime")
      .optional()
      .isFloat({ min: 1, max: 240 })
      .withMessage(
        "Default average service time must be between 1 and 240 minutes."
      )
      .toFloat(),
    body("queueJoiningEnabled")
      .optional()
      .isBoolean()
      .withMessage("queueJoiningEnabled must be true or false.")
      .toBoolean(),
    body("maintenanceMode")
      .optional()
      .isBoolean()
      .withMessage("maintenanceMode must be true or false.")
      .toBoolean(),
    body("notificationPreferences.adminToasts")
      .optional()
      .isBoolean()
      .withMessage("adminToasts must be true or false.")
      .toBoolean(),
    body("notificationPreferences.staffToasts")
      .optional()
      .isBoolean()
      .withMessage("staffToasts must be true or false.")
      .toBoolean(),
  ],
  validate,
  adminController.updateSettings
);

module.exports = router;
