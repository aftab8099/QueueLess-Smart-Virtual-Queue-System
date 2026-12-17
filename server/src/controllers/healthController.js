const { getDatabaseStatus } = require("../config/db");

/**
 * GET /api/health
 * Reports that the API is running, along with the honest database
 * status ("connected", "disconnected" or "not_configured").
 */
function getHealth(req, res) {
  res.status(200).json({
    success: true,
    message: "QueueLess API is running",
    timestamp: new Date().toISOString(),
    database: getDatabaseStatus(),
  });
}

/**
 * GET /
 * Basic API welcome response.
 */
function getWelcome(req, res) {
  res.status(200).json({
    success: true,
    message: "Welcome to the QueueLess API",
    version: "1.0.0",
    health: "/api/health",
  });
}

module.exports = { getHealth, getWelcome };
