const ApiError = require("../utils/ApiError");
const User = require("../models/User");

const NOTIFICATION_PREFERENCE_FIELDS = [
  "emailNotifications",
  "positionUpdateNotifications",
  "announcementNotifications",
];

/**
 * Profile + role-test controllers (Phase 3, polish).
 * Users can only ever see/update their own profile, and only the
 * permitted fields (fullName, avatar, notificationPreferences).
 * Attempts to change role, isActive, email or password through
 * this endpoint are rejected; passwords change only through the
 * dedicated change-password endpoint below.
 */

function getProfile(req, res) {
  res.status(200).json({ success: true, user: req.user.toSafeJSON() });
}

async function updateProfile(req, res, next) {
  try {
    const forbidden = ["role", "isActive", "email", "password"].filter(
      (field) => Object.prototype.hasOwnProperty.call(req.body, field)
    );
    if (forbidden.length) {
      throw new ApiError(
        400,
        `You cannot update the following field(s): ${forbidden.join(", ")}.`
      );
    }

    if (req.body.fullName !== undefined) {
      req.user.fullName = String(req.body.fullName).trim();
    }
    if (req.body.avatar !== undefined) {
      req.user.avatar = String(req.body.avatar).trim();
    }
    if (req.body.notificationPreferences !== undefined) {
      const prefs = req.body.notificationPreferences;
      if (!prefs || typeof prefs !== "object" || Array.isArray(prefs)) {
        throw new ApiError(400, "notificationPreferences must be an object.");
      }
      // Allowlist: only known boolean toggles are applied; unknown
      // keys are ignored, non-boolean values are rejected.
      for (const field of NOTIFICATION_PREFERENCE_FIELDS) {
        if (prefs[field] !== undefined) {
          if (typeof prefs[field] !== "boolean") {
            throw new ApiError(
              400,
              `notificationPreferences.${field} must be true or false.`
            );
          }
          req.user.notificationPreferences[field] = prefs[field];
        }
      }
    }

    await req.user.save();
    res.status(200).json({
      success: true,
      message: "Profile updated successfully.",
      user: req.user.toSafeJSON(),
    });
  } catch (error) {
    next(error);
  }
}

/**
 * Change own password (polish). Auth required (route middleware),
 * current password verified against the stored bcrypt hash, new
 * password validated by the route with the same rules as
 * registration. The model pre-save hook hashes the new password;
 * the hash is never returned. The current session cookie stays
 * valid (stateless JWT — other sessions are not revoked, as there
 * is no token-version store; see README limitations).
 */
async function changePassword(req, res, next) {
  try {
    const { currentPassword, newPassword } = req.body;
    const confirmPassword =
      req.body.confirmPassword ?? req.body.confirmNewPassword;
    if (
      confirmPassword !== undefined &&
      confirmPassword !== newPassword
    ) {
      throw new ApiError(400, "New password and confirmation do not match.");
    }
    // req.user is loaded without the password (select: false).
    const user = await User.findById(req.user._id).select("+password");
    if (!user || !(await user.comparePassword(currentPassword))) {
      throw new ApiError(401, "Current password is incorrect.");
    }
    if (newPassword === currentPassword) {
      throw new ApiError(
        400,
        "New password must be different from your current password."
      );
    }
    user.password = newPassword;
    await user.save();
    res.status(200).json({
      success: true,
      message: "Password changed successfully.",
      user: user.toSafeJSON(),
    });
  } catch (error) {
    next(error);
  }
}

function adminTest(req, res) {
  res.status(200).json({
    success: true,
    message: "Admin access verified.",
    user: req.user.toSafeJSON(),
  });
}

function staffTest(req, res) {
  res.status(200).json({
    success: true,
    message: "Staff access verified.",
    user: req.user.toSafeJSON(),
  });
}

module.exports = {
  getProfile,
  updateProfile,
  changePassword,
  adminTest,
  staffTest,
};
