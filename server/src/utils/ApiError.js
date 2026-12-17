/**
 * Error type carrying an HTTP status code, so controllers and
 * middleware can throw meaningful errors that the centralized
 * error handler turns into a consistent JSON response.
 */
class ApiError extends Error {
  constructor(statusCode, message, data) {
    super(message);
    this.statusCode = statusCode;
    this.success = false;
    if (data !== undefined) this.data = data;
  }
}

module.exports = ApiError;
