const Token = require("../models/Token");
const Counter = require("../models/Counter");
const Service = require("../models/Service");
const { EVENTS, rooms } = require("../socket/socketEvents");
const {
  presentToken,
  getQueueStatus,
  effectiveAverageServiceTime,
} = require("./queueService");
const { estimateWaitingTime } = require("./waitingTimeService");
const { getAdminStats } = require("./adminStatsService");

/**
 * Real-time emission layer (Phase 6).
 *
 * Business services call these helpers ONLY after the MongoDB
 * operation has succeeded. MongoDB + REST remain the source of
 * truth; socket events are notifications carrying the freshly
 * recalculated live numbers. If Socket.io was never initialised
 * (e.g. a script context) every helper is a safe no-op.
 *
 * Position/wait updates are diffed against a snapshot captured
 * before the mutation, so users are only notified when their own
 * numbers actually changed — no duplicate spam per operation.
 */

let io = null;

function initRealtime(socketServer) {
  io = socketServer;
}

function getIO() {
  return io;
}

function roomSize(room) {
  if (!io) return 0;
  const set = io.sockets.adapter.rooms.get(room);
  return set ? set.size : 0;
}

/** Snapshot of waiting tokens' live numbers, keyed by token id. */
async function captureWaitingSnapshot(serviceId, queueDate) {
  if (!io) return null;
  try {
    const [service, waiting, servingCount, activeCounters] =
      await Promise.all([
        Service.findById(serviceId).select("averageServiceTime"),
        Token.find({ service: serviceId, queueDate, status: "waiting" })
          .sort({ sequenceNumber: 1 })
          .select("user"),
        Token.countDocuments({
          service: serviceId,
          queueDate,
          status: "serving",
        }),
        Counter.countDocuments({ service: serviceId, status: "active" }),
      ]);
    // Same estimate basis as REST presentToken (effective average,
    // null when no counter can call) so diffing never disagrees
    // with the payload numbers.
    const effective = service
      ? await effectiveAverageServiceTime(service)
      : null;
    const snapshot = new Map();
    waiting.forEach((token, index) => {
      const peopleAhead = index + servingCount;
      snapshot.set(token._id.toString(), {
        userId: token.user.toString(),
        position: index + 1,
        peopleAhead,
        estimatedWaitingTime:
          activeCounters > 0 && effective
            ? estimateWaitingTime(peopleAhead, effective.minutes)
            : null,
      });
    });
    return snapshot;
  } catch (error) {
    console.error("[QueueLess] realtime snapshot failed:", error.message);
    return null;
  }
}

function publicToken(presented) {
  if (!presented) return null;
  const { userId, ...rest } = presented;
  return rest;
}

function basePayload(action, extra = {}) {
  return {
    action,
    timestamp: new Date().toISOString(),
    ...extra,
  };
}

/**
 * Emit all notifications for a token lifecycle change.
 * action: joined | called | completed | cancelled | skipped
 */
