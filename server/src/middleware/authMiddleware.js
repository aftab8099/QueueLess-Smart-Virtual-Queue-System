const User = require("../models/User");
const ApiError = require("../utils/ApiError");
const { getCookieName, verifyToken } = require("../utils/token");

/**
 * Authentication middleware (Phase 3).
 * Reads the JWT from the HttpOnly auth cookie only (no Bearer tokens),
 * verifies signature + expiry, loads the user fresh from MongoDB and
 * attaches the sanitized user document to req.user. The role always
 * comes from the database — never from anything the client sends.
 */
async function authMiddleware(req, res, next) {
  try {
    const token = req.cookies ? req.cookies[getCookieName()] : undefined;
    if (!token) {
      throw new ApiError(401, "Authentication required. Please log in.");
    }

    let payload;
    try {
      payload = verifyToken(token);
    } catch {
      throw new ApiError(401, "Your session has expired. Please log in again.");
    }

    const user = await User.findById(payload.sub);
    if (!user) {
      throw new ApiError(401, "Authentication required. Please log in.");
    }
    if (!user.isActive) {
      throw new ApiError(
        403,
        "Your account has been deactivated. Please contact support."
      );
    }

    req.user = user;
    next();
  } catch (error) {
    next(error);
  }
}

module.exports = authMiddleware;
