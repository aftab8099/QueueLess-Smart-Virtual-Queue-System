const jwt = require("jsonwebtoken");

/**
 * JWT + auth-cookie helpers (Phase 3).
 * The token lives only in an HttpOnly cookie — never in localStorage
 * and never exposed to frontend JavaScript.
 */

function getCookieName() {
  return process.env.COOKIE_NAME || "queueless_token";
}

function getJwtSecret() {
  const secret = process.env.JWT_SECRET;
  if (!secret || secret === "your_long_random_secret") {
    throw new Error(
      "JWT_SECRET is not configured. Set a long random JWT_SECRET in server/.env."
    );
  }
  return secret;
}

/** Parse durations like "1d", "7d", "12h", "30m" into milliseconds. */
function durationToMs(value, fallbackMs) {
  const match = /^(\d+)([smhd])$/.exec(String(value || "").trim());
  if (!match) return fallbackMs;
  const amount = Number(match[1]);
  const unitMs = { s: 1000, m: 60 * 1000, h: 60 * 60 * 1000, d: 24 * 60 * 60 * 1000 };
  return amount * unitMs[match[2]];
}

const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * Session length: JWT_EXPIRES_IN (default 1d), or 7 days when the
 * user ticked "Remember me" at login.
 */
function sessionDurationMs(rememberMe) {
  if (rememberMe) return 7 * DAY_MS;
  return durationToMs(process.env.JWT_EXPIRES_IN, DAY_MS);
}

function signToken(user, rememberMe = false) {
  const maxAge = sessionDurationMs(rememberMe);
  const token = jwt.sign(
    { sub: user._id.toString(), role: user.role },
    getJwtSecret(),
    { expiresIn: Math.floor(maxAge / 1000) }
  );
  return { token, maxAge };
}

function verifyToken(token) {
  return jwt.verify(token, getJwtSecret());
}

function cookieOptions(maxAge) {
  const sameSite = (process.env.COOKIE_SAMESITE || "lax").toLowerCase();
  const options = {
    httpOnly: true,
    // Secure cookies require HTTPS; enabled automatically in
    // production. SameSite=None also forces Secure per browser rules.
    secure: process.env.NODE_ENV === "production" || sameSite === "none",
    sameSite,
    path: "/",
  };
  if (typeof maxAge === "number") options.maxAge = maxAge;
  return options;
}

function setAuthCookie(res, user, rememberMe = false) {
  const { token, maxAge } = signToken(user, rememberMe);
  res.cookie(getCookieName(), token, cookieOptions(maxAge));
}

function clearAuthCookie(res) {
  res.clearCookie(getCookieName(), cookieOptions());
}

module.exports = {
  getCookieName,
  signToken,
  verifyToken,
  setAuthCookie,
  clearAuthCookie,
  cookieOptions,
};
