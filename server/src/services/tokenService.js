const Token = require("../models/Token");
const Counter = require("../models/Counter");
const ApiError = require("../utils/ApiError");
const { getQueueDate } = require("../utils/queueDate");
const { allocateSequence, formatTokenNumber } = require("./sequenceService");
const realtime = require("../utils/emitQueueEvents");
const notifications = require("./notificationService");
const { ensureQrHash } = require("./qrService");
const {
  assertObjectId,
  getServiceOr404,
  liveQueueNumbers,
  clearEffectiveAverageCache,
  presentToken,
  refreshStoredPositions,
  getQueueStatus,
} = require("./queueService");

/**
 * Token lifecycle (Phase 4): join, cancel, call, complete, skip.
 *
 * Concurrency strategy (standalone-MongoDB safe, no transactions):
 * - Sequence numbers: atomic $inc (sequenceService).
 * - Duplicate active token: partial unique index -> 409.
 * - Staff actions: atomic status transitions
 *   (findOneAndUpdate with the expected current status) plus an
 *   atomic counter claim (currentToken: null -> token). If the
 *   counter claim fails after the token was claimed, the token is
 *   rolled back with a compensating update and the caller gets 409.
 *   Two staff therefore cannot serve the same token, and one
 *   counter cannot serve two tokens.
 *
 * Policy decisions (documented in README):
 * - Only role "user" can join a queue.
 * - A queue is open only when the service is active AND at least
 *   one counter for it is active; otherwise join -> 409.
 * - Skipped tokens leave the queue permanently (user rejoins for a
 *   new token).
 */

async function getTokenOr404(tokenId) {
  assertObjectId(tokenId, "token id");
  const token = await Token.findById(tokenId);
  if (!token) throw new ApiError(404, "Token not found.");
  return token;
}

async function findActiveToken(userId, serviceId, queueDate) {
  return Token.findOne({
    user: userId,
    service: serviceId,
    queueDate,
    status: { $in: ["waiting", "serving"] },
  });
}

async function joinQueue(user, serviceId) {
  // Phase 7: maintenance mode / joining switch block new tokens
  // with 503 before anything else; existing tokens are unaffected.
  const { assertJoiningAllowed } = require("./settingsService");
  await assertJoiningAllowed();
  const service = await getServiceOr404(serviceId);
  if (!service.isActive) {
    throw new ApiError(409, "This service is currently inactive.");
  }
  const queueDate = getQueueDate();

  const existing = await findActiveToken(user._id, service._id, queueDate);
  if (existing) {
    const error = new ApiError(
      409,
      `You already have an active token (${existing.tokenNumber}) for this service today.`
    );
    error.data = { token: await presentToken(existing, service, { includeQr: true }) };
    throw error;
  }

  const openCounter = await Counter.findOne({
    service: service._id,
    status: "active",
  });
  if (!openCounter) {
    throw new ApiError(
      409,
      "This queue is not open right now. No active counter is available for this service."
    );
  }

  const previousSnapshot = await realtime.captureWaitingSnapshot(
    service._id,
    queueDate
  );

  // Allocate + create, retrying only on a sequence collision
  // (should not happen with atomic $inc; unique index is the guard).
  for (let attempt = 0; attempt < 3; attempt += 1) {
    const sequenceNumber = await allocateSequence(service._id, queueDate);
    try {
      const token = await Token.create({
        tokenNumber: formatTokenNumber(service.tokenPrefix, sequenceNumber),
        tokenPrefix: service.tokenPrefix,
        sequenceNumber,
        user: user._id,
        service: service._id,
        queueDate,
        status: "waiting",
        joinedAt: new Date(),
      });
      await refreshStoredPositions(service._id, queueDate);
      const fresh = await Token.findById(token._id);
      // Record queue size ahead at join time for progress calculation.
      const numbers = await liveQueueNumbers(fresh, service);
      fresh.initialPeopleAhead = numbers.peopleAhead;
      fresh.initialPosition = numbers.position;
      await fresh.save();
      await ensureQrHash(fresh);
      const presented = await presentToken(fresh, service, { includeQr: true });
      await realtime.emitQueueChange({
        action: "joined",
        token: fresh,
        previousSnapshot,
      });
      await notifications.notifyTokenEvent("joined", fresh);
      return presented;
    } catch (error) {
      if (error.code === 11000) {
        const field = Object.keys(error.keyPattern || {}).join(",");
        if (field.includes("user")) {
          // Lost a race against a simultaneous join by the same user.
          const winner = await findActiveToken(user._id, service._id, queueDate);
          const conflict = new ApiError(
            409,
            winner
              ? `You already have an active token (${winner.tokenNumber}) for this service today.`
              : "You already have an active token for this service today."
          );
          if (winner) conflict.data = { token: await presentToken(winner, service, { includeQr: true }) };
          throw conflict;
        }
        if (attempt < 2) continue;
      }
      throw error;
    }
  }
  throw new ApiError(409, "Could not generate a token. Please try again.");
}