async function emitQueueChange({ action, token, counterId, previousSnapshot }) {
  if (!io || !token) return;
  try {
    const serviceId = token.service.toString();
    const effectiveCounterId = counterId
      ? counterId.toString()
      : token.counter
        ? token.counter.toString()
        : null;
    const [presented, queue] = await Promise.all([
      presentToken(token),
      getQueueStatus(serviceId),
    ]);
    const sharedToken = publicToken(presented);
    const emitted = new Set();
    const emit = (room, event, payload) => {
      const key = `${room}|${event}|${token._id}`;
      if (emitted.has(key)) return;
      emitted.add(key);
      io.to(room).emit(event, { event, ...payload });
    };

    // 1) The token owner gets the specific lifecycle event.
    const ownerEvent = {
      joined: EVENTS.QUEUE_JOINED,
      called: EVENTS.QUEUE_TOKEN_CALLED,
      completed: EVENTS.QUEUE_TOKEN_COMPLETED,
      cancelled: EVENTS.QUEUE_TOKEN_CANCELLED,
      skipped: EVENTS.QUEUE_TOKEN_SKIPPED,
    }[action];
    const ownerRoom = rooms.user(token.user.toString());
    if (ownerEvent) {
      emit(
        ownerRoom,
        ownerEvent,
        basePayload(action, {
          serviceId,
          counterId: effectiveCounterId,
          token: presented,
          queue,
        })
      );
    }
    emit(
      ownerRoom,
      EVENTS.QUEUE_STATUS_UPDATED,
      basePayload(action, {
        serviceId,
        counterId: effectiveCounterId,
        token: presented,
        queue,
      })
    );

    // Keep the owner's sockets in/out of the service room so future
    // service-wide updates reach exactly the people in that queue.
    if (action === "joined") {
      io.in(ownerRoom).socketsJoin(rooms.service(serviceId));
    }
    if (["completed", "cancelled", "skipped"].includes(action)) {
      io.in(ownerRoom).socketsLeave(rooms.service(serviceId));
    }

    // 2) Affected waiting users: only when their numbers changed.
    if (previousSnapshot) {
      const service = await Service.findById(serviceId).select(
        "averageServiceTime"
      );
      const [waiting, servingCount, activeCounters, effective] =
        await Promise.all([
          Token.find({
            service: serviceId,
            queueDate: token.queueDate,
            status: "waiting",
          }).sort({ sequenceNumber: 1 }),
          Token.countDocuments({
            service: serviceId,
            queueDate: token.queueDate,
            status: "serving",
          }),
          Counter.countDocuments({ service: serviceId, status: "active" }),
          service ? effectiveAverageServiceTime(service) : null,
        ]);
      for (const [index, waitingToken] of waiting.entries()) {
        const before = previousSnapshot.get(waitingToken._id.toString());
        if (!before) continue;
        const peopleAhead = index + servingCount;
        const now = {
          position: index + 1,
          peopleAhead,
          estimatedWaitingTime:
            activeCounters > 0 && effective
              ? estimateWaitingTime(peopleAhead, effective.minutes)
              : null,
        };
        const positionChanged = before.position !== now.position;
        const waitChanged =
          before.peopleAhead !== now.peopleAhead ||
          before.estimatedWaitingTime !== now.estimatedWaitingTime;
        if (!positionChanged && !waitChanged) continue;
        const userRoom = rooms.user(waitingToken.user.toString());
        if (!roomSize(userRoom)) continue;
        const presentedWaiting = await presentToken(waitingToken);
        const payload = basePayload(action, {
          serviceId,
          counterId: effectiveCounterId,
          token: presentedWaiting,
          queue,
        });
        if (positionChanged) emit(userRoom, EVENTS.QUEUE_POSITION_UPDATED, payload);
        if (waitChanged) emit(userRoom, EVENTS.QUEUE_WAIT_TIME_UPDATED, payload);
      }
    }

    // 3) Service room + public status room: token numbers only.
    emit(
      rooms.publicQueue(),
      EVENTS.QUEUE_STATUS_UPDATED,
      basePayload(action, {
        serviceId,
        counterId: effectiveCounterId,
        token: sharedToken,
        queue,
      })
    );
    emit(
      rooms.service(serviceId),
      EVENTS.QUEUE_STATUS_UPDATED,
      basePayload(action, {
        serviceId,
        counterId: effectiveCounterId,
        token: sharedToken,
        queue,
      })
    );

    // 4) Staff: the relevant counter room(s) + the staff room.
    const counterEvent = {
      called: EVENTS.COUNTER_TOKEN_CALLED,
      completed: EVENTS.COUNTER_TOKEN_COMPLETED,
      skipped: EVENTS.COUNTER_TOKEN_SKIPPED,
    }[action];
    const staffPayload = basePayload(action, {
      serviceId,
      counterId: effectiveCounterId,
      token: sharedToken,
      queue,
    });
    if (effectiveCounterId) {
      emit(rooms.counter(effectiveCounterId), EVENTS.COUNTER_QUEUE_UPDATED, staffPayload);
      if (counterEvent) {
        emit(rooms.counter(effectiveCounterId), counterEvent, staffPayload);
      }
    } else {
      // Join/cancel of a waiting token affects every counter of the
      // service; notify each counter room once.
      const counters = await Counter.find({ service: serviceId }).select("_id");
      for (const counter of counters) {
        emit(rooms.counter(counter._id.toString()), EVENTS.COUNTER_QUEUE_UPDATED, {
          ...staffPayload,
          counterId: counter._id.toString(),
        });
      }
    }
    emit(rooms.staff(), EVENTS.COUNTER_QUEUE_UPDATED, staffPayload);
    if (counterEvent) emit(rooms.staff(), counterEvent, staffPayload);

    // 5) Admins: queue + dashboard aggregates.
    if (roomSize(rooms.admins())) {
      const stats = await getAdminStats();
      const adminPayload = basePayload(action, {
        serviceId,
        counterId: effectiveCounterId,
        token: sharedToken,
        queue,
        stats,
      });
      emit(rooms.admins(), EVENTS.ADMIN_QUEUE_UPDATED, adminPayload);
      emit(rooms.admins(), EVENTS.ADMIN_DASHBOARD_UPDATED, adminPayload);
    }
  } catch (error) {
    // Real-time delivery must never break the REST operation that
    // already succeeded in MongoDB.
    console.error("[QueueLess] realtime emit failed:", error.message);
  }
}

