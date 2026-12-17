const express = require("express");
const settingsController = require("../controllers/settingsController");

const router = express.Router();

// Public subset only (app name, joining/maintenance flags).
router.get("/public", settingsController.getPublicSettings);

module.exports = router;