async function cancelToken(actor, tokenId) {
  const token = await getTokenOr404(tokenId);
  const isOwner = token.user.toString() === actor._id.toString();
  if (!isOwner && actor.role !== "admin") {
    throw new ApiError(403, "You can only cancel your own token.");
  }
  if (["completed", "cancelled", "skipped"].includes(token.status)) {
    throw new ApiError(409, `A ${token.status} token cannot be cancelled.`);
  }
  if (token.status === "serving" && actor.role !== "admin") {
    throw new ApiError(
      409,
      "Your token is currently being served and cannot be cancelled."
    );
  }

  const previousSnapshot = await realtime.captureWaitingSnapshot(
    token.service,
    token.queueDate
  );
  const updated = await Token.findOneAndUpdate(
    { _id: token._id, status: token.status },
    { $set: { status: "cancelled", cancelledAt: new Date() } },
    { returnDocument: 'after' }
  );
  if (!updated) {
    throw new ApiError(409, "Token status changed by another request. Please retry.");
  }
  if (token.status === "serving" && token.counter) {
    await Counter.findOneAndUpdate(
      { _id: token.counter, currentToken: token._id },
      { $set: { currentToken: null } }
    );
  }
  await refreshStoredPositions(token.service, token.queueDate);
  await realtime.emitQueueChange({
    action: "cancelled",
    token: updated,
    counterId: token.counter,
    previousSnapshot,
  });
  await notifications.notifyTokenEvent("cancelled", updated);
  await notifications.notifyPositionMilestones(token.service, token.queueDate);
  return {
    token: await presentToken(updated),
    queue: await getQueueStatus(token.service),
  };
}

/** Resolve which counter an actor may call tokens from. */
async function resolveCallCounter(actor, token, requestedCounterId) {
  if (actor.role === "staff") {
    const counter = await Counter.findOne({ assignedStaff: actor._id });
    if (!counter) {
      throw new ApiError(403, "You are not assigned to any counter.");
    }
    if (requestedCounterId && requestedCounterId !== counter._id.toString()) {
      throw new ApiError(403, "You can only call tokens from your assigned counter.");
    }
    if (counter.service.toString() !== token.service.toString()) {
      throw new ApiError(
        403,
        "Your assigned counter does not serve this token's service."
      );
    }
    return counter;
  }
  // Admin: explicit counter, or first free active counter of the service.
  if (requestedCounterId) {
    assertObjectId(requestedCounterId, "counter id");
    const counter = await Counter.findById(requestedCounterId);
    if (!counter) throw new ApiError(404, "Counter not found.");
    if (counter.service.toString() !== token.service.toString()) {
      throw new ApiError(400, "This counter does not serve the token's service.");
    }
    return counter;
  }
  const counter = await Counter.findOne({
    service: token.service,
    status: "active",
    currentToken: null,
  }).sort({ counterCode: 1 });
  if (!counter) {
    throw new ApiError(409, "No free active counter is available for this service.");
  }
  return counter;
}

async function callToken(actor, tokenId, requestedCounterId) {
  const token = await getTokenOr404(tokenId);
  if (token.status !== "waiting") {
    throw new ApiError(409, `Only a waiting token can be called (this token is ${token.status}).`);
  }
  // Queue order: only the earliest waiting token may be called.
  const earliest = await Token.findOne({
    service: token.service,
    queueDate: token.queueDate,
    status: "waiting",
  }).sort({ sequenceNumber: 1 });
  if (!earliest || earliest._id.toString() !== token._id.toString()) {
    throw new ApiError(
      409,
      `Queue order must be followed. ${earliest ? earliest.tokenNumber : "Another token"} is next.`
    );
  }

  const counter = await resolveCallCounter(actor, token, requestedCounterId);
  if (counter.status !== "active") {
    throw new ApiError(409, `Counter ${counter.counterCode} is ${counter.status} and cannot call tokens.`);
  }
  if (counter.currentToken) {
    throw new ApiError(409, `Counter ${counter.counterCode} is already serving a token.`);
  }

  const previousSnapshot = await realtime.captureWaitingSnapshot(
    token.service,
    token.queueDate
  );

  // 1) Atomically claim the token.
  const claimed = await Token.findOneAndUpdate(
    { _id: token._id, status: "waiting" },
    { $set: { status: "serving", calledAt: new Date(), counter: counter._id } },
    { returnDocument: 'after' }
  );
  if (!claimed) {
    throw new ApiError(409, "This token was just called by another counter.");
  }
  // 2) Atomically claim the counter; roll the token back on failure.
  const claimedCounter = await Counter.findOneAndUpdate(
    { _id: counter._id, status: "active", currentToken: null },
    { $set: { currentToken: token._id } },
    { returnDocument: 'after' }
  );
  if (!claimedCounter) {
    await Token.findOneAndUpdate(
      { _id: token._id, status: "serving", counter: counter._id },
      { $set: { status: "waiting", calledAt: null, counter: null } }
    );
    throw new ApiError(409, "This counter just started serving another token.");
  }

  await refreshStoredPositions(token.service, token.queueDate);
  await realtime.emitQueueChange({
    action: "called",
    token: claimed,
    counterId: counter._id,
    previousSnapshot,
  });
  await notifications.notifyTokenEvent("called", claimed);
  await notifications.notifyPositionMilestones(token.service, token.queueDate);
  return {
    token: await presentToken(claimed),
    queue: await getQueueStatus(token.service),
  };
}

