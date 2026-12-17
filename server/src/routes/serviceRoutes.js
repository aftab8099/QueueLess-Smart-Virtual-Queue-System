const express = require("express");
const { body } = require("express-validator");
const authMiddleware = require("../middleware/authMiddleware");
const optionalAuth = require("../middleware/optionalAuth");
const authorizeRoles = require("../middleware/roleMiddleware");
const validate = require("../middleware/validate");
const serviceController = require("../controllers/serviceController");

const router = express.Router();

const serviceValidators = [
  body("name").optional().isString().trim().isLength({ min: 2, max: 100 })
    .withMessage("Service name must be 2-100 characters."),
  body("description").optional().isString().trim().isLength({ max: 500 })
    .withMessage("Description must be at most 500 characters."),
  body("serviceCode").optional().isString().trim()
    .matches(/^[A-Za-z0-9]{2,10}$/)
    .withMessage("Service code must be 2-10 letters or numbers."),
  body("tokenPrefix").optional().isString().trim()
    .matches(/^[A-Za-z]{1,3}$/)
    .withMessage("Token prefix must be 1-3 letters."),
  body("averageServiceTime").optional().isFloat({ min: 1, max: 240 })
    .withMessage("Average service time must be between 1 and 240 minutes.")
    .toFloat(),
  body("isActive").optional().isBoolean()
    .withMessage("isActive must be true or false.").toBoolean(),
];

// Public: active services. Admins may add ?includeInactive=true.
router.get("/", optionalAuth, serviceController.listServices);
router.get("/:id", optionalAuth, serviceController.getService);

// Admin-only management.
router.post(
  "/",
  authMiddleware,
  authorizeRoles("admin"),
  [
    body("name").exists().withMessage("Service name is required."),
    body("serviceCode").exists().withMessage("Service code is required."),
    // averageServiceTime is optional (Phase 7): when omitted, the
    // system default from settings is applied by the service layer.
    ...serviceValidators,
  ],
  validate,
  serviceController.createService
);
router.patch(
  "/:id",
  authMiddleware,
  authorizeRoles("admin"),
  serviceValidators,
  validate,
  serviceController.updateService
);
router.delete(
  "/:id",
  authMiddleware,
  authorizeRoles("admin"),
  serviceController.deleteService
);

module.exports = router;
