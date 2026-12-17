const counterService = require("../services/counterService");

/** Counter management endpoints (Phase 4). Thin HTTP layer. */

async function createCounter(req, res, next) {
  try {
    const { name, counterCode, serviceId, assignedStaffId } = req.body;
    const counter = await counterService.createCounter({
      name,
      counterCode,
      serviceId,
      assignedStaffId,
    });
    res.status(201).json({
      success: true,
      message: "Counter created successfully",
      data: { counter: await counterService.presentCounter(counter, req.user) },
    });
  } catch (error) {
    next(error);
  }
}

async function listCounters(req, res, next) {
  try {
    const { counters, pagination } = await counterService.listCounters(
      req.user,
      {
        serviceId: req.query.serviceId,
        search: req.query.search,
        status: req.query.status,
        page: req.query.page,
        limit: req.query.limit,
      }
    );
    res.json({
      success: true,
      message: "Counters fetched successfully",
      data: { counters, pagination },
    });
  } catch (error) {
    next(error);
  }
}

async function assignStaff(req, res, next) {
  try {
    const counter = await counterService.assignStaff(
      req.params.id,
      req.body ? req.body.staffId : null
    );
    res.json({
      success: true,
      message: counter.assignedStaff
        ? "Staff member assigned to counter successfully"
        : "Staff member unassigned from counter successfully",
      data: { counter: await counterService.presentCounter(counter, req.user) },
    });
  } catch (error) {
    next(error);
  }
}

async function getCounter(req, res, next) {
  try {
    const counter = await counterService.getCounterOr404(req.params.id);
    res.json({
      success: true,
      message: "Counter fetched successfully",
      data: { counter: await counterService.presentCounter(counter, req.user) },
    });
  } catch (error) {
    next(error);
  }
}

async function updateCounter(req, res, next) {
  try {
    const counter = await counterService.updateCounter(req.params.id, req.body);
    res.json({
      success: true,
      message: "Counter updated successfully",
      data: { counter: await counterService.presentCounter(counter, req.user) },
    });
  } catch (error) {
    next(error);
  }
}

async function updateCounterStatus(req, res, next) {
  try {
    const counter = await counterService.changeCounterStatus(
      req.params.id,
      req.body.status,
      req.user
    );
    res.json({
      success: true,
      message: `Counter is now ${counter.status}`,
      data: { counter: await counterService.presentCounter(counter, req.user) },
    });
  } catch (error) {
    next(error);
  }
}

async function deleteCounter(req, res, next) {
  try {
    const { counter, deactivated } = await counterService.deleteCounter(
      req.params.id
    );
    res.json({
      success: true,
      message: deactivated
        ? "Counter has token history, so it was deactivated and unassigned instead of deleted."
        : "Counter deleted successfully",
      data: {
        counter: await counterService.presentCounter(counter, req.user),
        deactivated,
      },
    });
  } catch (error) {
    next(error);
  }
}

module.exports = {
  createCounter,
  listCounters,
  assignStaff,
  getCounter,
  updateCounter,
  updateCounterStatus,
  deleteCounter,
};
