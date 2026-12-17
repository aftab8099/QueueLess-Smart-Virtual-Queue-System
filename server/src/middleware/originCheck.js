const ApiError = require("../utils/ApiError");

/**
 * CSRF defence for cookie-based auth (Phase 3), layered with:
 *  - SameSite=Lax auth cookie (browsers withhold it on cross-site POSTs)
 *  - credentialed CORS restricted to CLIENT_URL
 *  - this Origin/Referer check on every state-changing request
 *
 * If a browser sends an Origin header it must exactly match
 * CLIENT_URL. Requests with no Origin (Postman, curl, server-to-server)
 * are allowed so API testing tools keep working — browsers always
 * send Origin on POST/PATCH, so CSRF from a malicious site is blocked.
 */
function originCheck(req, res, next) {
  const stateChanging = ["POST", "PUT", "PATCH", "DELETE"].includes(req.method);
  if (!stateChanging) return next();

  const clientUrl = process.env.CLIENT_URL || "http://localhost:5173";
  const origin = req.get("origin");

  if (origin) {
    if (origin !== clientUrl) {
      return next(new ApiError(403, "Request origin is not allowed."));
    }
    return next();
  }

  const referer = req.get("referer");
  if (referer) {
    try {
      if (new URL(referer).origin !== clientUrl) {
        return next(new ApiError(403, "Request origin is not allowed."));
      }
    } catch {
      return next(new ApiError(403, "Request origin is not allowed."));
    }
  }

  return next();
}

module.exports = originCheck;
