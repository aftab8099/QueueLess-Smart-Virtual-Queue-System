const Counter = require("../models/Counter");
const Service = require("../models/Service");
const Token = require("../models/Token");
const User = require("../models/User");
const ApiError = require("../utils/ApiError");
const { assertObjectId, getServiceOr404, presentToken } = require("./queueService");
const { getQueueDate } = require("../utils/queueDate");
const realtime = require("../utils/emitQueueEvents");
const notifications = require("./notificationService");

/**
 * Counter management (Phase 4).
 * Policy: a staff member can be assigned to only ONE counter at a
 * time (service check + partial unique index). Status transitions:
 *   active  -> paused | inactive (inactive only when not serving)
 *   paused  -> active | inactive (inactive only when not serving)
 *   inactive-> active
 * Same-state and inactive -> paused are rejected with 409.
 */

const TRANSITIONS = {
  active: ["paused", "inactive"],
  paused: ["active", "inactive"],
  inactive: ["active"],
};

async function validateStaffAssignment(staffId, excludeCounterId) {
  assertObjectId(staffId, "staff id");
  const staff = await User.findById(staffId);
  if (!staff) throw new ApiError(404, "Staff member not found.");
  if (staff.role !== "staff") {
    throw new ApiError(400, "Assigned user must have the staff role.");
  }
  if (!staff.isActive) {
    throw new ApiError(409, "Cannot assign an inactive staff member.");
  }
  const existing = await Counter.findOne({
    assignedStaff: staffId,
    ...(excludeCounterId ? { _id: { $ne: excludeCounterId } } : {}),
  });
  if (existing) {
    throw new ApiError(
      409,
      `This staff member is already assigned to ${existing.name}. Unassign them first.`
    );
  }
  return staff;
}

async function getCounterOr404(counterId) {
  assertObjectId(counterId, "counter id");
  const counter = await Counter.findById(counterId);
  if (!counter) throw new ApiError(404, "Counter not found.");
  return counter;
}

async function presentCounter(counter, viewer) {
  const queueDate = getQueueDate();
  const [service, staff, currentToken, waitingCount] = await Promise.all([
    Service.findById(counter.service),
    counter.assignedStaff ? User.findById(counter.assignedStaff) : null,
    counter.currentToken ? Token.findById(counter.currentToken) : null,
    Token.countDocuments({
      service: counter.service,
      queueDate,
      status: "waiting",
    }),
  ]);
  const showStaff = viewer && viewer.role !== "user";
  return {
    id: counter._id.toString(),
    name: counter.name,
    counterCode: counter.counterCode,
    status: counter.status,
    service: service
      ? {
          id: service._id.toString(),
          name: service.name,
          serviceCode: service.serviceCode,
        }
      : null,
    assignedStaff:
      showStaff && staff
        ? {
            id: staff._id.toString(),
            fullName: staff.fullName,
            role: staff.role,
            isActive: staff.isActive,
            // Staff email is admin-only; staff viewers see names.
            ...(viewer.role === "admin" ? { email: staff.email } : {}),
          }
        : null,
    waitingCount,
    isMine: Boolean(
      viewer &&
        counter.assignedStaff &&
        counter.assignedStaff.toString() === viewer._id.toString()
    ),
    // Only a token actually in "serving" state counts; a stale
    // currentToken pointer must not read as now-serving.
    currentTokenNumber:
      currentToken && currentToken.status === "serving"
        ? currentToken.tokenNumber
        : null,
    createdAt: counter.createdAt,
    updatedAt: counter.updatedAt,
  };
}

