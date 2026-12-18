const mongoose = require("mongoose");
const Token = require("../models/Token");
const Counter = require("../models/Counter");
const Service = require("../models/Service");
const ApiError = require("../utils/ApiError");
const { getQueueDate } = require("../utils/queueDate");
const { estimateWaitingTime } = require("./waitingTimeService");

/**
 * Queue position / presentation logic (Phase 4).
 *
 * Positions are ALWAYS computed live from the database:
 *   position    = waiting tokens ahead of me (same service + day) + 1
 *   peopleAhead = waiting tokens ahead of me + tokens being served
 * Stored position/estimatedWaitingTime snapshots are refreshed after
 * status changes, but API responses never trust them.
 */

function assertObjectId(id, label = "identifier") {
  if (!id || !mongoose.isValidObjectId(id)) {
    throw new ApiError(400, `Invalid ${label}.`);
  }
}

async function getServiceOr404(serviceId) {
  assertObjectId(serviceId, "service id");
  const service = await Service.findById(serviceId);
  if (!service) throw new ApiError(404, "Service not found.");
  return service;
}

/**
 * Progress percentage derived from real queue movement (Phase 5).
 * serving/completed = 100. Waiting: share of the people who were
 * ahead at join time that have since left the queue, capped at 99
 * (100 is reserved for being served). A token that joined an empty
 * queue sits at 90 until called. A cancelled/skipped token that had
 * already been called reached 100; one that left while waiting, and
 * legacy tokens predating initialPeopleAhead tracking, report null
 * (unknown) rather than a fabricated percentage.
 */
function computeProgressPercent(token, peopleAhead) {
  if (token.status === "serving" || token.status === "completed") return 100;
  if (token.status !== "waiting") {
    return token.calledAt ? 100 : null;
  }
  const initial = token.initialPeopleAhead;
  if (initial === null || initial === undefined) return null;
  if (initial > 0) {
    const pct = Math.round(((initial - peopleAhead) / initial) * 100);
    return Math.min(99, Math.max(0, pct));
  }
  return peopleAhead === 0 ? 90 : 0;
}

/**
 * Effective average service time (Phase 8): when at least 3 tokens
 * of this service completed today with real called→completed
 * durations, estimates use that recent actual average; otherwise
 * the configured Service.averageServiceTime. Cached 30s per
 * service/day so list responses stay cheap. The basis is exposed
 * in API payloads — estimates are never presented as exact times.
 */
const effectiveAverageCache = new Map();
const EFFECTIVE_AVERAGE_TTL_MS = 30000;

async function effectiveAverageServiceTime(service) {
  const queueDate = getQueueDate();
  const key = `${service._id}:${queueDate}`;
  const cached = effectiveAverageCache.get(key);
  if (cached && Date.now() - cached.at < EFFECTIVE_AVERAGE_TTL_MS) {
    return cached.value;
  }
  let value = {
    minutes: service.averageServiceTime,
    basis: "configured average",
    sampleSize: 0,
  };
  try {
    const rows = await Token.aggregate([
      {
        $match: {
          service: service._id,
          queueDate,
          status: "completed",
          calledAt: { $ne: null },
          completedAt: { $ne: null },
        },
      },
      {
        $group: {
          _id: null,
          avgMs: { $avg: { $subtract: ["$completedAt", "$calledAt"] } },
          count: { $sum: 1 },
        },
      },
    ]);
    if (rows[0] && rows[0].count >= 3 && rows[0].avgMs > 0) {
      value = {
        minutes: Math.max(1, Math.round((rows[0].avgMs / 60000) * 10) / 10),
        basis: "recent actual",
        sampleSize: rows[0].count,
      };
    } else if (rows[0]) {
      value.sampleSize = rows[0].count;
    }
  } catch (error) {
    console.error("[QueueLess] effective average failed:", error.message);
  }
  effectiveAverageCache.set(key, { at: Date.now(), value });
  return value;
}

/** Drop the cached effective average (called when a token completes). */
function clearEffectiveAverageCache(serviceId) {
  for (const key of [...effectiveAverageCache.keys()]) {
    if (key.startsWith(`${serviceId}:`)) effectiveAverageCache.delete(key);
  }
}

async function liveQueueNumbers(token, service) {
  if (token.status === "serving") {
    return { position: 0, peopleAhead: 0, estimatedWaitingTime: 0 };
  }
  if (token.status !== "waiting") {
    // Terminal tokens are not waiting: position/peopleAhead/estimate
    // are all null, never a misleading 0.
    return { position: null, peopleAhead: null, estimatedWaitingTime: null };
  }
  const [waitingAhead, servingCount, activeCounters, effective] =
    await Promise.all([
      Token.countDocuments({
        service: token.service,
        queueDate: token.queueDate,
        status: "waiting",
        sequenceNumber: { $lt: token.sequenceNumber },
      }),
      Token.countDocuments({
        service: token.service,
        queueDate: token.queueDate,
        status: "serving",
      }),
      Counter.countDocuments({ service: token.service, status: "active" }),
      service
        ? effectiveAverageServiceTime(service)
        : Promise.resolve(null),
    ]);
  const peopleAhead = waitingAhead + servingCount;
  // With no active counter (all paused/inactive/none) nobody can be
  // called, so a numeric estimate would be fiction: report null.
  // Position and peopleAhead stay exact either way.
  const canEstimate = activeCounters > 0 && effective;
  return {
    position: waitingAhead + 1,
    peopleAhead,
    estimatedWaitingTime: canEstimate
      ? estimateWaitingTime(peopleAhead, effective.minutes)
      : null,
    estimateBasis: effective ? effective.basis : "configured average",
    effectiveAverageServiceTime: effective ? effective.minutes : null,
  };
}

