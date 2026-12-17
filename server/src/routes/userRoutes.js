const express = require("express");
const { body } = require("express-validator");

const {
  getProfile,
  updateProfile,
  adminTest,
  staffTest,
} = require("../controllers/userController");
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
  ],
  validate,
  updateProfile
);

// Role probes: admin-test is admin-only; staff-test is staff-only
// (admins do not implicitly pass the staff check).
router.get("/admin-test", authorizeRoles("admin"), adminTest);
router.get("/staff-test", authorizeRoles("staff"), staffTest);

module.exports = router;
