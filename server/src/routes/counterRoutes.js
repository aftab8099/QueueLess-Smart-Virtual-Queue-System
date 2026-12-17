const express = require("express");
const { body } = require("express-validator");
const authMiddleware = require("../middleware/authMiddleware");
const authorizeRoles = require("../middleware/roleMiddleware");
const validate = require("../middleware/validate");
const counterController = require("../controllers/counterController");

const router = express.Router();

// All counter endpoints require authentication. Normal users receive
// a summary without staff details (see counterService.presentCounter).
router.use(authMiddleware);

router.get("/", counterController.listCounters);
router.get("/:id", counterController.getCounter);

router.post(
  "/",
  authorizeRoles("admin"),
  [
    body("name").isString().trim().isLength({ min: 2, max: 100 })
      .withMessage("Counter name must be 2-100 characters."),
    body("counterCode").isString().trim().matches(/^[A-Za-z0-9]{1,10}$/)
      .withMessage("Counter code must be 1-10 letters or numbers."),
    body("serviceId").isString().notEmpty()
      .withMessage("serviceId is required."),
    body("assignedStaffId").optional({ values: "null" }).isString(),
  ],
  validate,
  counterController.createCounter
);

router.patch(
  "/:id",
  authorizeRoles("admin"),
  [
    body("name").optional().isString().trim().isLength({ min: 2, max: 100 })
      .withMessage("Counter name must be 2-100 characters."),
    body("counterCode").optional().isString().trim()
      .matches(/^[A-Za-z0-9]{1,10}$/)
      .withMessage("Counter code must be 1-10 letters or numbers."),
    body("serviceId").optional().isString().notEmpty(),
    body("assignedStaffId").optional({ values: "null" }).isString(),
  ],
  validate,
  counterController.updateCounter
);

// Assign/unassign staff (Phase 7) — admin only.
router.patch(
  "/:id/assign-staff",
  authorizeRoles("admin"),
  [body("staffId").optional({ values: "null" }).isString()],
  validate,
  counterController.assignStaff
);

// Admin or the assigned staff member (checked in the service layer).
router.patch(
  "/:id/status",
  [
    body("status").isIn(["active", "inactive", "paused"])
      .withMessage("Status must be active, inactive or paused."),
  ],
  validate,
  counterController.updateCounterStatus
);

router.delete("/:id", authorizeRoles("admin"), counterController.deleteCounter);

module.exports = router;