/**
 * API shape for a token, with live position/wait numbers.
 * options.includeQr attaches the owner-only QR payload/image
 * (Phase 8) — ONLY pass it for the token owner's own responses,
 * never for shared/socket/admin payloads.
 */
async function presentToken(token, serviceDoc, options = {}) {
  const service =
    serviceDoc ||
    (token.service && token.service.name
      ? token.service
      : await Service.findById(token.service));
  // Counter assignment is shown only while the token is actually
  // being served. Waiting/terminal tokens report counter: null so a
  // stale or historical counter can never read as "go to counter X".
  const counter =
    token.status !== "serving" || !token.counter
      ? null
      : token.counter.counterCode
        ? token.counter
        : await Counter.findById(token.counter);
  const numbers = await liveQueueNumbers(token, service);
  const servingTokens = await Token.find({
    service: token.service,
    queueDate: token.queueDate,
    status: "serving",
  })
    .sort({ sequenceNumber: 1 })
    .select("tokenNumber");
  return {
    id: token._id.toString(),
    tokenNumber: token.tokenNumber,
    tokenPrefix: token.tokenPrefix,
    sequenceNumber: token.sequenceNumber,
    status: token.status,
    queueDate: token.queueDate,
    position: numbers.position,
    peopleAhead: numbers.peopleAhead,
    estimatedWaitingTime: numbers.estimatedWaitingTime,
    isEstimate: true,
    estimateBasis: numbers.estimateBasis || "configured average",
    effectiveAverageServiceTime:
      numbers.effectiveAverageServiceTime ??
      (service ? service.averageServiceTime : null),
    ...(options.includeQr
      ? { qr: await require("./qrService").buildQrForOwner(token) }
      : {}),
    initialPeopleAhead: token.initialPeopleAhead ?? null,
    initialPosition: token.initialPosition ?? null,
    progressPercent: computeProgressPercent(token, numbers.peopleAhead),
    nowServing: servingTokens.map((t) => t.tokenNumber),
    service: service
      ? {
          id: service._id.toString(),
          name: service.name,
          serviceCode: service.serviceCode,
          averageServiceTime: service.averageServiceTime,
        }
      : null,
    counter: counter
      ? {
          id: counter._id.toString(),
          name: counter.name,
          counterCode: counter.counterCode,
          status: counter.status,
        }
      : null,
    userId: token.user ? token.user.toString() : null,
    joinedAt: token.joinedAt,
    calledAt: token.calledAt,
    completedAt: token.completedAt,
    cancelledAt: token.cancelledAt,
    skippedAt: token.skippedAt,
    createdAt: token.createdAt,
    updatedAt: token.updatedAt,
  };
}

/**
 * Refresh stored position/estimatedWaitingTime snapshots for the
 * waiting tokens of a service/day after a status change.
 * Best-effort: live computation in responses stays authoritative.
 */
async function refreshStoredPositions(serviceId, queueDate) {
  const service = await Service.findById(serviceId);
  if (!service) return;
  const [waiting, servingCount, activeCounters] = await Promise.all([
    Token.find({ service: serviceId, queueDate, status: "waiting" }).sort({
      sequenceNumber: 1,
    }),
    Token.countDocuments({ service: serviceId, queueDate, status: "serving" }),
    Counter.countDocuments({ service: serviceId, status: "active" }),
  ]);
  if (!waiting.length) return;
  const effective = await effectiveAverageServiceTime(service);
  const ops = waiting.map((token, index) => ({
    updateOne: {
      filter: { _id: token._id },
      update: {
        $set: {
          position: index + 1,
          // Null (not 0) when no counter can call anyone.
          estimatedWaitingTime:
            activeCounters > 0
              ? estimateWaitingTime(index + servingCount, effective.minutes)
              : null,
        },
      },
    },
  }));
  await Token.bulkWrite(ops);
}

/**
 * Public queue status for a service today. Token numbers only —
 * never other users' names or emails.
 */
