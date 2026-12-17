const ApiError = require("../utils/ApiError");

/**
 * Rate limiter for QR verification (Phase 8): max 30 attempts per
 * staff account + IP within 15 minutes. In-memory/per-instance,
 * same trade-off as the login limiter (Redis for multi-instance).
 */
const WINDOW_MS = 15 * 60 * 1000;
const MAX_ATTEMPTS = 30;
const attempts = new Map();

function qrRateLimit(req, res, next) {
  const now = Date.now();
  const key = `${req.ip || "unknown"}:${req.user ? req.user._id : "anon"}`;
  const list = (attempts.get(key) || []).filter((t) => now - t < WINDOW_MS);
  if (list.length >= MAX_ATTEMPTS) {
    return next(
      new ApiError(
        429,
        "Too many QR verification attempts. Please wait 15 minutes and try again."
      )
    );
  }
  list.push(now);
  attempts.set(key, list);
  return next();
}

module.exports = { qrRateLimit };
