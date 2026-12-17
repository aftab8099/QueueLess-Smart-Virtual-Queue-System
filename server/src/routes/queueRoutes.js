const express = require("express");
const { body } = require("express-validator");
const authMiddleware = require("../middleware/authMiddleware");
const authorizeRoles = require("../middleware/roleMiddleware");
const validate = require("../middleware/validate");
const queueController = require("../controllers/queueController");
const { qrRateLimit } = require("../middleware/qrRateLimit");

const router = express.Router();

// Every queue endpoint requires authentication; role/ownership rules
// are enforced in tokenService/counterService against the database.
router.use(authMiddleware);

// Joining a queue is for customers (role "user") only.
router.post(
  "/join",
  authorizeRoles("user"),
  [body("serviceId").isString().notEmpty().withMessage("serviceId is required.")],
  validate,
  queueController.joinQueue
);

router.get("/my-token", queueController.getMyToken);
router.get("/my-stats", authorizeRoles("user"), queueController.getMyStats);
router.get("/my-history", queueController.getMyHistory);
router.get("/status/:serviceId", queueController.getStatus);

// Admin dashboard aggregates (Phase 6) — admin only.
router.get(
  "/admin-stats",
  authorizeRoles("admin"),
  queueController.getAdminDashboardStats
);

// Staff counter queue (Phase 6) — assigned staff, or admin with ?counterId=.
router.get(
  "/counter-queue",
  authorizeRoles("admin", "staff"),
  queueController.getCounterQueue
);

// Counter pause/resume (admin or assigned staff — service layer).
router.patch("/counters/:counterId/pause", queueController.pauseCounter);
router.patch("/counters/:counterId/resume", queueController.resumeCounter);

// QR verification (Phase 8) — staff (assigned counter service) or
// admin; rate-limited; never changes queue status.
router.post(
  "/verify-qr",
  authorizeRoles("admin", "staff"),
  qrRateLimit,
  queueController.verifyQr
);

router.get("/:tokenId", queueController.getToken);
router.patch("/:tokenId/cancel", queueController.cancelToken);

// Staff controls (admin or authorized staff — service layer).
router.post(
  "/:tokenId/call",
  authorizeRoles("admin", "staff"),
  [body("counterId").optional({ values: "null" }).isString()],
  validate,
  queueController.callToken
);
router.post(
  "/:tokenId/complete",
  authorizeRoles("admin", "staff"),
  queueController.completeToken
);
router.post(
  "/:tokenId/skip",
  authorizeRoles("admin", "staff"),
  queueController.skipToken
);

module.exports = router;