/**
 * Call Next (Phase 7): the backend selects the earliest waiting
 * token for the staff member's assigned counter service — the
 * frontend never picks a token. Reuses callToken for all state
 * transitions, race handling and socket emission.
 */
async function callNextToken(actor) {
  if (actor.role !== "staff") {
    throw new ApiError(403, "Only staff members can call the next token.");
  }
  const counter = await Counter.findOne({ assignedStaff: actor._id });
  if (!counter) {
    throw new ApiError(
      409,
      "You are not assigned to any counter yet. Please contact your administrator."
    );
  }
  if (counter.status !== "active") {
    throw new ApiError(
      409,
      `Counter ${counter.counterCode} is ${counter.status}. Resume the counter before calling tokens.`
    );
  }
  if (counter.currentToken) {
    throw new ApiError(
      409,
      "You are already serving a token. Complete or skip it before calling the next one."
    );
  }
  const queueDate = getQueueDate();
  const next = await Token.findOne({
    service: counter.service,
    queueDate,
    status: "waiting",
  }).sort({ sequenceNumber: 1 });
  if (!next) {
    throw new ApiError(409, "No one is waiting in this queue right now.");
  }
  return callToken(actor, next._id.toString(), counter._id.toString());
}

function assertCanOperateServing(actor, token) {
  if (actor.role === "admin") return Promise.resolve();
  return Counter.findById(token.counter).then((counter) => {
    if (
      !counter ||
      !counter.assignedStaff ||
      counter.assignedStaff.toString() !== actor._id.toString()
    ) {
      throw new ApiError(
        403,
        "Only an admin or the staff member serving this token can do this."
      );
    }
  });
}

async function finishServingToken(actor, tokenId, nextStatus) {
  const token = await getTokenOr404(tokenId);
  if (token.status !== "serving") {
    throw new ApiError(
      409,
      `Only a serving token can be ${nextStatus} (this token is ${token.status}).`
    );
  }
  await assertCanOperateServing(actor, token);

  const previousSnapshot = await realtime.captureWaitingSnapshot(
    token.service,
    token.queueDate
  );
  const stampField = nextStatus === "completed" ? "completedAt" : "skippedAt";
  const updated = await Token.findOneAndUpdate(
    { _id: token._id, status: "serving" },
    { $set: { status: nextStatus, [stampField]: new Date() } },
    { returnDocument: 'after' }
  );
  if (!updated) {
    throw new ApiError(409, "Token status changed by another request. Please retry.");
  }
  if (token.counter) {
    await Counter.findOneAndUpdate(
      { _id: token.counter, currentToken: token._id },
      { $set: { currentToken: null } }
    );
  }
  await refreshStoredPositions(token.service, token.queueDate);
  await realtime.emitQueueChange({
    action: nextStatus,
    token: updated,
    counterId: token.counter,
    previousSnapshot,
  });
  if (nextStatus === "completed") clearEffectiveAverageCache(token.service);
  await notifications.notifyTokenEvent(nextStatus, updated);
  await notifications.notifyPositionMilestones(token.service, token.queueDate);
  return {
    token: await presentToken(updated),
    queue: await getQueueStatus(token.service),
  };
}

