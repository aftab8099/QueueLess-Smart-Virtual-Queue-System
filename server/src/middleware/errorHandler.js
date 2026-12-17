/**
 * Centralized error-handling middleware.
 * Every error thrown or passed via next(err) ends up here and is
 * returned as a consistent, safe JSON payload — no stack traces or
 * internal details are exposed in production.
 */
// eslint-disable-next-line no-unused-vars
function errorHandler(err, req, res, next) {
  let statusCode = err.statusCode || 500;
  let message = err.message || "Internal Server Error";
  let errors = err.errors;

  // MongoDB duplicate key (e.g. email already registered).
  if (err.code === 11000) {
    statusCode = 409;
    const field = Object.keys(err.keyPattern || { email: 1 })[0];
    const duplicateMessages = {
      email: "An account with this email already exists. Please log in instead.",
      serviceCode: "A service with this code already exists.",
      counterCode: "A counter with this code already exists.",
      assignedStaff: "This staff member is already assigned to another counter.",
    };
    message = duplicateMessages[field] || "This record already exists.";
  }

  // Malformed JSON / oversized body from the body parser.
  if (err.type === "entity.too.large") {
    statusCode = 413;
    message = "Request body is too large.";
    errors = undefined;
  } else if (err.type === "entity.parse.failed" || err instanceof SyntaxError) {
    statusCode = 400;
    message = "Malformed JSON in request body.";
    errors = undefined;
  }

  // Mongoose schema validation.
  if (err.name === "ValidationError") {
    statusCode = 400;
    errors = Object.values(err.errors).map((item) => ({
      field: item.path,
      message: item.message,
    }));
    message = errors[0] ? errors[0].message : "Validation failed.";
  }

  if (err.name === "CastError") {
    statusCode = 400;
    message = "Invalid identifier.";
  }

  if (statusCode >= 500) {
    console.error(`[QueueLess] ${req.method} ${req.originalUrl} ->`, err);
    if (process.env.NODE_ENV === "production") {
      message = "Internal Server Error";
      errors = undefined;
    }
  }

  const payload = { success: false, message, errors: errors || [] };
  if (err.data !== undefined) payload.data = err.data;
  res.status(statusCode).json(payload);
}

module.exports = errorHandler;
