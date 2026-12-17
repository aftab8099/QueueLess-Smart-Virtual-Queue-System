const ApiError = require("../utils/ApiError");

/**
 * Profile + role-test controllers (Phase 3).
 * Users can only ever see/update their own profile, and only the
 * permitted fields (fullName, avatar). Attempts to change role,
 * isActive, email or password through this endpoint are rejected.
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

module.exports = { getProfile, updateProfile, adminTest, staffTest };