/** Counter created/updated/status-changed/deleted notifications. */
async function emitCounterChange({ counter, action }) {
  if (!io || !counter) return;
  try {
    const serviceId = counter.service.toString();
    const counterId = counter._id.toString();
    const queue = await getQueueStatus(serviceId).catch(() => null);
    const payload = basePayload(action, {
      serviceId,
      counterId,
      counter: {
        id: counterId,
        name: counter.name,
        counterCode: counter.counterCode,
        status: counter.status,
        serviceId,
        currentTokenId: counter.currentToken
          ? counter.currentToken.toString()
          : null,
      },
      queue,
    });
    io.to(rooms.counter(counterId)).emit(EVENTS.COUNTER_STATUS_UPDATED, {
      event: EVENTS.COUNTER_STATUS_UPDATED,
      ...payload,
    });
    io.to(rooms.counter(counterId)).emit(EVENTS.COUNTER_QUEUE_UPDATED, {
      event: EVENTS.COUNTER_QUEUE_UPDATED,
      ...payload,
    });
    io.to(rooms.staff()).emit(EVENTS.COUNTER_STATUS_UPDATED, {
      event: EVENTS.COUNTER_STATUS_UPDATED,
      ...payload,
    });
    io.to(rooms.service(serviceId)).emit(EVENTS.QUEUE_STATUS_UPDATED, {
      event: EVENTS.QUEUE_STATUS_UPDATED,
      ...payload,
    });
    io.to(rooms.publicQueue()).emit(EVENTS.QUEUE_STATUS_UPDATED, {
      event: EVENTS.QUEUE_STATUS_UPDATED,
      ...payload,
    });
    if (roomSize(rooms.admins())) {
      const stats = await getAdminStats();
      io.to(rooms.admins()).emit(EVENTS.ADMIN_COUNTER_UPDATED, {
        event: EVENTS.ADMIN_COUNTER_UPDATED,
        ...payload,
        stats,
      });
      io.to(rooms.admins()).emit(EVENTS.ADMIN_DASHBOARD_UPDATED, {
        event: EVENTS.ADMIN_DASHBOARD_UPDATED,
        ...payload,
        stats,
      });
      io.to(rooms.admins()).emit(EVENTS.ADMIN_QUEUE_UPDATED, {
        event: EVENTS.ADMIN_QUEUE_UPDATED,
        ...payload,
        stats,
      });
    }
  } catch (error) {
    console.error("[QueueLess] realtime counter emit failed:", error.message);
  }
}

/** Service created/updated/deactivated notifications. */
async function emitServiceChange({ service, action }) {
  if (!io || !service) return;
  try {
    const serviceId = service._id.toString();
    const queue = await getQueueStatus(serviceId).catch(() => null);
    const serviceSummary = {
      id: serviceId,
      name: service.name,
      serviceCode: service.serviceCode,
      isActive: service.isActive,
    };
    const payload = basePayload(action, {
      serviceId,
      service: serviceSummary,
      queue,
    });
    io.to(rooms.service(serviceId)).emit(EVENTS.SERVICE_STATUS_UPDATED, {
      event: EVENTS.SERVICE_STATUS_UPDATED,
      ...payload,
    });
    io.to(rooms.publicQueue()).emit(EVENTS.SERVICE_STATUS_UPDATED, {
      event: EVENTS.SERVICE_STATUS_UPDATED,
      ...payload,
    });
    io.to(rooms.service(serviceId)).emit(EVENTS.QUEUE_STATUS_UPDATED, {
      event: EVENTS.QUEUE_STATUS_UPDATED,
      ...payload,
    });
    io.to(rooms.publicQueue()).emit(EVENTS.QUEUE_STATUS_UPDATED, {
      event: EVENTS.QUEUE_STATUS_UPDATED,
      ...payload,
    });
    io.to(rooms.staff()).emit(EVENTS.COUNTER_QUEUE_UPDATED, {
      event: EVENTS.COUNTER_QUEUE_UPDATED,
      ...payload,
    });
    if (roomSize(rooms.admins())) {
      const stats = await getAdminStats();
      io.to(rooms.admins()).emit(EVENTS.ADMIN_SERVICE_UPDATED, {
        event: EVENTS.ADMIN_SERVICE_UPDATED,
        ...payload,
        stats,
      });
      io.to(rooms.admins()).emit(EVENTS.ADMIN_QUEUE_UPDATED, {
        event: EVENTS.ADMIN_QUEUE_UPDATED,
        ...payload,
        stats,
      });
      io.to(rooms.admins()).emit(EVENTS.ADMIN_DASHBOARD_UPDATED, {
        event: EVENTS.ADMIN_DASHBOARD_UPDATED,
        ...payload,
        stats,
      });
    }
  } catch (error) {
    console.error("[QueueLess] realtime service emit failed:", error.message);
  }
}

