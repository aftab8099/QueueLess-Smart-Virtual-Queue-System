const express = require("express");
const { body } = require("express-validator");

const { register, login, logout, getMe } = require("../controllers/authController");
const authMiddleware = require("../middleware/authMiddleware");
const validate = require("../middleware/validate");
const { loginRateLimit } = require("../middleware/loginRateLimit");

const router = express.Router();

const passwordRules = body("password")
  .isString()
  .withMessage("Password is required.")
  .isLength({ min: 8, max: 128 })
  .withMessage("Password must be at least 8 characters long.")
  .matches(/[A-Za-z]/)
  .withMessage("Password must contain at least one letter.")
  .matches(/\d/)
  .withMessage("Password must contain at least one number.");

router.post(
  "/register",
  [
    body("fullName")
      .isString()
      .trim()
      .isLength({ min: 3, max: 80 })
      .withMessage("Please enter your full name."),
    body("email")
      .isString()
      .trim()
      .isEmail()
      .withMessage("Please enter a valid email address.")
      .normalizeEmail(),
    passwordRules,
  ],
  validate,
  register
);

router.post(
  "/login",
  [
    body("email")
      .isString()
      .trim()
      .isEmail()
      .withMessage("Please enter a valid email address.")
      .normalizeEmail(),
    body("password").isString().notEmpty().withMessage("Password is required."),
    body("rememberMe").optional().isBoolean().withMessage("Remember me must be true or false."),
  ],
  validate,
  loginRateLimit,
  login
);

router.post("/logout", logout);

router.get("/me", authMiddleware, getMe);

module.exports = router;
