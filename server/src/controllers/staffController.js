const counterService = require("../services/counterService");
const tokenService = require("../services/tokenService");

/**
 * Staff endpoints (Phase 7). All routes sit behind authMiddleware +
 * authorizeRoles("staff"); the service layer resolves the assigned
 * counter from the database — a staff member can never address
 * another counter by sending an id.
 */

async function getMyCounter(req, res, next) {
  try {
    const data = await counterService.getCounterQueue(req.user);
    res.json({
      success: true,
      message: "Your assigned counter fetched successfully",
      data: {
        counter: data.counter,
        service: data.service,
        queueDate: data.queueDate,
        currentlyServing: data.currentlyServing,
        nextToken: data.nextToken,
        waitingCount: data.waitingCount,
        stats: data.stats,
      },
    });
  } catch (error) {
    next(error);
  }
}

async function getMyQueue(req, res, next) {
  try {
    const data = await counterService.getCounterQueue(req.user);
    res.json({
      success: true,
      message: "Your counter queue fetched successfully",
      data,
    });
  } catch (error) {
    next(error);
  }
}

async function callNext(req, res, next) {
  try {
    const data = await tokenService.callNextToken(req.user);
    res.json({
      success: true,
      message: `Token ${data.token.tokenNumber} called successfully`,
      data,
    });
  } catch (error) {
    next(error);
  }
}

module.exports = { getMyCounter, getMyQueue, callNext };
