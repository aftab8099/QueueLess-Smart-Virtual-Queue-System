const ApiError = require("../utils/ApiError");

/**
 * Role-Based Access Control middleware (Phase 3).
 * Must run after authMiddleware. Rejects with HTTP 403 when the
 * authenticated user's database role is not in the allowed list.
 *
 * Usage: router.get("/admin-test", authMiddleware, authorizeRoles("admin"), handler)
 */
function authorizeRoles(...allowedRoles) {
  return function roleMiddleware(req, res, next) {
    if (!req.user) {
      return next(new ApiError(401, "Authentication required. Please log in."));
    }
    if (!allowedRoles.includes(req.user.role)) {
      return next(
        new ApiError(403, "You do not have permission to access this resource.")
      );
    }
    return next();
  };
}

module.exports = authorizeRoles;
