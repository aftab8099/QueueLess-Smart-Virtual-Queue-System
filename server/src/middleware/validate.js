const { validationResult } = require("express-validator");
const ApiError = require("../utils/ApiError");

/**
 * Turns express-validator results into a consistent 400 response:
 * { success:false, message, errors:[{ field, message }] }
 */
function validate(req, res, next) {
  const result = validationResult(req);
  if (result.isEmpty()) return next();

  const errors = result.array().map((item) => ({
    field: item.path,
    message: item.msg,
  }));
  const error = new ApiError(400, errors[0].message);
  error.errors = errors;
  return next(error);
}

module.exports = validate;
