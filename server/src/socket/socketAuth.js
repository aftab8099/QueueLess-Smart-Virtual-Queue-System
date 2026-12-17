const User = require("../models/User");
const { getCookieName, verifyToken } = require("../utils/token");

/**
 * Socket.io authentication (Phase 6).
 * The JWT is read from the same HttpOnly cookie used by the REST API
 * (sent automatically on the handshake when the client uses
 * withCredentials). User id and role are derived from the verified
 * token + a fresh database lookup — anything the client sends about
 * its identity is ignored. Unauthorized sockets never connect.
 */
function parseCookies(header) {
  const cookies = {};
  if (!header || typeof header !== "string") return cookies;
  for (const part of header.split(";")) {
    const eq = part.indexOf("=");
    if (eq === -1) continue;
    const name = part.slice(0, eq).trim();
    const value = part.slice(eq + 1).trim();
    try {
      cookies[name] = decodeURIComponent(value);
    } catch {
      cookies[name] = value;
    }
  }
  return cookies;
}

async function socketAuth(socket, next) {
  try {
    const clientUrl = process.env.CLIENT_URL || "http://localhost:5173";
    const origin = socket.handshake.headers.origin;
    if (origin && origin !== clientUrl) {
      return next(new Error("Origin not allowed."));
    }

    const cookies = parseCookies(socket.handshake.headers.cookie);
    const token = cookies[getCookieName()];
    if (!token) {
      return next(new Error("Authentication required. Please log in."));
    }

    let payload;
    try {
      payload = verifyToken(token);
    } catch {
      return next(new Error("Your session has expired. Please log in again."));
    }

    const user = await User.findById(payload.sub);
    if (!user) {
      return next(new Error("Authentication required. Please log in."));
    }
    if (!user.isActive) {
      return next(new Error("Your account has been deactivated."));
    }

    socket.data.user = {
      id: user._id.toString(),
      role: user.role,
      fullName: user.fullName,
    };
    return next();
  } catch (error) {
    return next(new Error("Socket authentication failed."));
  }
}

module.exports = socketAuth;
