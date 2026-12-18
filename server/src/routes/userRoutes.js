const express = require("express");
const { body } = require("express-validator");

const {
  getProfile,
  updateProfile,
  changePassword,
  adminTest,
  staffTest,
} = require("../controllers/userController");
const {
  changePasswordRateLimit,
} = require("../middleware/changePasswordRateLimit");
const authMiddleware = require("../middleware/authMiddleware");
const authorizeRoles = require("../middleware/roleMiddleware");
const validate = require("../middleware/validate");

const router = express.Router();

// Every user route requires authentication first.
router.use(authMiddleware);

router.get("/profile", getProfile);

router.patch(
  "/profile",
  [
    body("fullName")
      .optional()
      .isString()
      .trim()
      .isLength({ min: 3, max: 80 })
      .withMessage("Please enter your full name."),
    body("avatar")
      .optional()
      .isString()
      .trim()
      .isLength({ max: 2048 })
      .withMessage("Avatar URL is too long."),
    body("notificationPreferences")
      .optional()
      .isObject()
      .withMessage("notificationPreferences must be an object."),
    body("notificationPreferences.emailNotifications")
      .optional()
      .isBoolean()
      .withMessage("emailNotifications must be true or false."),
    body("notificationPreferences.positionUpdateNotifications")
      .optional()
      .isBoolean()
      .withMessage("positionUpdateNotifications must be true or false."),
    body("notificationPreferences.announcementNotifications")
      .optional()
      .isBoolean()
      .withMessage("announcementNotifications must be true or false."),
  ],
  validate,
  updateProfile
);

// Change own password: same strength rules as registration,
// rate-limited per account + IP. Confirmation is checked by the
// client and, when sent, verified again here.
router.patch(
  "/change-password",
  [
    body("currentPassword")
      .isString()
      .notEmpty()
      .withMessage("Current password is required."),
    body("newPassword")
      .isString()
      .withMessage("New password is required.")
      .isLength({ min: 8, max: 128 })
      .withMessage("Password must be at least 8 characters long.")
      .matches(/[A-Za-z]/)
      .withMessage("Password must contain at least one letter.")
      .matches(/\d/)
      .withMessage("Password must contain at least one number."),
    body("confirmPassword").optional().isString(),
    body("confirmNewPassword").optional().isString(),
  ],
  validate,
  changePasswordRateLimit,
  changePassword
);

// Role probes: admin-test is admin-only; staff-test is staff-only
// (admins do not implicitly pass the staff check).
router.get("/admin-test", authorizeRoles("admin"), adminTest);
router.get("/staff-test", authorizeRoles("staff"), staffTest);

module.exports = router;
