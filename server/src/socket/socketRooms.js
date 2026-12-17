const mongoose = require("mongoose");
const Counter = require("../models/Counter");
const Token = require("../models/Token");
const { getQueueDate } = require("../utils/queueDate");
const { rooms } = require("./socketEvents");

/**
 * Room authorization (Phase 6).
 * Rooms are joined server-side from the verified session. Clients
 * may *request* a room via `room:join`, but every request is checked
 * here against the database — a user can never join another user's
 * private room, the admins room, or a counter they are not assigned
 * to, no matter what ids they send.
 */

async function assignedCounter(userId) {
  return Counter.findOne({ assignedStaff: userId });
}

async function activeServiceIds(userId) {
  const tokens = await Token.find({
    user: userId,
    queueDate: getQueueDate(),
    status: { $in: ["waiting", "serving"] },
  }).select("service");
  return [...new Set(tokens.map((t) => t.service.toString()))];
}

/** Rooms a socket joins automatically right after connecting. */
async function getAutoRooms(user) {
  const list = [rooms.user(user.id), rooms.publicQueue()];
  if (user.role === "admin") {
    list.push(rooms.admins());
  } else if (user.role === "staff") {
    list.push(rooms.staff());
    const counter = await assignedCounter(user.id);
    if (counter) {
      list.push(rooms.counter(counter._id.toString()));
      list.push(rooms.service(counter.service.toString()));
    }
  } else {
    for (const serviceId of await activeServiceIds(user.id)) {
      list.push(rooms.service(serviceId));
    }
  }
  return list;
}

/**
 * May this user join this room? Returns { ok } or { ok:false, error }.
 * Admins use the admins room for everything (they are not auto-joined
 * to every service room), but may explicitly join a service/counter
 * room for inspection.
 */
async function canJoinRoom(user, room) {
  if (typeof room !== "string" || room.length > 80) {
    return { ok: false, error: "Invalid room." };
  }
  if (room === "queue:public") {
    // Any authenticated socket; payloads contain no private data.
    return { ok: true };
  }
  if (room === "admins") {
    return user.role === "admin"
      ? { ok: true }
      : { ok: false, error: "Only admins can join the admins room." };
  }
  if (room === "staff") {
    return user.role === "staff" || user.role === "admin"
      ? { ok: true }
      : { ok: false, error: "Only staff can join the staff room." };
  }
  const match = /^(user|service|counter):([A-Za-z0-9-]+)$/.exec(room);
  if (!match) return { ok: false, error: "Invalid room." };
  const [, kind, id] = match;
  if (!mongoose.isValidObjectId(id)) {
    return { ok: false, error: "Invalid room id." };
  }
  if (kind === "user") {
    return id === user.id
      ? { ok: true }
      : { ok: false, error: "You cannot join another user's room." };
  }
  if (user.role === "admin") return { ok: true };
  if (kind === "counter") {
    if (user.role !== "staff") {
      return { ok: false, error: "Only assigned staff can join a counter room." };
    }
    const counter = await assignedCounter(user.id);
    return counter && counter._id.toString() === id
      ? { ok: true }
      : { ok: false, error: "You are not assigned to this counter." };
  }
  // service room
  if (user.role === "staff") {
    const counter = await assignedCounter(user.id);
    return counter && counter.service.toString() === id
      ? { ok: true }
      : { ok: false, error: "Your counter does not serve this service." };
  }
  const services = await activeServiceIds(user.id);
  return services.includes(id)
    ? { ok: true }
    : {
        ok: false,
        error: "Join this queue first to receive its live updates.",
      };
}

module.exports = { getAutoRooms, canJoinRoom, assignedCounter, activeServiceIds };
