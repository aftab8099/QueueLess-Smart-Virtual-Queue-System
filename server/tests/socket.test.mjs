/**
 * QueueLess Socket.io real-time tests (Phase 6).
 * Run with backend + MongoDB up:  node tests/socket.test.mjs
 * Real socket.io-client connections authenticated with the same
 * HttpOnly cookie as REST, against the real API/MongoDB. Uses a
 * unique service/counter/users per run and cleans up after itself,
 * preserving demo accounts and seeded queue data.
 */
import mongoose from "mongoose";
import bcrypt from "bcryptjs";
import { io } from "socket.io-client";

const BASE = process.env.API_BASE || "http://localhost:5000/api";
const SOCKET_URL = process.env.SOCKET_URL || "http://localhost:5000";
const MONGO = process.env.MONGODB_URI || "mongodb://127.0.0.1:27017/queueless";

let passed = 0;
let failed = 0;
function check(name, condition, detail = "") {
  if (condition) {
    passed += 1;
    console.log(`  PASS  ${name}`);
  } else {
    failed += 1;
    console.log(`  FAIL  ${name} ${detail}`);
  }
}

function makeClient() {
  let cookie = "";
  return {
    get cookie() {
      return cookie;
    },
    async request(method, path, body) {
      const response = await fetch(`${BASE}${path}`, {
        method,
        headers: {
          "Content-Type": "application/json",
          ...(cookie ? { Cookie: cookie } : {}),
        },
        body: body === undefined ? undefined : JSON.stringify(body),
      });
      const setCookie = response.headers.get("set-cookie") || "";
      const match = /queueless_token=([^;]*)/.exec(setCookie);
      if (match) cookie = match[1] ? `queueless_token=${match[1]}` : "";
      let data = null;
      try {
        data = await response.json();
      } catch {
        /* non-JSON */
      }
      return { status: response.status, data };
    },
  };
}

function connectSocket(cookie) {
  return new Promise((resolve) => {
    const socket = io(SOCKET_URL, {
      transports: ["websocket"],
      reconnection: false,
      timeout: 5000,
      extraHeaders: cookie ? { Cookie: cookie } : {},
    });
    const events = [];
    socket.onAny((event, payload) => events.push({ event, payload }));
    const timer = setTimeout(
      () => resolve({ socket, events, error: new Error("connect timeout") }),
      6000
    );
    socket.on("connect", () => {
      clearTimeout(timer);
      resolve({ socket, events, error: null });
    });
    socket.on("connect_error", (error) => {
      clearTimeout(timer);
      resolve({ socket, events, error });
    });
  });
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function waitFor(events, predicate, timeoutMs = 4000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    const found = events.find(predicate);
    if (found) return found;
    await sleep(50);
  }
  return null;
}

function roomJoin(socket, room) {
  return new Promise((resolve) => {
    socket.emit("room:join", { room }, (ack) => resolve(ack));
    setTimeout(() => resolve(null), 3000);
  });
}

const stamp = Date.now();
const suffix = stamp.toString(36).toUpperCase().slice(-5);
const serviceCode = `S${suffix}`;
const counterCode = `K${suffix}S`;
const sockets = [];

