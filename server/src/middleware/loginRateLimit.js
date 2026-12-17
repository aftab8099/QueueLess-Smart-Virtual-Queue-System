const ApiError = require("../utils/ApiError");

/**
 * Basic in-memory login rate limiter (Phase 3).
 * Max 10 login attempts per IP + email within 15 minutes; a
 * successful login clears the counter. In-memory storage means
 * limits reset on restart and are per-instance — for a multi-instance
 * production deployment, move this to Redis or a shared store.
 */
const WINDOW_MS = 15 * 60 * 1000;
const MAX_ATTEMPTS = 10;
const attempts = new Map();

function keyFor(req) {
  const email = String((req.body && req.body.email) || "").trim().toLowerCase();
  return `${req.ip || "unknown"}:${email}`;
}

function prune(key, now) {
  const list = (attempts.get(key) || []).filter((t) => now - t < WINDOW_MS);
  if (list.length) attempts.set(key, list);
  else attempts.delete(key);
  return list;
}

function loginRateLimit(req, res, next) {
  const now = Date.now();
  const key = keyFor(req);
  const list = prune(key, now);

  if (list.length >= MAX_ATTEMPTS) {
    return next(
      new ApiError(
        429,
        "Too many login attempts. Please wait 15 minutes and try again."
      )
    );
  }

  list.push(now);
  attempts.set(key, list);
  req.loginRateLimitKey = key;
  return next();
}

/** Called by the login controller after a successful login. */
function clearLoginAttempts(req) {
  if (req.loginRateLimitKey) attempts.delete(req.loginRateLimitKey);
}

module.exports = { loginRateLimit, clearLoginAttempts };
