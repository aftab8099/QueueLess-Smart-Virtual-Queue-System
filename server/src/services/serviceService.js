const Service = require("../models/Service");
const Counter = require("../models/Counter");
const Token = require("../models/Token");
const User = require("../models/User");
const ApiError = require("../utils/ApiError");
const { getServiceOr404, serviceQueueSummaries } = require("./queueService");
const realtime = require("../utils/emitQueueEvents");

/**
 * Service catalogue management (Phase 4, extended Phase 7).
 * serviceCode/tokenPrefix can only change before any token exists
 * for the service, so issued token numbers never become ambiguous.
 * Deleting a service with tokens/counters deactivates it instead.
 * Creating a service without averageServiceTime uses the system
 * default from settings (Phase 7).
 */

async function createService(data, createdBy) {
  const payload = { ...data };
  if (
    payload.averageServiceTime === undefined ||
    payload.averageServiceTime === null ||
    payload.averageServiceTime === ""
  ) {
    const { getSettings } = require("./settingsService");
    const settings = await getSettings();
    payload.averageServiceTime = settings.defaultAverageServiceTime;
  }
  if (!payload.tokenPrefix) delete payload.tokenPrefix;
  try {
    const service = await Service.create({ ...payload, createdBy });
    await realtime.emitServiceChange({ service, action: "service_created" });
    return service;
  } catch (error) {
    if (error.code === 11000) {
      throw new ApiError(409, "A service with this code already exists.");
    }
    throw error;
  }
}

async function listServices({ includeInactive, viewer } = {}) {
  const filter = includeInactive ? {} : { isActive: true };
  const services = await Service.find(filter).sort({ name: 1 });
  const summaries = await serviceQueueSummaries(services);
  // Associated counters per service (Phase 7). Assigned staff names
  // are included only for admin viewers (includeInactive is already
  // admin-gated at the controller); public/customer lists never
  // expose staff identity.
  const counters = await Counter.find({
    service: { $in: services.map((s) => s._id) },
  }).sort({ counterCode: 1 });
  const showStaff = Boolean(viewer && viewer.role === "admin");
  const staffIds = counters.map((c) => c.assignedStaff).filter(Boolean);
  const staffDocs =
    showStaff && staffIds.length
      ? await User.find({ _id: { $in: staffIds } }).select("fullName email")
      : [];
  const staffById = new Map(staffDocs.map((u) => [u._id.toString(), u]));
  const countersByService = new Map();
  for (const counter of counters) {
    const key = counter.service.toString();
    if (!countersByService.has(key)) countersByService.set(key, []);
    const staff =
      showStaff && counter.assignedStaff
        ? staffById.get(counter.assignedStaff.toString())
        : null;
    countersByService.get(key).push({
      id: counter._id.toString(),
      name: counter.name,
      counterCode: counter.counterCode,
      status: counter.status,
      assignedStaff: staff
        ? { id: staff._id.toString(), fullName: staff.fullName, email: staff.email }
        : null,
    });
  }
  return services.map((s) => ({
    ...s.toSafeJSON(),
    queue: summaries.get(s._id.toString()),
    counters: countersByService.get(s._id.toString()) || [],
  }));
}

async function updateService(serviceId, updates) {
  const service = await getServiceOr404(serviceId);

  const codeChange =
    updates.serviceCode &&
    updates.serviceCode.toUpperCase() !== service.serviceCode;
  const prefixChange =
    updates.tokenPrefix &&
    updates.tokenPrefix.toUpperCase() !== service.tokenPrefix;
  if (codeChange || prefixChange) {
    const tokenCount = await Token.countDocuments({ service: service._id });
    if (tokenCount > 0) {
      throw new ApiError(
        409,
        "Service code and token prefix cannot change after tokens have been issued for this service."
      );
    }
  }

  for (const field of [
    "name",
    "description",
    "serviceCode",
    "tokenPrefix",
    "averageServiceTime",
    "isActive",
  ]) {
    if (updates[field] !== undefined) service[field] = updates[field];
  }

  try {
    await service.save();
  } catch (error) {
    if (error.code === 11000) {
      throw new ApiError(409, "A service with this code already exists.");
    }
    throw error;
  }
  await realtime.emitServiceChange({ service, action: "service_updated" });
  return service;
}

async function deleteService(serviceId) {
  const service = await getServiceOr404(serviceId);
  const [tokenCount, counterCount] = await Promise.all([
    Token.countDocuments({ service: service._id }),
    Counter.countDocuments({ service: service._id }),
  ]);
  if (tokenCount > 0 || counterCount > 0) {
    service.isActive = false;
    await service.save();
    await realtime.emitServiceChange({ service, action: "service_deactivated" });
    return { service, deactivated: true };
  }
  await service.deleteOne();
  await realtime.emitServiceChange({ service, action: "service_deleted" });
  return { service, deactivated: false };
}

module.exports = { createService, listServices, updateService, deleteService };
