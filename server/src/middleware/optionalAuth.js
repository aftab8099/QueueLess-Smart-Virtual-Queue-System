const User = require("../models/User");
const { getCookieName, verifyToken } = require("../utils/token");

/**
 * Optional authentication (Phase 4): attaches req.user when a valid
 * auth cookie is present, otherwise continues anonymously. Used by
 * public service listing, where admins may request inactive
 * services too. Never rejects by itself.
 */
async function optionalAuth(req, res, next) {
  try {
    const token = req.cookies ? req.cookies[getCookieName()] : undefined;
    if (token) {
      const payload = verifyToken(token);
      const user = await User.findById(payload.sub);
      if (user && user.isActive) req.user = user;
    }
  } catch {
    // Invalid/expired cookie on a public route = anonymous visitor.
  }
  next();
}

module.exports = optionalAuth;
