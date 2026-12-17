const User = require("../models/User");
const ApiError = require("../utils/ApiError");
const { setAuthCookie, clearAuthCookie } = require("../utils/token");
const { clearLoginAttempts } = require("../middleware/loginRateLimit");

/**
 * Authentication controllers (Phase 3).
 * Public registration ALWAYS creates a "user" role account — any
 * role sent in the request body is ignored. Admin/staff accounts
 * are created only through the seed script / admin process.
 */

async function register(req, res, next) {
  try {
    const fullName = String(req.body.fullName).trim();
    const email = String(req.body.email).trim().toLowerCase();
    const { password } = req.body;

    const existing = await User.findOne({ email });
    if (existing) {
      throw new ApiError(
        409,
        "An account with this email already exists. Please log in instead."
      );
    }

    const user = await User.create({
      fullName,
      email,
      password,
      role: "user",
    });

    setAuthCookie(res, user, false);
    res.status(201).json({
      success: true,
      message: "Account created successfully.",
      user: user.toSafeJSON(),
    });
  } catch (error) {
    next(error);
  }
}

async function login(req, res, next) {
  try {
    const email = String(req.body.email).trim().toLowerCase();
    const { password, rememberMe } = req.body;

    // Password is select:false, so request it explicitly here.
    const user = await User.findOne({ email }).select("+password");

    // Generic message for both unknown email and wrong password so
    // attackers cannot enumerate which emails are registered.
    if (!user || !(await user.comparePassword(password))) {
      throw new ApiError(401, "Invalid email or password.");
    }

    if (!user.isActive) {
      throw new ApiError(
        403,
        "Your account has been deactivated. Please contact support."
      );
    }

    clearLoginAttempts(req);
    setAuthCookie(res, user, rememberMe === true);
    res.status(200).json({
      success: true,
      message: "Logged in successfully.",
      user: user.toSafeJSON(),
    });
  } catch (error) {
    next(error);
  }
}

function logout(req, res) {
  clearAuthCookie(res);
  res.status(200).json({ success: true, message: "Logged out successfully." });
}

function getMe(req, res) {
  res.status(200).json({ success: true, user: req.user.toSafeJSON() });
}

module.exports = { register, login, logout, getMe };
