const User = require("../models/User");
const Counter = require("../models/Counter");
const Service = require("../models/Service");
const Token = require("../models/Token");
const ApiError = require("../utils/ApiError");
const { assertObjectId, presentToken } = require("./queueService");
const realtime = require("../utils/emitQueueEvents");

/**
 * Admin management operations (Phase 7): staff accounts and the
 * system-wide token search. Every caller is an authenticated admin
 * (route middleware); this layer additionally enforces resource
 * rules. Password hashes never leave the database (select: false).
 */

function escapeRegExp(value) {
  return String(value).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function parsePagination(query, defaultLimit = 20) {
  const page = Math.max(1, parseInt(query.page, 10) || 1);
  const limit = Math.min(100, Math.max(1, parseInt(query.limit, 10) || defaultLimit));
  return { page, limit };
}

async function presentStaffMember(user) {
  const counter = await Counter.findOne({ assignedStaff: user._id });
  const service = counter ? await Service.findById(counter.service) : null;
  return {
    id: user._id.toString(),
    fullName: user.fullName,
    email: user.email,
    role: user.role,
    isActive: user.isActive,
    createdAt: user.createdAt,
    updatedAt: user.updatedAt,
    assignedCounter: counter
      ? {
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
        }
      : null,
  };
}

async function listStaff(query = {}) {
  const filter = { role: "staff" };
  if (query.status === "active") filter.isActive = true;
  if (query.status === "inactive") filter.isActive = false;
  if (query.search) {
    const pattern = new RegExp(escapeRegExp(query.search.trim()), "i");
    filter.$or = [{ fullName: pattern }, { email: pattern }];
  }
  const { page, limit } = parsePagination(query);
  const [total, staff] = await Promise.all([
    User.countDocuments(filter),
    User.find(filter)
      .sort({ createdAt: -1 })
      .skip((page - 1) * limit)
      .limit(limit),
  ]);
  return {
    staff: await Promise.all(staff.map(presentStaffMember)),
    pagination: {
      page,
      limit,
      total,
      totalPages: Math.max(1, Math.ceil(total / limit)),
    },
  };
}

async function createStaff({ fullName, email, temporaryPassword }) {
  const existing = await User.findOne({ email: email.toLowerCase() });
  if (existing) {
    throw new ApiError(409, "An account with this email already exists.");
  }
  try {
    // Role is forced to staff here — the request body can never
    // choose a role. Password hashing happens in the User model.
    const user = await User.create({
      fullName,
      email,
      password: temporaryPassword,
      role: "staff",
      isActive: true,
    });
    return presentStaffMember(user);
  } catch (error) {
    if (error.code === 11000) {
      throw new ApiError(409, "An account with this email already exists.");
    }
    throw error;
  }
}

async function getStaffOr404(staffId) {
  assertObjectId(staffId, "staff id");
  const user = await User.findById(staffId);
  if (!user || user.role !== "staff") {
    throw new ApiError(404, "Staff member not found.");
  }
  return user;
}

/**
 * Edit a staff member. Only fullName and an admin password reset
 * (newPassword) are editable; email is the login identity and stays
 * fixed (documented in README).
 */
async function updateStaff(staffId, { fullName, newPassword }) {
  const user = await getStaffOr404(staffId);
  if (fullName !== undefined) user.fullName = fullName;
  if (newPassword !== undefined) user.password = newPassword;
  await user.save();
  return presentStaffMember(user);
}

/**
 * Activate/deactivate a staff member. Deactivation safety:
 * - If their counter is currently serving a token -> 409 (finish or
 *   skip it first), so a customer is never stranded mid-service.
 * - Otherwise they are unassigned from their counter (the counter
 *   itself stays, unassigned) and live sockets are moved out of the
 *   counter room + notified.
 */
async function setStaffStatus(staffId, isActive) {
  const user = await getStaffOr404(staffId);
  if (user.isActive === isActive) {
    throw new ApiError(
      409,
      `This staff member is already ${isActive ? "active" : "inactive"}.`
    );
  }
  let unassignedCounter = null;
  if (!isActive) {
    const counter = await Counter.findOne({ assignedStaff: user._id });
    if (counter && counter.currentToken) {
      throw new ApiError(
        409,
        `${user.fullName} is currently serving a token at ${counter.name}. Complete or skip that token before deactivating this staff member.`
      );
    }
    if (counter) {
      counter.assignedStaff = null;
      await counter.save();
      unassignedCounter = counter;
    }
  }
  user.isActive = isActive;
  await user.save();
  if (unassignedCounter) {
    realtime.syncStaffCounterRooms(user._id, null);
    await realtime.emitStaffAssignmentChanged({
      staffId: user._id,
      counter: null,
      action: "staff_deactivated_unassigned",
    });
    await realtime.emitCounterChange({
      counter: unassignedCounter,
      action: "counter_unassigned",
    });
  }
  return {
    staff: await presentStaffMember(user),
    unassignedFromCounter: unassignedCounter
      ? {
          id: unassignedCounter._id.toString(),
          name: unassignedCounter.name,
          counterCode: unassignedCounter.counterCode,
        }
      : null,
  };
}

const TOKEN_STATUSES = ["waiting", "serving", "completed", "cancelled", "skipped"];

/**
 * System-wide token search for admins: token-number substring,
 * service/status filters, pagination. Includes customer name+email
 * (admin-only endpoint) and live position for waiting tokens.
 */
async function searchTokens(query = {}) {
  const filter = {};
  if (query.search) {
    filter.tokenNumber = new RegExp(escapeRegExp(query.search.trim()), "i");
  }
  if (query.serviceId) {
    assertObjectId(query.serviceId, "service id");
    filter.service = query.serviceId;
  }
  if (query.status && query.status !== "all") {
    if (!TOKEN_STATUSES.includes(query.status)) {
      throw new ApiError(
        400,
        `Invalid status filter. Use one of: all, ${TOKEN_STATUSES.join(", ")}.`
      );
    }
    filter.status = query.status;
  }
  if (query.queueDate) filter.queueDate = query.queueDate;
  const { page, limit } = parsePagination(query);
  const [total, tokens] = await Promise.all([
    Token.countDocuments(filter),
    Token.find(filter)
      .sort({ joinedAt: -1 })
      .skip((page - 1) * limit)
      .limit(limit),
  ]);
  const userIds = [...new Set(tokens.map((t) => t.user.toString()))];
  const users = userIds.length
    ? await User.find({ _id: { $in: userIds } }).select("fullName email")
    : [];
  const userById = new Map(users.map((u) => [u._id.toString(), u]));
  const presented = await Promise.all(
    tokens.map(async (token) => {
      const base = await presentToken(token);
      const customer = userById.get(token.user.toString());
      return {
        ...base,
        customer: customer
          ? { id: customer._id.toString(), fullName: customer.fullName, email: customer.email }
          : null,
      };
    })
  );
  return {
    tokens: presented,
    pagination: {
      page,
      limit,
      total,
      totalPages: Math.max(1, Math.ceil(total / limit)),
    },
  };
}

module.exports = {
  listStaff,
  createStaff,
  updateStaff,
  setStaffStatus,
  searchTokens,
  presentStaffMember,
};
