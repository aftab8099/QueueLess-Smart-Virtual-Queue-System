const tokenService = require("../services/tokenService");
const counterService = require("../services/counterService");
const { getQueueStatus } = require("../services/queueService");
const { getAdminStats } = require("../services/adminStatsService");
const qrService = require("../services/qrService");

/** Queue endpoints (Phase 4). Thin HTTP layer over tokenService. */

async function joinQueue(req, res, next) {
  try {
    const token = await tokenService.joinQueue(req.user, req.body.serviceId);
    res.status(201).json({
      success: true,
      message: "Token generated successfully",
      data: { token },
    });
  } catch (error) {
    next(error);
  }
}

async function cancelToken(req, res, next) {
  try {
    const data = await tokenService.cancelToken(req.user, req.params.tokenId);
    res.json({ success: true, message: "Token cancelled successfully", data });
  } catch (error) {
    next(error);
  }
}

async function callToken(req, res, next) {
  try {
    const data = await tokenService.callToken(
      req.user,
      req.params.tokenId,
      req.body ? req.body.counterId : undefined
    );
    res.json({ success: true, message: "Token called successfully", data });
  } catch (error) {
    next(error);
  }
}

async function completeToken(req, res, next) {
  try {
    const data = await tokenService.completeToken(req.user, req.params.tokenId);
    res.json({ success: true, message: "Token completed successfully", data });
  } catch (error) {
    next(error);
  }
}

async function skipToken(req, res, next) {
  try {
    const data = await tokenService.skipToken(req.user, req.params.tokenId);
    res.json({ success: true, message: "Token skipped successfully", data });
  } catch (error) {
    next(error);
  }
}

async function getMyToken(req, res, next) {
  try {
    const data = await tokenService.getMyActiveToken(req.user, req.query.serviceId);
    res.json({
      success: true,
      message: data.token
        ? "Active token fetched successfully"
        : "You have no active token today",
      data,
    });
  } catch (error) {
    next(error);
  }
}

async function getMyStats(req, res, next) {
  try {
    const stats = await tokenService.getMyStats(req.user);
    res.json({
      success: true,
      message: "Your queue statistics fetched successfully",
      data: stats,
    });
  } catch (error) {
    next(error);
  }
}

async function getMyHistory(req, res, next) {
  try {
    const data = await tokenService.getMyHistory(req.user, req.query);
    res.json({ success: true, message: "Token history fetched successfully", data });
  } catch (error) {
    next(error);
  }
}

async function getToken(req, res, next) {
  try {
    const token = await tokenService.getTokenForViewer(req.user, req.params.tokenId);
    res.json({ success: true, message: "Token fetched successfully", data: { token } });
  } catch (error) {
    next(error);
  }
}

async function getStatus(req, res, next) {
  try {
    const queue = await getQueueStatus(req.params.serviceId);
    res.json({
      success: true,
      message: "Queue status fetched successfully",
      data: { queue },
    });
  } catch (error) {
    next(error);
  }
}

async function pauseCounter(req, res, next) {
  try {
    const counter = await counterService.changeCounterStatus(
      req.params.counterId,
      "paused",
      req.user
    );
    res.json({
      success: true,
      message: "Counter paused. Existing waiting tokens are preserved.",
      data: { counter: await counterService.presentCounter(counter, req.user) },
    });
  } catch (error) {
    next(error);
  }
}

async function resumeCounter(req, res, next) {
  try {
    const counter = await counterService.changeCounterStatus(
      req.params.counterId,
      "active",
      req.user
    );
    res.json({
      success: true,
      message: "Counter resumed successfully",
      data: { counter: await counterService.presentCounter(counter, req.user) },
    });
  } catch (error) {
    next(error);
  }
}

async function getAdminDashboardStats(req, res, next) {
  try {
    const stats = await getAdminStats();
    res.json({
      success: true,
      message: "Admin dashboard statistics fetched successfully",
      data: { stats },
    });
  } catch (error) {
    next(error);
  }
}

async function getCounterQueue(req, res, next) {
  try {
    const data = await counterService.getCounterQueue(req.user, req.query.counterId);
    res.json({
      success: true,
      message: "Counter queue fetched successfully",
      data,
    });
  } catch (error) {
    next(error);
  }
}

async function verifyQr(req, res, next) {
  try {
    const data = await qrService.verifyQr(req.user, req.body || {});
    res.json({
      success: true,
      message: data.alreadyVerified
        ? "QR code verified (this token was already verified earlier)"
        : "QR code verified successfully",
      data,
    });
  } catch (error) {
    next(error);
  }
}

module.exports = {
  verifyQr,
  joinQueue,
  cancelToken,
  callToken,
  completeToken,
  skipToken,
  getMyToken,
  getMyStats,
  getMyHistory,
  getToken,
  getStatus,
  pauseCounter,
  resumeCounter,
  getAdminDashboardStats,
  getCounterQueue,
};
