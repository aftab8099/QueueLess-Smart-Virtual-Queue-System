const express = require("express");
const healthRoutes = require("./healthRoutes");
const authRoutes = require("./authRoutes");
const userRoutes = require("./userRoutes");
const serviceRoutes = require("./serviceRoutes");
const counterRoutes = require("./counterRoutes");
const queueRoutes = require("./queueRoutes");
const adminRoutes = require("./adminRoutes");
const staffRoutes = require("./staffRoutes");
const settingsRoutes = require("./settingsRoutes");
const notificationRoutes = require("./notificationRoutes");

const router = express.Router();

/**
 * Central API router. All route modules mount under /api.
 */
router.use("/", healthRoutes);
router.use("/auth", authRoutes);
router.use("/users", userRoutes);
router.use("/services", serviceRoutes);
router.use("/counters", counterRoutes);
router.use("/queue", queueRoutes);
router.use("/admin", adminRoutes);
router.use("/staff", staffRoutes);
router.use("/settings", settingsRoutes);
router.use("/notifications", notificationRoutes);

module.exports = router;
