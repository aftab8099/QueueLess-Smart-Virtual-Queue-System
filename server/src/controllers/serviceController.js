const ApiError = require("../utils/ApiError");
const { getServiceOr404 } = require("../services/queueService");
const serviceService = require("../services/serviceService");

/** Service catalogue endpoints (Phase 4). Thin HTTP layer. */

async function createService(req, res, next) {
  try {
    const {
      name,
      description,
      serviceCode,
      tokenPrefix,
      averageServiceTime,
      isActive,
    } = req.body;
    const service = await serviceService.createService(
      {
        name,
        description,
        serviceCode,
        tokenPrefix,
        averageServiceTime,
        ...(isActive !== undefined ? { isActive } : {}),
      },
      req.user._id
    );
    res.status(201).json({
      success: true,
      message: "Service created successfully",
      data: { service: service.toSafeJSON() },
    });
  } catch (error) {
    next(error);
  }
}

async function listServices(req, res, next) {
  try {
    const includeInactive = req.query.includeInactive === "true";
    if (includeInactive) {
      if (!req.user) {
        throw new ApiError(401, "Authentication required. Please log in.");
      }
      if (req.user.role !== "admin") {
        throw new ApiError(403, "Only admins can view inactive services.");
      }
    }
    const services = await serviceService.listServices({
      includeInactive,
      viewer: req.user || null,
    });
    res.json({
      success: true,
      message: "Services fetched successfully",
      data: { services },
    });
  } catch (error) {
    next(error);
  }
}

async function getService(req, res, next) {
  try {
    const service = await getServiceOr404(req.params.id);
    if (!service.isActive && (!req.user || req.user.role !== "admin")) {
      throw new ApiError(404, "Service not found.");
    }
    res.json({
      success: true,
      message: "Service fetched successfully",
      data: { service: service.toSafeJSON() },
    });
  } catch (error) {
    next(error);
  }
}

async function updateService(req, res, next) {
  try {
    const service = await serviceService.updateService(req.params.id, req.body);
    res.json({
      success: true,
      message: "Service updated successfully",
      data: { service: service.toSafeJSON() },
    });
  } catch (error) {
    next(error);
  }
}

async function deleteService(req, res, next) {
  try {
    const { service, deactivated } = await serviceService.deleteService(
      req.params.id
    );
    res.json({
      success: true,
      message: deactivated
        ? "Service has existing counters or tokens, so it was deactivated instead of deleted."
        : "Service deleted successfully",
      data: { service: service.toSafeJSON(), deactivated },
    });
  } catch (error) {
    next(error);
  }
}

module.exports = {
  createService,
  listServices,
  getService,
  updateService,
  deleteService,
};