async function getQueueStatus(serviceId) {
  const service = await getServiceOr404(serviceId);
  const queueDate = getQueueDate();
  const [counters, servingTokens, waitingCount, nextToken] = await Promise.all([
    Counter.find({ service: service._id }).sort({ counterCode: 1 }),
    Token.find({ service: service._id, queueDate, status: "serving" }).sort({
      sequenceNumber: 1,
    }),
    Token.countDocuments({ service: service._id, queueDate, status: "waiting" }),
    Token.findOne({ service: service._id, queueDate, status: "waiting" }).sort({
      sequenceNumber: 1,
    }),
  ]);

  const servingByCounter = new Map(
    servingTokens.map((t) => [String(t.counter), t.tokenNumber])
  );
  const peopleAheadForNewJoiner = waitingCount + servingTokens.length;
  const [effective, joining] = await Promise.all([
    effectiveAverageServiceTime(service),
    require("./settingsService").getJoiningState(),
  ]);
  // isOpen means "a new token can actually join right now": service
  // active, an active counter exists, and joining is not paused by
  // maintenance / the joining switch (joinQueue enforces all three).
  const isOpen = Boolean(
    service.isActive &&
      counters.some((c) => c.status === "active") &&
      joining.queueJoiningEnabled &&
      !joining.maintenanceMode
  );

  return {
    service: {
      id: service._id.toString(),
      name: service.name,
      serviceCode: service.serviceCode,
      tokenPrefix: service.tokenPrefix,
      averageServiceTime: service.averageServiceTime,
      isActive: service.isActive,
    },
    queueDate,
    isOpen,
    joiningEnabled: joining.queueJoiningEnabled,
    maintenanceMode: joining.maintenanceMode,
    nowServing: servingTokens.map((t) => ({
      tokenNumber: t.tokenNumber,
      counterId: t.counter ? t.counter.toString() : null,
    })),
    waitingCount,
    nextToken: nextToken ? nextToken.tokenNumber : null,
    // Hypothetical wait for a new joiner. When isOpen is false the
    // queue cannot be joined right now — clients must show the
    // closed state, not this figure (established API contract).
    estimatedWaitingTimeForNewToken: estimateWaitingTime(
      peopleAheadForNewJoiner,
      effective.minutes
    ),
    isEstimate: true,
    estimateBasis: effective.basis,
    effectiveAverageServiceTime: effective.minutes,
    pausedCounters: counters.filter((c) => c.status === "paused").length,
    counters: counters.map((c) => ({
      id: c._id.toString(),
      name: c.name,
      counterCode: c.counterCode,
      status: c.status,
      currentTokenNumber: servingByCounter.get(c._id.toString()) || null,
    })),
  };
}

/**
 * Live queue summary per service for today (Phase 5), attached to
 * GET /api/services so the service-selection UI shows real
 * availability. Token numbers only — no user private data.
 */
async function serviceQueueSummaries(serviceDocs) {
  const queueDate = getQueueDate();
  const serviceIds = serviceDocs.map((s) => s._id);
  const [counters, tokens] = await Promise.all([
    Counter.find({ service: { $in: serviceIds } }).select("service status"),
    Token.find({
      service: { $in: serviceIds },
      queueDate,
      status: { $in: ["waiting", "serving"] },
    })
      .sort({ sequenceNumber: 1 })
      .select("service status tokenNumber"),
  ]);
  const summaries = new Map();
  const [effectives, joining] = await Promise.all([
    Promise.all(serviceDocs.map((s) => effectiveAverageServiceTime(s))),
    require("./settingsService").getJoiningState(),
  ]);
  serviceDocs.forEach((service, serviceIndex) => {
    const id = service._id.toString();
    const serviceCounters = counters.filter(
      (c) => c.service.toString() === id
    );
    const activeCounters = serviceCounters.filter(
      (c) => c.status === "active"
    ).length;
    const serviceTokens = tokens.filter((t) => t.service.toString() === id);
    const waitingCount = serviceTokens.filter(
      (t) => t.status === "waiting"
    ).length;
    const serving = serviceTokens.filter((t) => t.status === "serving");
    const isOpen = Boolean(
      service.isActive &&
        activeCounters > 0 &&
        joining.queueJoiningEnabled &&
        !joining.maintenanceMode
    );
    summaries.set(id, {
      isOpen,
      joiningEnabled: joining.queueJoiningEnabled,
      maintenanceMode: joining.maintenanceMode,
      activeCounters,
      pausedCounters: serviceCounters.filter((c) => c.status === "paused")
        .length,
      totalCounters: serviceCounters.length,
      waitingCount,
      servingCount: serving.length,
      nowServing: serving.map((t) => t.tokenNumber),
      // Hypothetical (see getQueueStatus): hide when !isOpen.
      estimatedWaitForNewJoiner: estimateWaitingTime(
        waitingCount + serving.length,
        effectives[serviceIndex].minutes
      ),
      isEstimate: true,
      estimateBasis: effectives[serviceIndex].basis,
      effectiveAverageServiceTime: effectives[serviceIndex].minutes,
      queueDate,
    });
  });
  return summaries;
}

module.exports = {
  assertObjectId,
  getServiceOr404,
  effectiveAverageServiceTime,
  clearEffectiveAverageCache,
  liveQueueNumbers,
  computeProgressPercent,
  presentToken,
  refreshStoredPositions,
  getQueueStatus,
  serviceQueueSummaries,
};
