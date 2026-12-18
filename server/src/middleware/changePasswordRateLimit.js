const ApiError = require("../utils/ApiError");

/**
 * Rate limiter for change-password attempts (polish): max 10
 * attempts per authenticated account + IP within 15 minutes, so a
 * hijacked session cannot brute-force the current password.
 * In-memory/per-instance, same trade-off as the login and QR
 * limiters (move to Redis for multi-instance deployments).
 * Must run after authMiddleware so req.user is available.
 */
const WINDOW_MS = 15 * 60 * 1000;
const MAX_ATTEMPTS = 10;
const attempts = new Map();

function changePasswordRateLimit(req, res, next) {
  const now = Date.now();
  const key = `${req.ip || "unknown"}:${req.user ? req.user._id : "anon"}`;
  const list = (attempts.get(key) || []).filter((t) => now - t < WINDOW_MS);
  if (list.length >= MAX_ATTEMPTS) {
    return next(
      new ApiError(
        429,
        "Too many password change attempts. Please wait 15 minutes and try again."
      )
    );
  }
  list.push(now);
  attempts.set(key, list);
  return next();
}

module.exports = { changePasswordRateLimit };
