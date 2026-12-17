const express = require("express");
const authMiddleware = require("../middleware/authMiddleware");
const authorizeRoles = require("../middleware/roleMiddleware");
const staffController = require("../controllers/staffController");

const router = express.Router();

// Staff-only: the assigned counter is resolved server-side from
// the authenticated staff account, never from client input.
router.use(authMiddleware, authorizeRoles("staff"));

router.get("/my-counter", staffController.getMyCounter);
router.get("/my-queue", staffController.getMyQueue);
router.post("/call-next", staffController.callNext);

module.exports = router;