async function skipToken(actor, tokenId) {
  const token = await getTokenOr404(tokenId);
  if (token.status === "serving") {
    return finishServingToken(actor, tokenId, "skipped");
  }
  if (token.status !== "waiting") {
    throw new ApiError(409, `A ${token.status} token cannot be skipped.`);
  }
  // Waiting skip: admin, or staff assigned to a counter of this service.
  if (actor.role !== "admin") {
    const counter = await Counter.findOne({ assignedStaff: actor._id });
    if (!counter || counter.service.toString() !== token.service.toString()) {
      throw new ApiError(
        403,
        "Only an admin or staff assigned to this service can skip tokens."
      );
    }
  }
  const previousSnapshot = await realtime.captureWaitingSnapshot(
    token.service,
    token.queueDate
  );
  const updated = await Token.findOneAndUpdate(
    { _id: token._id, status: "waiting" },
    { $set: { status: "skipped", skippedAt: new Date() } },
    { returnDocument: 'after' }
  );
  if (!updated) {
    throw new ApiError(409, "Token status changed by another request. Please retry.");
  }
  await refreshStoredPositions(token.service, token.queueDate);
  await realtime.emitQueueChange({
    action: "skipped",
    token: updated,
    counterId: null,
    previousSnapshot,
  });
  await notifications.notifyTokenEvent("skipped", updated);
  await notifications.notifyPositionMilestones(token.service, token.queueDate);
  return {
    token: await presentToken(updated),
    queue: await getQueueStatus(token.service),
  };
}

async function getMyActiveToken(user, serviceId) {
  const queueDate = getQueueDate();
  const filter = {
    user: user._id,
    queueDate,
    status: { $in: ["waiting", "serving"] },
  };
  if (serviceId) {
    assertObjectId(serviceId, "service id");
    filter.service = serviceId;
  }
  const tokens = await Token.find(filter).sort({ joinedAt: 1 });
  if (!tokens.length) return { token: null, activeCount: 0, activeTokens: [] };
  return {
    token: await presentToken(tokens[0], null, { includeQr: true }),
    activeCount: tokens.length,
    activeTokens: await Promise.all(
      tokens.map((t) => presentToken(t, null, { includeQr: true }))
    ),
  };
}

const HISTORY_STATUSES = ["waiting", "serving", "completed", "cancelled", "skipped"];

async function getMyHistory(user, { page = 1, limit = 20, status } = {}) {
  const safePage = Math.max(1, parseInt(page, 10) || 1);
  const safeLimit = Math.min(100, Math.max(1, parseInt(limit, 10) || 20));
  const filter = { user: user._id };
  if (status && status !== "all") {
    if (!HISTORY_STATUSES.includes(status)) {
      throw new ApiError(
        400,
        `Invalid status filter. Use one of: all, ${HISTORY_STATUSES.join(", ")}.`
      );
    }
    filter.status = status;
  }
  const [total, tokens] = await Promise.all([
    Token.countDocuments(filter),
    Token.find(filter)
      .sort({ joinedAt: -1 })
      .skip((safePage - 1) * safeLimit)
      .limit(safeLimit),
  ]);
  return {
    tokens: await Promise.all(tokens.map((t) => presentToken(t))),
    pagination: {
      page: safePage,
      limit: safeLimit,
      total,
      totalPages: Math.max(1, Math.ceil(total / safeLimit)),
    },
  };
}

async function getTokenForViewer(actor, tokenId) {
  const token = await getTokenOr404(tokenId);
  if (token.user.toString() === actor._id.toString()) {
    return presentToken(token, null, { includeQr: true });
  }
  if (actor.role === "admin") {
    return presentToken(token);
  }
  if (actor.role === "staff") {
    const counter = await Counter.findOne({ assignedStaff: actor._id });
    if (counter && counter.service.toString() === token.service.toString()) {
      return presentToken(token);
    }
  }
  throw new ApiError(403, "You do not have permission to view this token.");
}

/**
 * Dashboard statistics for the authenticated user (Phase 5).
 * Real MongoDB aggregation over the user's own tokens only.
 */
async function getMyStats(user) {
  const rows = await Token.aggregate([
    { $match: { user: user._id } },
    { $group: { _id: "$status", count: { $sum: 1 } } },
  ]);
  const byStatus = Object.fromEntries(rows.map((r) => [r._id, r.count]));
  const waitingTokens = byStatus.waiting || 0;
  const servingTokens = byStatus.serving || 0;
  return {
    activeTokens: waitingTokens + servingTokens,
    waitingTokens,
    servingTokens,
    completedVisits: byStatus.completed || 0,
    cancelledTokens: byStatus.cancelled || 0,
    skippedTokens: byStatus.skipped || 0,
    totalVisits: rows.reduce((sum, r) => sum + r.count, 0),
  };
}

module.exports = {
  joinQueue,
  getMyStats,
  cancelToken,
  callToken,
  callNextToken,
  completeToken: (actor, tokenId) => finishServingToken(actor, tokenId, "completed"),
  skipToken,
  getMyActiveToken,
  getMyHistory,
  getTokenForViewer,
};
