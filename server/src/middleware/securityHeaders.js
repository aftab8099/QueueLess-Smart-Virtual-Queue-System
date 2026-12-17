/**
 * Baseline security headers (Phase 9 QA).
 * Applied to every API response. The React app is served by Vite /
 * a static host in production, so a strict CSP belongs on that host;
 * here we set headers that are safe for a JSON API + Socket.io and
 * do not break the QR camera scanner (camera allowed for self on
 * the frontend origin, which serves its own headers).
 */
function securityHeaders(req, res, next) {
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("X-Frame-Options", "DENY");
  res.setHeader("Referrer-Policy", "no-referrer");
  res.setHeader("Cross-Origin-Resource-Policy", "same-site");
  res.setHeader("Permissions-Policy", "camera=(), microphone=(), geolocation=()");
  res.setHeader("X-Permitted-Cross-Domain-Policies", "none");
  if (process.env.NODE_ENV === "production") {
    // HTTPS only in production (deployment must terminate TLS).
    res.setHeader(
      "Strict-Transport-Security",
      "max-age=31536000; includeSubDomains"
    );
  }
  next();
}

module.exports = securityHeaders;