async function createCounter({ name, counterCode, serviceId, assignedStaffId }) {
  const service = await getServiceOr404(serviceId);
  if (assignedStaffId) await validateStaffAssignment(assignedStaffId);
  try {
    const counter = await Counter.create({
      name,
      counterCode,
      service: service._id,
      assignedStaff: assignedStaffId || null,
    });
    if (counter.assignedStaff) {
      realtime.syncStaffCounterRooms(counter.assignedStaff, counter);
      await realtime.emitStaffAssignmentChanged({
        staffId: counter.assignedStaff,
        counter,
        action: "assigned",
      });
    }
    await realtime.emitCounterChange({ counter, action: "counter_created" });
    return counter;
  } catch (error) {
    if (error.code === 11000) {
      const field = Object.keys(error.keyPattern || {})[0];
      throw new ApiError(
        409,
        field === "assignedStaff"
          ? "This staff member is already assigned to another counter."
          : "A counter with this code already exists."
      );
    }
    throw error;
  }
}

async function listCounters(
  viewer,
  { serviceId, search, status, page, limit } = {}
) {
  const filter = {};
  if (serviceId) {
    assertObjectId(serviceId, "service id");
    filter.service = serviceId;
  }
  if (status && status !== "all") {
    if (!["active", "inactive", "paused"].includes(status)) {
      throw new ApiError(
        400,
        "Invalid status filter. Use one of: all, active, inactive, paused."
      );
    }
    filter.status = status;
  }
  if (search) {
    const pattern = new RegExp(
      String(search).trim().replace(/[.*+?^${}()|[\]\\]/g, "\\$&"),
      "i"
    );
    filter.$or = [{ name: pattern }, { counterCode: pattern }];
  }
  const safePage = Math.max(1, parseInt(page, 10) || 1);
  const safeLimit = Math.min(100, Math.max(1, parseInt(limit, 10) || 100));
  const [total, counters] = await Promise.all([
    Counter.countDocuments(filter),
    Counter.find(filter)
      .sort({ counterCode: 1 })
      .skip((safePage - 1) * safeLimit)
      .limit(safeLimit),
  ]);
  return {
    counters: await Promise.all(counters.map((c) => presentCounter(c, viewer))),
    pagination: {
      page: safePage,
      limit: safeLimit,
      total,
      totalPages: Math.max(1, Math.ceil(total / safeLimit)),
    },
  };
}

/**
 * Assign or unassign a staff member to/from a counter (Phase 7,
 * admin only at the route). Validates role/active/one-counter rule,
 * moves the staff member's live sockets between rooms and emits
 * staff:assignment_changed to the affected staff + admins.
 */
async function assignStaff(counterId, staffId) {
  const counter = await getCounterOr404(counterId);
  const previousStaffId = counter.assignedStaff
    ? counter.assignedStaff.toString()
    : null;
  if (staffId === null || staffId === undefined || staffId === "") {
    counter.assignedStaff = null;
  } else {
    await validateStaffAssignment(staffId, counter._id);
    counter.assignedStaff = staffId;
  }
  try {
    await counter.save();
  } catch (error) {
    if (error.code === 11000) {
      throw new ApiError(
        409,
        "This staff member is already assigned to another counter."
      );
    }
    throw error;
  }
  const nextStaffId = counter.assignedStaff
    ? counter.assignedStaff.toString()
    : null;
  if (previousStaffId && previousStaffId !== nextStaffId) {
    realtime.syncStaffCounterRooms(previousStaffId, null);
    await realtime.emitStaffAssignmentChanged({
      staffId: previousStaffId,
      counter: null,
      action: "unassigned",
    });
  }
  if (nextStaffId && nextStaffId !== previousStaffId) {
    realtime.syncStaffCounterRooms(nextStaffId, counter);
    await realtime.emitStaffAssignmentChanged({
      staffId: nextStaffId,
      counter,
      action: "assigned",
    });
  }
  await realtime.emitCounterChange({ counter, action: "counter_assigned" });
  return counter;
}

