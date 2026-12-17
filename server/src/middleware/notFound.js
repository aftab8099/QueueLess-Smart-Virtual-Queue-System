const ApiError = require("../utils/ApiError");

/**
 * 404 handler for any route that does not exist.
 */
function notFound(req, res, next) {
  next(new ApiError(404, `Route not found: ${req.method} ${req.originalUrl}`));
}

module.exports = notFound;