/**
 * Staff assignment changed (Phase 7): tell the affected staff member
 * (their console refetches /api/staff/my-queue), the staff room and
 * admins. Room membership itself is synced separately via
 * syncStaffCounterRooms.
 */
async function emitStaffAssignmentChanged({ staffId, counter, action }) {
  // Phase 8: persistent notification regardless of socket state
  // (lazy require avoids a module cycle with notificationService).
  if (staffId) {
    require("./notificationService")
      .notifyStaffAssignment(staffId, counter)
      .catch(() => {});
  }
  if (!io || !staffId) return;
  try {
    const payload = basePayload(action || "assignment_changed", {
      staffId: staffId.toString(),
      counterId: counter ? counter._id.toString() : null,
      serviceId: counter ? counter.service.toString() : null,
      counter: counter
        ? {
            id: counter._id.toString(),
            name: counter.name,
            counterCode: counter.counterCode,
            status: counter.status,
            serviceId: counter.service.toString(),
          }
        : null,
    });
    io.to(rooms.user(staffId.toString())).emit(
      EVENTS.STAFF_ASSIGNMENT_CHANGED,
      { event: EVENTS.STAFF_ASSIGNMENT_CHANGED, ...payload }
    );
    io.to(rooms.staff()).emit(EVENTS.STAFF_ASSIGNMENT_CHANGED, {
      event: EVENTS.STAFF_ASSIGNMENT_CHANGED,
      ...payload,
    });
    if (roomSize(rooms.admins())) {
      const stats = await getAdminStats();
      io.to(rooms.admins()).emit(EVENTS.ADMIN_COUNTER_UPDATED, {
        event: EVENTS.ADMIN_COUNTER_UPDATED,
        ...payload,
        stats,
      });
      io.to(rooms.admins()).emit(EVENTS.ADMIN_DASHBOARD_UPDATED, {
        event: EVENTS.ADMIN_DASHBOARD_UPDATED,
        ...payload,
        stats,
      });
    }
  } catch (error) {
    console.error(
      "[QueueLess] realtime assignment emit failed:",
      error.message
    );
  }
}

/**
 * System settings changed (Phase 7). Admins get the full settings;
 * the public room gets only the public subset (app name, joining /
 * maintenance flags) so customer pages can show the banner and
 * disable joining live.
 */
async function emitSettingsUpdated(settings) {
  if (!io || !settings) return;
  try {
    const publicSettings =
      typeof settings.toPublicJSON === "function"
        ? settings.toPublicJSON()
        : settings;
    const fullSettings =
      typeof settings.toSafeJSON === "function"
        ? settings.toSafeJSON()
        : settings;
    io.to(rooms.publicQueue()).emit(EVENTS.SETTINGS_UPDATED, {
      event: EVENTS.SETTINGS_UPDATED,
      ...basePayload("settings_updated", { settings: publicSettings }),
    });
    io.to(rooms.staff()).emit(EVENTS.SETTINGS_UPDATED, {
      event: EVENTS.SETTINGS_UPDATED,
      ...basePayload("settings_updated", { settings: fullSettings }),
    });
    io.to(rooms.admins()).emit(EVENTS.SETTINGS_UPDATED, {
      event: EVENTS.SETTINGS_UPDATED,
      ...basePayload("settings_updated", { settings: fullSettings }),
    });
  } catch (error) {
    console.error("[QueueLess] realtime settings emit failed:", error.message);
  }
}

/** Move a staff member's live sockets when their assignment changes. */
function syncStaffCounterRooms(staffId, counter) {
  if (!io || !staffId) return;
  const userRoom = rooms.user(staffId.toString());
  // Leave every counter/service room, then join the current ones.
  // (Staff sockets are also in user:/staff rooms, which stay.)
  const sockets = io.sockets.adapter.rooms.get(userRoom);
  if (!sockets) return;
  for (const socketId of sockets) {
    const socket = io.sockets.sockets.get(socketId);
    if (!socket) continue;
    for (const room of [...socket.rooms]) {
      if (room.startsWith("counter:") || room.startsWith("service:")) {
        socket.leave(room);
      }
    }
    if (counter) {
      socket.join(rooms.counter(counter._id.toString()));
      socket.join(rooms.service(counter.service.toString()));
    }
  }
}

module.exports = {
  initRealtime,
  getIO,
  captureWaitingSnapshot,
  emitQueueChange,
  emitCounterChange,
  emitServiceChange,
  emitStaffAssignmentChanged,
  emitSettingsUpdated,
  syncStaffCounterRooms,
};