async function main() {
  console.log("QueueLess socket tests (Phase 6)\n");
  await mongoose.connect(MONGO);
  const db = mongoose.connection.db;

  // --- Setup: staff account (direct DB, like seed script) ---
  const staffEmail = `sock-staff-${stamp}@queueless.local`;
  const staffInsert = await db.collection("users").insertOne({
    fullName: "Socket Test Staff",
    email: staffEmail,
    password: await bcrypt.hash("Staff@12345", 10),
    role: "staff",
    avatar: "",
    isActive: true,
    createdAt: new Date(),
    updatedAt: new Date(),
  });
  const staffId = staffInsert.insertedId.toString();

  const admin = makeClient();
  let r = await admin.request("POST", "/auth/login", {
    email: "admin@queueless.local",
    password: "Admin@12345",
  });
  check("admin login", r.status === 200, `got ${r.status}`);

  const staff = makeClient();
  r = await staff.request("POST", "/auth/login", {
    email: staffEmail,
    password: "Staff@12345",
  });
  check("staff login", r.status === 200, `got ${r.status}`);

  r = await admin.request("POST", "/services", {
    name: `Socket Test Service ${suffix}`,
    description: "Phase 6 socket tests",
    serviceCode,
    tokenPrefix: "Z",
    averageServiceTime: 10,
  });
  check("admin creates test service", r.status === 201, `got ${r.status}`);
  const serviceId = r.data?.data?.service?.id;

  r = await admin.request("POST", "/counters", {
    name: `Socket Counter ${suffix}`,
    counterCode,
    serviceId,
    assignedStaffId: staffId,
  });
  check("admin creates counter + assigns staff", r.status === 201, `got ${r.status}`);
  const counterId = r.data?.data?.counter?.id;

  const users = {};
  for (const tag of ["a", "b", "c", "d", "f"]) {
    const client = makeClient();
    const res = await client.request("POST", "/auth/register", {
      fullName: `Socket Tester ${tag.toUpperCase()}`,
      email: `sock-${tag}-${stamp}@queueless.local`,
      password: "User@12345",
    });
    users[tag] = { client, id: res.data?.user?.id, token: null };
  }
  check("5 test users registered", Object.values(users).every((u) => u.id));

  // --- Unauthenticated socket is rejected ---
  const anon = await connectSocket("");
  sockets.push(anon.socket);
  check(
    "unauthenticated socket rejected",
    Boolean(anon.error),
    anon.error ? "" : "connected without cookie"
  );
  anon.socket.disconnect();

  // --- Authenticated sockets + auto rooms ---
  const sockA = await connectSocket(users.a.client.cookie);
  const sockB = await connectSocket(users.b.client.cookie);
  const sockC = await connectSocket(users.c.client.cookie);
  const sockStaff = await connectSocket(staff.cookie);
  const sockAdmin = await connectSocket(admin.cookie);
  sockets.push(sockA.socket, sockB.socket, sockC.socket, sockStaff.socket, sockAdmin.socket);
  check(
    "user/staff/admin sockets connect with cookie auth",
    [sockA, sockB, sockC, sockStaff, sockAdmin].every((s) => !s.error)
  );

  const readyA = await waitFor(sockA.events, (e) => e.event === "socket:ready");
  check(
    "user auto-joins own private room",
    Boolean(readyA && readyA.payload.rooms.includes(`user:${users.a.id}`))
  );
  const readyAdmin = await waitFor(sockAdmin.events, (e) => e.event === "socket:ready");
  check(
    "admin auto-joins admins room",
    Boolean(readyAdmin && readyAdmin.payload.rooms.includes("admins"))
  );
  const readyStaff = await waitFor(sockStaff.events, (e) => e.event === "socket:ready");
  check(
    "staff auto-joins staff + assigned counter rooms",
    Boolean(
      readyStaff &&
        readyStaff.payload.rooms.includes("staff") &&
        readyStaff.payload.rooms.includes(`counter:${counterId}`)
    )
  );

  // --- Room authorization ---
  let ack = await roomJoin(sockA.socket, "admins");
  check("user cannot join admins room", ack && ack.ok === false);
  ack = await roomJoin(sockA.socket, `user:${users.b.id}`);
  check("user cannot join another user's room", ack && ack.ok === false);
  ack = await roomJoin(sockA.socket, `counter:${counterId}`);
  check("user cannot join counter room", ack && ack.ok === false);
  ack = await roomJoin(sockA.socket, `service:${serviceId}`);
  check(
    "user cannot join service room before joining queue",
    ack && ack.ok === false
  );
  ack = await roomJoin(sockStaff.socket, `counter:${counterId}`);
  check("assigned staff can join counter room", ack && ack.ok === true);

  // --- Two/three users join the same queue ---
  for (const tag of ["a", "b", "c"]) {
    const res = await users[tag].client.request("POST", "/queue/join", { serviceId });
    users[tag].token = res.data?.data?.token;
  }
  check(
    "tokens generated sequentially Z-001..Z-003",
    users.a.token?.tokenNumber === "Z-001" &&
      users.b.token?.tokenNumber === "Z-002" &&
      users.c.token?.tokenNumber === "Z-003",
    JSON.stringify([users.a.token?.tokenNumber, users.b.token?.tokenNumber, users.c.token?.tokenNumber])
  );

  const joinedA = await waitFor(
    sockA.events,
    (e) => e.event === "queue:joined" && e.payload.token?.tokenNumber === "Z-001"
  );
  check("user A receives own queue:joined", Boolean(joinedA));
  const joinedB = await waitFor(
    sockB.events,
    (e) => e.event === "queue:joined" && e.payload.token?.tokenNumber === "Z-002"
  );
  check("user B receives own queue:joined", Boolean(joinedB));
  await sleep(300);
  check(
    "privacy: A never receives B/C private joined events",
    !sockA.events.some(
      (e) =>
        e.event === "queue:joined" &&
        ["Z-002", "Z-003"].includes(e.payload.token?.tokenNumber)
    )
  );
  const staffQueueEvent = await waitFor(
    sockStaff.events,
    (e) => e.event === "counter:queue_updated"
  );
  check("staff receives counter:queue_updated on join", Boolean(staffQueueEvent));
  const adminDashEvent = await waitFor(
    sockAdmin.events,
    (e) => e.event === "admin:dashboard_updated" && e.payload.stats
  );
  check(
    "admin receives admin:dashboard_updated with stats",
    Boolean(adminDashEvent && typeof adminDashEvent.payload.stats.totalWaiting === "number")
  );

  // --- Staff calls A: A notified once, B/C positions update ---
  r = await staff.request("POST", `/queue/${users.a.token.id}/call`, {});
  check("staff calls token A", r.status === 200, `got ${r.status}`);
  const calledA = await waitFor(
    sockA.events,
    (e) => e.event === "queue:token_called" && e.payload.token?.status === "serving"
  );
  check(
    "A receives queue:token_called with counter",
    Boolean(calledA && calledA.payload.token.counter?.id === counterId)
  );
  await sleep(400);
  check(
    "exactly one token_called delivered to A (no duplicates)",
    sockA.events.filter((e) => e.event === "queue:token_called").length === 1
  );
  const posB = await waitFor(
    sockB.events,
    (e) =>
      e.event === "queue:position_updated" && e.payload.token?.position === 1
  );
  check("B position updates to 1 when A is called", Boolean(posB));
  check(
    "privacy: B does not receive A's token_called",
    !sockB.events.some((e) => e.event === "queue:token_called")
  );

  // --- Staff completes A: B wait time drops ---
  r = await staff.request("POST", `/queue/${users.a.token.id}/complete`, {});
  check("staff completes token A", r.status === 200, `got ${r.status}`);
  const completedA = await waitFor(
    sockA.events,
    (e) => e.event === "queue:token_completed"
  );
  check("A receives queue:token_completed", Boolean(completedA));
  const waitB = await waitFor(
    sockB.events,
    (e) =>
      e.event === "queue:wait_time_updated" &&
      e.payload.token?.peopleAhead === 0 &&
      e.payload.token?.estimatedWaitingTime === 0
  );
  check("B wait time recalculates to 0 after completion", Boolean(waitB));

  // --- B cancels: C moves up, staff + admin notified ---
  const adminEventsBefore = sockAdmin.events.filter(
    (e) => e.event === "admin:queue_updated"
  ).length;
  r = await users.b.client.request("PATCH", `/queue/${users.b.token.id}/cancel`, {});
  check("B cancels own token", r.status === 200, `got ${r.status}`);
  const posC = await waitFor(
    sockC.events,
    (e) =>
      e.event === "queue:position_updated" && e.payload.token?.position === 1
  );
  check("C position updates after B cancels", Boolean(posC));
  const cancelledB = await waitFor(
    sockB.events,
    (e) => e.event === "queue:token_cancelled"
  );
  check("B receives queue:token_cancelled", Boolean(cancelledB));
  await sleep(300);
  check(
    "admin receives admin:queue_updated on cancel",
    sockAdmin.events.filter((e) => e.event === "admin:queue_updated").length >
      adminEventsBefore
  );

  // --- Call + skip C ---
  r = await staff.request("POST", `/queue/${users.c.token.id}/call`, {});
  check("staff calls token C", r.status === 200, `got ${r.status}`);
  r = await staff.request("POST", `/queue/${users.c.token.id}/skip`, {});
  check("staff skips serving token C", r.status === 200, `got ${r.status}`);
  const skippedC = await waitFor(
    sockC.events,
    (e) => e.event === "queue:token_skipped"
  );
  check("C receives queue:token_skipped", Boolean(skippedC));
  const staffSkipped = await waitFor(
    sockStaff.events,
    (e) => e.event === "counter:token_skipped"
  );
  check("staff receives counter:token_skipped", Boolean(staffSkipped));

  // --- Pause / resume counter ---
  r = await staff.request("PATCH", `/queue/counters/${counterId}/pause`, {});
  check("staff pauses counter", r.status === 200, `got ${r.status}`);
  const pausedEvent = await waitFor(
    sockStaff.events,
    (e) =>
      e.event === "counter:status_updated" && e.payload.counter?.status === "paused"
  );
  check("staff receives counter:status_updated (paused)", Boolean(pausedEvent));
  const adminCounterEvent = await waitFor(
    sockAdmin.events,
    (e) => e.event === "admin:counter_updated"
  );
  check("admin receives admin:counter_updated", Boolean(adminCounterEvent));
  r = await staff.request("PATCH", `/queue/counters/${counterId}/resume`, {});
  check("staff resumes counter", r.status === 200, `got ${r.status}`);
  const resumedEvent = await waitFor(
    sockStaff.events,
    (e) =>
      e.event === "counter:status_updated" && e.payload.counter?.status === "active"
  );
  check("staff receives counter:status_updated (active)", Boolean(resumedEvent));

  // --- Admin stats + counter queue APIs ---
  r = await admin.request("GET", "/queue/admin-stats");
  check(
    "admin-stats returns real aggregates",
    r.status === 200 &&
      typeof r.data?.data?.stats?.totalWaiting === "number" &&
      Array.isArray(r.data?.data?.stats?.serviceWise)
  );
  r = await users.a.client.request("GET", "/queue/admin-stats");
  check("admin-stats forbidden for normal user (403)", r.status === 403);
  r = await staff.request("GET", "/queue/counter-queue");
  check(
    "counter-queue returns assigned counter",
    r.status === 200 && r.data?.data?.counter?.id === counterId
  );
  r = await users.a.client.request("GET", "/queue/counter-queue");
  check("counter-queue forbidden for normal user (403)", r.status === 403);

  // --- Disconnect / reconnect: REST refetch + subsequent event ---
  for (const tag of ["f", "d"]) {
    const res = await users[tag].client.request("POST", "/queue/join", { serviceId });
    users[tag].token = res.data?.data?.token;
  }
  check(
    "F and D join (Z-004, Z-005)",
    users.f.token?.tokenNumber === "Z-004" && users.d.token?.tokenNumber === "Z-005"
  );
  const sockD1 = await connectSocket(users.d.client.cookie);
  sockets.push(sockD1.socket);
  check("D socket connects", !sockD1.error);
  sockD1.socket.disconnect();
  await sleep(300);
  r = await users.f.client.request("PATCH", `/queue/${users.f.token.id}/cancel`, {});
  check("F cancels while D is disconnected", r.status === 200, `got ${r.status}`);

  const sockD2 = await connectSocket(users.d.client.cookie);
  sockets.push(sockD2.socket);
  check("D reconnects successfully", !sockD2.error);
  r = await users.d.client.request("GET", "/queue/my-token");
  check(
    "after reconnect REST refetch shows latest position (1)",
    r.data?.data?.token?.position === 1,
    JSON.stringify(r.data?.data?.token?.position)
  );
  r = await staff.request("POST", `/queue/${users.d.token.id}/call`, {});
  check("staff calls D after reconnect", r.status === 200, `got ${r.status}`);
  const calledD = await waitFor(
    sockD2.events,
    (e) => e.event === "queue:token_called"
  );
  check("reconnected D receives token_called", Boolean(calledD));
  r = await staff.request("POST", `/queue/${users.d.token.id}/complete`, {});
  check("staff completes D (cleanup state)", r.status === 200, `got ${r.status}`);

  // --- Cleanup: remove everything this run created ---
  for (const socket of sockets) {
    try {
      socket.disconnect();
    } catch {
      /* already closed */
    }
  }
  const userIds = [
    ...Object.values(users).map((u) => new mongoose.Types.ObjectId(u.id)),
    staffInsert.insertedId,
  ];
  await db.collection("tokens").deleteMany({
    service: new mongoose.Types.ObjectId(serviceId),
  });
  await db.collection("counters").deleteOne({
    _id: new mongoose.Types.ObjectId(counterId),
  });
  await db.collection("services").deleteOne({
    _id: new mongoose.Types.ObjectId(serviceId),
  });
  await db.collection("queuesequences").deleteMany({
    service: new mongoose.Types.ObjectId(serviceId),
  });
  await db.collection("users").deleteMany({ _id: { $in: userIds } });

  await mongoose.disconnect();
  console.log(`\nSocket tests: ${passed} passed, ${failed} failed`);
  process.exit(failed ? 1 : 0);
}

main().catch(async (error) => {
  console.error("Socket test run failed:", error);
  for (const socket of sockets) {
    try {
      socket.disconnect();
    } catch {
      /* ignore */
    }
  }
  try {
    await mongoose.disconnect();
  } catch {
    /* ignore */
  }
  process.exit(1);
});