async function updateCounter(counterId, updates) {
  const counter = await getCounterOr404(counterId);
  const previousStaffId = counter.assignedStaff
    ? counter.assignedStaff.toString()
    : null;

  if (updates.serviceId && updates.serviceId !== counter.service.toString()) {
    if (counter.currentToken) {
      throw new ApiError(
        409,
        "Cannot change the service of a counter that is currently serving a token."
      );
    }
    const service = await getServiceOr404(updates.serviceId);
    counter.service = service._id;
  }
  if (updates.assignedStaffId !== undefined) {
    if (updates.assignedStaffId === null || updates.assignedStaffId === "") {
      counter.assignedStaff = null;
    } else {
      await validateStaffAssignment(updates.assignedStaffId, counter._id);
      counter.assignedStaff = updates.assignedStaffId;
    }
  }
  if (updates.name !== undefined) counter.name = updates.name;
  if (updates.counterCode !== undefined) counter.counterCode = updates.counterCode;

  try {
    await counter.save();
  } catch (error) {
    if (error.code === 11000) {
      const field = Object.keys(error.keyPattern || {})[0];
      throw new ApiError(
        409,
        field === "assignedStaff"
          ? "This staff member is already assigned to another counter."
          : "A counter with this code already exists."
      );
    }
    throw error;
  }
  if (previousStaffId && previousStaffId !== String(counter.assignedStaff || "")) {
    realtime.syncStaffCounterRooms(previousStaffId, null);
    await realtime.emitStaffAssignmentChanged({
      staffId: previousStaffId,
      counter: null,
      action: "unassigned",
    });
  }
  if (counter.assignedStaff) {
    realtime.syncStaffCounterRooms(counter.assignedStaff, counter);
    if (previousStaffId !== counter.assignedStaff.toString()) {
      await realtime.emitStaffAssignmentChanged({
        staffId: counter.assignedStaff,
        counter,
        action: "assigned",
      });
    }
  }
  await realtime.emitCounterChange({ counter, action: "counter_updated" });
  return counter;
}

function assertCanManageCounter(counter, actor) {
  if (actor.role === "admin") return;
  if (
    actor.role === "staff" &&
    counter.assignedStaff &&
    counter.assignedStaff.toString() === actor._id.toString()
  ) {
    return;
  }
  throw new ApiError(
    403,
    "Only an admin or the staff member assigned to this counter can do this."
  );
}

async function changeCounterStatus(counterId, nextStatus, actor) {
  const counter = await getCounterOr404(counterId);
  assertCanManageCounter(counter, actor);

  if (counter.status === nextStatus) {
    throw new ApiError(409, `Counter is already ${nextStatus}.`);
  }
  if (!TRANSITIONS[counter.status].includes(nextStatus)) {
    throw new ApiError(
      409,
      `Cannot move a counter from ${counter.status} to ${nextStatus}.`
    );
  }
  if (nextStatus === "inactive" && counter.currentToken) {
    throw new ApiError(
      409,
      "Cannot deactivate a counter that is currently serving a token. Complete or skip it first."
    );
  }
  // Atomic transition: only succeeds if the status is still what we read.
  const updated = await Counter.findOneAndUpdate(
    { _id: counter._id, status: counter.status },
    { $set: { status: nextStatus } },
    { returnDocument: 'after' }
  );
  if (!updated) {
    throw new ApiError(409, "Counter status changed by another request. Please retry.");
  }
  await realtime.emitCounterChange({
    counter: updated,
    action: `counter_${nextStatus}`,
  });
  // Phase 8: waiting customers hear about pause/resume persistently.
  await notifications.notifyCounterStatus(updated);
  return updated;
}

async function deleteCounter(counterId) {
  const counter = await getCounterOr404(counterId);
  if (counter.currentToken) {
    throw new ApiError(
      409,
      "Cannot delete a counter that is currently serving a token."
    );
  }
  const tokenCount = await Token.countDocuments({ counter: counter._id });
  if (tokenCount > 0) {
    // Preserve history: deactivate and unassign instead of deleting.
    const previousStaffId = counter.assignedStaff;
    counter.status = "inactive";
    counter.assignedStaff = null;
    await counter.save();
    if (previousStaffId) {
      realtime.syncStaffCounterRooms(previousStaffId, null);
      await realtime.emitStaffAssignmentChanged({
        staffId: previousStaffId,
        counter: null,
        action: "unassigned",
      });
    }
    await realtime.emitCounterChange({ counter, action: "counter_deactivated" });
    return { counter, deactivated: true };
  }
  const previousStaffId = counter.assignedStaff;
  await counter.deleteOne();
  if (previousStaffId) {
    realtime.syncStaffCounterRooms(previousStaffId, null);
    await realtime.emitStaffAssignmentChanged({
      staffId: previousStaffId,
      counter: null,
      action: "unassigned",
    });
  }
  await realtime.emitCounterChange({ counter, action: "counter_deleted" });
  return { counter, deactivated: false };
}

