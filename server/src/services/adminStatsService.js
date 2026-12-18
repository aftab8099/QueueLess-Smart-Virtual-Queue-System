const Token = require("../models/Token");
const Counter = require("../models/Counter");
const Service = require("../models/Service");
const User = require("../models/User");
const { getQueueDate } = require("../utils/queueDate");
const { serviceQueueSummaries } = require("./queueService");

/**
 * Admin dashboard statistics (Phase 6) — real aggregation over
 * today's tokens. Used by GET /api/queue/admin-stats for the initial
 * load and embedded in admin:dashboard_updated socket payloads.
 * Recent activity carries token numbers/services/status only, never
 * customer emails.
 */
function hourLabel(hour) {
  if (hour === 0) return "12 AM";
  if (hour === 12) return "12 PM";
  return hour < 12 ? `${hour} AM` : `${hour - 12} PM`;
}

function shiftQueueDate(queueDate, days) {
  const date = new Date(`${queueDate}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

async function getAdminStats() {
  const queueDate = getQueueDate();
  const yesterday = shiftQueueDate(queueDate, -1);
  const timeZone = process.env.QUEUE_TIMEZONE || "Asia/Kolkata";

  const [
    services,
    counters,
    statusRows,
    recent,
    joinedByHour,
    completedByHour,
    distributionRows,
    roleRows,
    completedYesterday,
    tokensYesterday,
  ] = await Promise.all([
      Service.find({}).sort({ name: 1 }),
      Counter.find({}).sort({ counterCode: 1 }),
      Token.aggregate([
        { $match: { queueDate } },
        { $group: { _id: "$status", count: { $sum: 1 } } },
      ]),
      Token.find({ queueDate }).sort({ updatedAt: -1 }).limit(10),
      Token.aggregate([
        { $match: { queueDate } },
        {
          $group: {
            _id: { $hour: { date: "$joinedAt", timezone: timeZone } },
            count: { $sum: 1 },
          },
        },
      ]),
      Token.aggregate([
        { $match: { queueDate, status: "completed", completedAt: { $ne: null } } },
        {
          $group: {
            _id: { $hour: { date: "$completedAt", timezone: timeZone } },
            count: { $sum: 1 },
          },
        },
      ]),
      Token.aggregate([
        { $match: { queueDate } },
        { $group: { _id: "$service", count: { $sum: 1 } } },
      ]),
      User.aggregate([{ $group: { _id: "$role", count: { $sum: 1 } } }]),
      Token.countDocuments({ queueDate: yesterday, status: "completed" }),
      Token.countDocuments({ queueDate: yesterday }),
    ]);
  const byRole = Object.fromEntries(roleRows.map((r) => [r._id, r.count]));

  const byStatus = Object.fromEntries(statusRows.map((r) => [r._id, r.count]));
  const summaries = await serviceQueueSummaries(services);
  const serviceById = new Map(services.map((s) => [s._id.toString(), s]));
  const distributionByService = new Map(
    distributionRows.map((r) => [r._id.toString(), r.count])
  );

  // Per-service completed-today counts for the service-wise table.
  const completedRows = await Token.aggregate([
    { $match: { queueDate, status: "completed" } },
    { $group: { _id: "$service", count: { $sum: 1 } } },
  ]);
  const completedByService = new Map(
    completedRows.map((r) => [r._id.toString(), r.count])
  );

  const staffIds = counters.map((c) => c.assignedStaff).filter(Boolean);
  const staffDocs = staffIds.length
    ? await User.find({ _id: { $in: staffIds } }).select("fullName role")
    : [];
  const staffById = new Map(staffDocs.map((u) => [u._id.toString(), u]));
  const currentTokenIds = counters.map((c) => c.currentToken).filter(Boolean);
  const currentTokens = currentTokenIds.length
    ? await Token.find({ _id: { $in: currentTokenIds } }).select(
        "tokenNumber status"
      )
    : [];
  // Only genuinely serving tokens count as a counter's current token.
  const tokenNumberById = new Map(
    currentTokens
      .filter((t) => t.status === "serving")
      .map((t) => [t._id.toString(), t.tokenNumber])
  );

  const joinedMap = new Map(joinedByHour.map((r) => [r._id, r.count]));
  const completedMap = new Map(completedByHour.map((r) => [r._id, r.count]));
  const hours = [...new Set([...joinedMap.keys(), ...completedMap.keys()])].sort(
    (a, b) => a - b
  );

  return {
    queueDate,
    // Phase 7 overview counts (real DB counts, no invented trends —
    // yesterday comparisons come from actual token records).
    totalRegisteredUsers: byRole.user || 0,
    totalUsers: roleRows.reduce((sum, r) => sum + r.count, 0),
    totalStaffMembers: byRole.staff || 0,
    totalAdmins: byRole.admin || 0,
    activeServices: services.filter((s) => s.isActive).length,
    totalServices: services.length,
    waitingTokens: byStatus.waiting || 0,
    tokensToday: statusRows.reduce((sum, r) => sum + r.count, 0),
    trends: {
      completedYesterday,
      tokensYesterday,
      completedChange: (byStatus.completed || 0) - completedYesterday,
      tokensChange:
        statusRows.reduce((sum, r) => sum + r.count, 0) - tokensYesterday,
    },
    totalWaiting: byStatus.waiting || 0,
    currentlyServing: byStatus.serving || 0,
    completedToday: byStatus.completed || 0,
    cancelledToday: byStatus.cancelled || 0,
    skippedToday: byStatus.skipped || 0,
    totalTokensToday: statusRows.reduce((sum, r) => sum + r.count, 0),
    activeCounters: counters.filter((c) => c.status === "active").length,
    totalCounters: counters.length,
    serviceWise: services.map((service) => {
      const summary = summaries.get(service._id.toString()) || {};
      return {
        service: {
          id: service._id.toString(),
          name: service.name,
          serviceCode: service.serviceCode,
          isActive: service.isActive,
        },
        isOpen: Boolean(summary.isOpen),
        waiting: summary.waitingCount || 0,
        serving: summary.servingCount || 0,
        completedToday: completedByService.get(service._id.toString()) || 0,
        activeCounters: summary.activeCounters || 0,
        totalCounters: summary.totalCounters || 0,
        nowServing: summary.nowServing || [],
        // Preserve null (closed queue) instead of masking it as 0.
        estimatedWaitForNewJoiner: summary.estimatedWaitForNewJoiner ?? null,
      };
    }),
    counters: counters.map((counter) => {
      const service = serviceById.get(counter.service.toString());
      const staff = counter.assignedStaff
        ? staffById.get(counter.assignedStaff.toString())
        : null;
      return {
        id: counter._id.toString(),
        name: counter.name,
        counterCode: counter.counterCode,
        status: counter.status,
        service: service
          ? { id: service._id.toString(), name: service.name }
          : null,
        assignedStaff: staff
          ? { id: staff._id.toString(), fullName: staff.fullName }
          : null,
        currentTokenNumber: counter.currentToken
          ? tokenNumberById.get(counter.currentToken.toString()) || null
          : null,
      };
    }),
    recentActivity: recent.map((token) => {
      const service = serviceById.get(token.service.toString());
      return {
        id: token._id.toString(),
        tokenNumber: token.tokenNumber,
        service: service ? service.name : "Service",
        status: token.status,
        joinedAt: token.joinedAt,
        completedAt: token.completedAt,
        updatedAt: token.updatedAt,
      };
    }),
    hourlyActivity: hours.map((hour) => ({
      hour,
      time: hourLabel(hour),
      joined: joinedMap.get(hour) || 0,
      completed: completedMap.get(hour) || 0,
    })),
    serviceDistribution: services.map((service) => ({
      name: service.name,
      value: distributionByService.get(service._id.toString()) || 0,
    })),
  };
}

/**
 * Admin analytics (Phase 7) — MongoDB aggregation over a queueDate
 * range (default: last 7 days including today, max 90 days).
 * Daily joined counts use queueDate; completed/cancelled/skipped
 * are the tokens of that queue day in that final/current status.
 * Peak hours bucket joinedAt in QUEUE_TIMEZONE. Average wait is the
 * real completedAt-joinedAt mean for completed tokens (null when
 * there are none — never invented).
 */
const ApiError = require("../utils/ApiError");
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

function resolveRange(query = {}) {
  const today = getQueueDate();
  const to = query.to || today;
  const from = query.from || shiftQueueDate(to, -6);
  if (!DATE_RE.test(from) || !DATE_RE.test(to)) {
    throw new ApiError(400, "Dates must use YYYY-MM-DD format.");
  }
  if (from > to) {
    throw new ApiError(400, "The 'from' date must be on or before 'to'.");
  }
  const days =
    Math.round(
      (new Date(`${to}T00:00:00Z`) - new Date(`${from}T00:00:00Z`)) / 86400000
    ) + 1;
  if (days > 90) {
    throw new ApiError(400, "Date range cannot exceed 90 days.");
  }
  const dates = [];
  for (let i = 0; i < days; i += 1) dates.push(shiftQueueDate(from, i));
  return { from, to, days, dates };
}

function serviceMatch(query) {
  if (!query || !query.serviceId) return {};
  const mongoose = require("mongoose");
  if (!mongoose.isValidObjectId(query.serviceId)) {
    throw new ApiError(400, "Invalid service id.");
  }
  return { service: new mongoose.Types.ObjectId(query.serviceId) };
}

async function getDailyAnalytics(query) {
  const { from, to, dates } = resolveRange(query);
  const rows = await Token.aggregate([
    { $match: { queueDate: { $gte: from, $lte: to }, ...serviceMatch(query) } },
    {
      $group: {
        _id: { date: "$queueDate", status: "$status" },
        count: { $sum: 1 },
      },
    },
  ]);
  const byDate = new Map(
    dates.map((date) => [
      date,
      { date, joined: 0, completed: 0, cancelled: 0, skipped: 0, waiting: 0, serving: 0 },
    ])
  );
  for (const row of rows) {
    const entry = byDate.get(row._id.date);
    if (!entry) continue;
    entry.joined += row.count;
    if (entry[row._id.status] !== undefined) entry[row._id.status] += row.count;
  }
  return { from, to, daily: [...byDate.values()] };
}

async function getServiceAnalytics(query) {
  const { from, to } = resolveRange(query);
  const [services, rows] = await Promise.all([
    Service.find({}).sort({ name: 1 }),
    Token.aggregate([
      { $match: { queueDate: { $gte: from, $lte: to }, ...serviceMatch(query) } },
      {
        $group: {
          _id: { service: "$service", status: "$status" },
          count: { $sum: 1 },
        },
      },
    ]),
  ]);
  const byService = new Map(
    services.map((s) => [
      s._id.toString(),
      {
        service: {
          id: s._id.toString(),
          name: s.name,
          serviceCode: s.serviceCode,
          isActive: s.isActive,
        },
        total: 0,
        completed: 0,
        cancelled: 0,
        skipped: 0,
        waiting: 0,
        serving: 0,
      },
    ])
  );
  for (const row of rows) {
    const entry = byService.get(row._id.service.toString());
    if (!entry) continue;
    entry.total += row.count;
    if (entry[row._id.status] !== undefined) entry[row._id.status] += row.count;
  }
  return { from, to, serviceDistribution: [...byService.values()] };
}

async function getAnalytics(query) {
  const { from, to } = resolveRange(query);
  const timeZone = process.env.QUEUE_TIMEZONE || "Asia/Kolkata";
  const match = { queueDate: { $gte: from, $lte: to }, ...serviceMatch(query) };
  const [dailyData, serviceData, statusRows, peakRows, waitRows, durationRows, waitByServiceRows, counterRows] =
    await Promise.all([
      getDailyAnalytics(query),
      getServiceAnalytics(query),
      Token.aggregate([
        { $match: match },
        { $group: { _id: "$status", count: { $sum: 1 } } },
      ]),
      Token.aggregate([
        { $match: match },
        {
          $group: {
            _id: { $hour: { date: "$joinedAt", timezone: timeZone } },
            count: { $sum: 1 },
          },
        },
        { $sort: { _id: 1 } },
      ]),
      Token.aggregate([
        {
          $match: {
            ...match,
            status: "completed",
            completedAt: { $ne: null },
            joinedAt: { $ne: null },
          },
        },
        {
          $group: {
            _id: null,
            avgWaitMs: { $avg: { $subtract: ["$completedAt", "$joinedAt"] } },
            count: { $sum: 1 },
          },
        },
      ]),
      // Phase 8: waiting time = joined -> called (time in queue
      // before service starts); service duration = called ->
      // completed. Missing timestamps are excluded, never invented.
      Token.aggregate([
        {
          $match: {
            ...match,
            calledAt: { $ne: null },
            joinedAt: { $ne: null },
          },
        },
        {
          $group: {
            _id: null,
            avgWaitMs: { $avg: { $subtract: ["$calledAt", "$joinedAt"] } },
            avgServiceMs: {
              $avg: {
                $cond: [
                  { $and: [{ $eq: ["$status", "completed"] }, { $ne: ["$completedAt", null] }] },
                  { $subtract: ["$completedAt", "$calledAt"] },
                  null,
                ],
              },
            },
            waitCount: { $sum: 1 },
            serviceCount: {
              $sum: {
                $cond: [
                  { $and: [{ $eq: ["$status", "completed"] }, { $ne: ["$completedAt", null] }] },
                  1,
                  0,
                ],
              },
            },
          },
        },
      ]),
      Token.aggregate([
        {
          $match: {
            ...match,
            calledAt: { $ne: null },
            joinedAt: { $ne: null },
          },
        },
        {
          $group: {
            _id: "$service",
            avgWaitMs: { $avg: { $subtract: ["$calledAt", "$joinedAt"] } },
            count: { $sum: 1 },
          },
        },
      ]),
      Counter.aggregate([
        { $group: { _id: "$service", counters: { $sum: 1 } } },
      ]),
    ]);
  const statusBreakdown = {
    waiting: 0,
    serving: 0,
    completed: 0,
    cancelled: 0,
    skipped: 0,
  };
  for (const row of statusRows) {
    if (statusBreakdown[row._id] !== undefined) {
      statusBreakdown[row._id] = row.count;
    }
  }
  const totalTokens = statusRows.reduce((sum, r) => sum + r.count, 0);
  const wait = waitRows[0];
  const durations = durationRows[0] || null;
  const countersByService = new Map(
    counterRows.map((r) => [r._id.toString(), r.counters])
  );
  const waitByServiceMap = new Map(
    waitByServiceRows.map((r) => [r._id.toString(), r])
  );
  const round1 = (n) => Math.round(n * 10) / 10;
  // Weekly trend: last 8 queue-weeks ending at `to` (real records).
  const weeklyTrend = [];
  for (let w = 7; w >= 0; w -= 1) {
    const weekEnd = shiftQueueDate(to, -7 * w);
    const weekStart = shiftQueueDate(weekEnd, -6);
    weeklyTrend.push({ weekStart, weekEnd, joined: 0, completed: 0 });
  }
  const weeklyRows = await Token.aggregate([
    {
      $match: {
        queueDate: { $gte: weeklyTrend[0].weekStart, $lte: to },
        ...serviceMatch(query),
      },
    },
    {
      $group: {
        _id: { date: "$queueDate", status: "$status" },
        count: { $sum: 1 },
      },
    },
  ]);
  for (const row of weeklyRows) {
    const week = weeklyTrend.find(
      (w) => row._id.date >= w.weekStart && row._id.date <= w.weekEnd
    );
    if (!week) continue;
    week.joined += row.count;
    if (row._id.status === "completed") week.completed += row.count;
  }
  return {
    from,
    to,
    daily: dailyData.daily,
    serviceDistribution: serviceData.serviceDistribution,
    statusBreakdown,
    peakHours: peakRows.map((row) => ({
      hour: row._id,
      label: hourLabel(row._id),
      joined: row.count,
    })),
    hourlyDistribution: peakRows.map((row) => ({
      hour: row._id,
      label: hourLabel(row._id),
      joined: row.count,
    })),
    weeklyTrend,
    avgWaitByService: serviceData.serviceDistribution.map((row) => {
      const waitRow = waitByServiceMap.get(row.service.id);
      return {
        service: row.service,
        avgWaitingMinutes: waitRow ? round1(waitRow.avgWaitMs / 60000) : null,
        sampleSize: waitRow ? waitRow.count : 0,
      };
    }),
    // Utilization = share of finished tokens that completed
    // (completed / (completed+cancelled+skipped)) per service,
    // with counter count for context. Labelled honestly in UI.
    serviceUtilization: serviceData.serviceDistribution.map((row) => {
      const finished = row.completed + row.cancelled + row.skipped;
      return {
        service: row.service,
        tokens: row.total,
        completed: row.completed,
        cancelled: row.cancelled,
        skipped: row.skipped,
        counters: countersByService.get(row.service.id) || 0,
        utilizationPercent:
          finished > 0 ? round1((row.completed / finished) * 100) : null,
      };
    }),
    summary: {
      totalTokens,
      ...statusBreakdown,
      completionRate:
        totalTokens > 0
          ? Math.round((statusBreakdown.completed / totalTokens) * 1000) / 10
          : null,
      averageWaitMinutes: wait
        ? Math.round((wait.avgWaitMs / 60000) * 10) / 10
        : null,
      completedSampleSize: wait ? wait.count : 0,
      // Phase 8 definitions: avgWaitingMinutes = joined->called,
      // avgServiceDurationMinutes = called->completed.
      avgWaitingMinutes:
        durations && durations.waitCount > 0
          ? round1(durations.avgWaitMs / 60000)
          : null,
      waitingSampleSize: durations ? durations.waitCount : 0,
      avgServiceDurationMinutes:
        durations && durations.serviceCount > 0 && durations.avgServiceMs !== null
          ? round1(durations.avgServiceMs / 60000)
          : null,
      serviceDurationSampleSize: durations ? durations.serviceCount : 0,
    },
  };
}

module.exports = {
  getAdminStats,
  getAnalytics,
  getDailyAnalytics,
  getServiceAnalytics,
  resolveRange,
  shiftQueueDate,
};
