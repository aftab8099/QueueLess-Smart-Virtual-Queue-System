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
 * queue sits at 90 until called. Cancelled/skipped report the
 * progress reached when they left, or null for legacy tokens that
 * predate initialPeopleAhead tracking.
 */
function computeProgressPercent(token, peopleAhead) {
  if (token.status === "serving" || token.status === "completed") return 100;
  const initial = token.initialPeopleAhead;
  if (initial === null || initial === undefined) {
    return token.status === "waiting" ? 0 : null;
  }
  if (token.status === "waiting") {
    if (initial > 0) {
      const pct = Math.round(((initial - peopleAhead) / initial) * 100);
      return Math.min(99, Math.max(0, pct));
    }
    return peopleAhead === 0 ? 90 : 0;
  }
  // cancelled / skipped: peopleAhead snapshot was stored in position
  // refresh; approximate from stored estimated wait is unreliable, so
  // report progress only when initial was 0 (was next in line).
  return initial === 0 ? 90 : null;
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
    return { position: null, peopleAhead: null, estimatedWaitingTime: 0 };
  }
  const [waitingAhead, servingCount, effective] = await Promise.all([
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
    effectiveAverageServiceTime(service),
  ]);
  const peopleAhead = waitingAhead + servingCount;
  return {
    position: waitingAhead + 1,
    peopleAhead,
    estimatedWaitingTime: estimateWaitingTime(peopleAhead, effective.minutes),
    estimateBasis: effective.basis,
    effectiveAverageServiceTime: effective.minutes,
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
  const counter =
    token.counter && token.counter.counterCode
      ? token.counter
      : token.counter
        ? await Counter.findById(token.counter)
        : null;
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
  const [waiting, servingCount] = await Promise.all([
    Token.find({ service: serviceId, queueDate, status: "waiting" }).sort({
      sequenceNumber: 1,
    }),
    Token.countDocuments({ service: serviceId, queueDate, status: "serving" }),
  ]);
  if (!waiting.length) return;
  const effective = await effectiveAverageServiceTime(service);
  const ops = waiting.map((token, index) => ({
    updateOne: {
      filter: { _id: token._id },
      update: {
        $set: {
          position: index + 1,
          estimatedWaitingTime: estimateWaitingTime(
            index + servingCount,
            effective.minutes
          ),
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
  const effective = await effectiveAverageServiceTime(service);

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
    isOpen:
      service.isActive && counters.some((c) => c.status === "active"),
    nowServing: servingTokens.map((t) => ({
      tokenNumber: t.tokenNumber,
      counterId: t.counter ? t.counter.toString() : null,
    })),
    waitingCount,
    nextToken: nextToken ? nextToken.tokenNumber : null,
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
  const effectives = await Promise.all(
    serviceDocs.map((s) => effectiveAverageServiceTime(s))
  );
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
    summaries.set(id, {
      isOpen: Boolean(service.isActive) && activeCounters > 0,
      activeCounters,
      pausedCounters: serviceCounters.filter((c) => c.status === "paused")
        .length,
      totalCounters: serviceCounters.length,
      waitingCount,
      servingCount: serving.length,
      nowServing: serving.map((t) => t.tokenNumber),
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