/**
 * Staff counter queue (Phase 6): the assigned counter's live queue.
 * Staff see their own counter; admins may pass a counterId. Waiting
 * list includes customer names (staff need to call them) — this
 * endpoint is staff/admin only, never exposed to customers.
 */
async function getCounterQueue(actor, requestedCounterId) {
  let counter;
  if (actor.role === "admin" && requestedCounterId) {
    counter = await getCounterOr404(requestedCounterId);
  } else if (actor.role === "staff") {
    counter = await Counter.findOne({ assignedStaff: actor._id });
    if (!counter) {
      throw new ApiError(
        409,
        "You are not assigned to any counter yet. Please contact your administrator."
      );
    }
    if (requestedCounterId && requestedCounterId !== counter._id.toString()) {
      throw new ApiError(403, "You can only view your assigned counter queue.");
    }
  } else if (actor.role === "admin") {
    throw new ApiError(400, "counterId is required for admin counter queue view.");
  } else {
    throw new ApiError(403, "Only staff and admins can view a counter queue.");
  }

  const queueDate = getQueueDate();
  const [service, servingToken, waitingTokens, completedToday, skippedToday] =
    await Promise.all([
      Service.findById(counter.service),
      counter.currentToken ? Token.findById(counter.currentToken) : null,
      Token.find({ service: counter.service, queueDate, status: "waiting" }).sort({
        sequenceNumber: 1,
      }),
      Token.countDocuments({
        counter: counter._id,
        queueDate,
        status: "completed",
      }),
      Token.countDocuments({
        counter: counter._id,
        queueDate,
        status: "skipped",
      }),
    ]);

  // A stale currentToken pointer (token no longer serving) is not
  // "currently serving" — present it as an empty counter.
  const servingTokenLive =
    servingToken && servingToken.status === "serving" ? servingToken : null;

  async function withCustomer(token, position) {
    if (!token) return null;
    const [presented, customer] = await Promise.all([
      presentToken(token, service),
      User.findById(token.user).select("fullName"),
    ]);
    return {
      ...presented,
      customerName: customer ? customer.fullName : "Customer",
      waitingMinutes: Math.max(
        0,
        Math.round((Date.now() - new Date(token.joinedAt).getTime()) / 60000)
      ),
      ...(position ? { position } : {}),
    };
  }

  const waitingList = [];
  for (const [index, token] of waitingTokens.entries()) {
    waitingList.push(await withCustomer(token, index + 1));
  }

  return {
    counter: await presentCounter(counter, actor),
    service: service
      ? {
          id: service._id.toString(),
          name: service.name,
          serviceCode: service.serviceCode,
          averageServiceTime: service.averageServiceTime,
          isActive: service.isActive,
        }
      : null,
    queueDate,
    currentlyServing: await withCustomer(servingTokenLive),
    nextToken: waitingList[0] || null,
    waitingList,
    waitingCount: waitingList.length,
    // Staff overview stats (Phase 7) — this counter, today.
    stats: {
      waitingCount: waitingList.length,
      servingCount: servingTokenLive ? 1 : 0,
      completedToday,
      skippedToday,
    },
  };
}

module.exports = {
  TRANSITIONS,
  validateStaffAssignment,
  getCounterOr404,
  presentCounter,
  createCounter,
  listCounters,
  assignStaff,
  updateCounter,
  assertCanManageCounter,
  changeCounterStatus,
  deleteCounter,
  getCounterQueue,
};
