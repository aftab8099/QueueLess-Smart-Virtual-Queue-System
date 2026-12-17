const express = require("express");
const cors = require("cors");
const cookieParser = require("cookie-parser");

const apiRoutes = require("./routes");
const { getWelcome } = require("./controllers/healthController");
const notFound = require("./middleware/notFound");
const originCheck = require("./middleware/originCheck");
const securityHeaders = require("./middleware/securityHeaders");
const errorHandler = require("./middleware/errorHandler");

const app = express();
app.disable("x-powered-by");
app.use(securityHeaders);

// CORS: only allow the configured frontend origin.
const clientUrl = process.env.CLIENT_URL || "http://localhost:5173";
app.use(
  cors({
    origin(origin, callback) {
      // Allow requests without an Origin header (curl, Postman, health checks).
      if (!origin || origin === clientUrl) {
        callback(null, true);
      } else {
        // No CORS headers for other origins; originCheck middleware
        // then rejects state-changing requests with a clean 403.
        callback(null, false);
      }
    },
    credentials: true,
  })
);

// Parse JSON request bodies and cookies (auth JWT lives in an
// HttpOnly cookie — see middleware/authMiddleware.js).
// Explicit body-size limits (Phase 9): queue/auth payloads are tiny;
// anything larger is rejected with 413 instead of being parsed.
app.use(express.json({ limit: "100kb" }));
app.use(express.urlencoded({ extended: true, limit: "100kb" }));
app.use(cookieParser());

// CSRF defence: state-changing requests from a browser must come
// from the configured frontend origin (see middleware/originCheck.js).
app.use(originCheck);

// API welcome route.
app.get("/", getWelcome);

// All API routes live under /api.
app.use("/api", apiRoutes);

// Unknown routes -> 404, then centralized error handling.
app.use(notFound);
app.use(errorHandler);

module.exports = app;
