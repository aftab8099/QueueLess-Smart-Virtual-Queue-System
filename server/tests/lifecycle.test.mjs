/**
 * QueueLess Phase 9 queue-lifecycle scenarios A–G.
 * Run with backend + MongoDB up:  node tests/lifecycle.test.mjs
 * A sequential joins/positions/waits · B call · C complete ·
 * D cancel (cannot be called) · E skip · F simultaneous joins ·
 * G conflicting staff operations. Throwaway entities cleaned up.
 */
import mongoose from "mongoose";

const BASE = process.env.API_BASE || "http://localhost:5000/api";
const MONGO = process.env.MONGODB_URI || "mongodb://127.0.0.1:27017/queueless";
const stamp = Date.now();
const suffix = String(stamp).slice(-6);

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

async function registerUser(label) {
  const client = makeClient();
  const res = await client.request("POST", "/auth/register", {
    fullName: `Lifecycle ${label}`,
    email: `lc-${label}-${stamp}@queueless.local`,
    password: "Strong123",
  });
  return { client, id: res.data.user.id, label };
}

async function main() {
  console.log("QueueLess Phase 9 lifecycle scenarios A-G\n");
  const admin = makeClient();
  await admin.request("POST", "/auth/login", {
    email: "admin@queueless.local",
    password: "Admin@12345",
  });

  const svc = await admin.request("POST", "/services", {
    name: `Lifecycle Service ${suffix}`,
    description: "Phase 9 lifecycle scenario service",
    serviceCode: `LC${suffix}`,
    tokenPrefix: "L",
    averageServiceTime: 10,
  });
  const service = svc.data.data.service;

  const staffIds = [];
  const staffClients = [];
  for (const n of [1, 2]) {
    const created = await admin.request("POST", "/admin/staff", {
      fullName: `Lifecycle Staff ${n}`,
      email: `lc-staff${n}-${stamp}@queueless.local`,
      temporaryPassword: "Strong123",
    });
    staffIds.push(created.data.data.staff.id);
    const client = makeClient();
    await client.request("POST", "/auth/login", {
      email: `lc-staff${n}-${stamp}@queueless.local`,
      password: "Strong123",
    });
    staffClients.push(client);
  }
  const counters = [];
  for (const n of [1, 2]) {
    const created = await admin.request("POST", "/counters", {
      name: `Lifecycle Counter ${n}`,
      counterCode: `LC${n}${suffix}`,
      serviceId: service.id,
      assignedStaffId: staffIds[n - 1],
    });
    counters.push(created.data.data.counter);
  }
  check("setup: service + 2 staff + 2 counters", Boolean(service.id && counters.length === 2));

  const [staff1, staff2] = staffClients;
  const userIds = [...staffIds];

  // ---- Scenario A: sequential joins, positions, waits ----
  const A = await registerUser("a");
  const B = await registerUser("b");
  const C = await registerUser("c");
  userIds.push(A.id, B.id, C.id);
  const joinA = await A.client.request("POST", "/queue/join", { serviceId: service.id });
  const joinB = await B.client.request("POST", "/queue/join", { serviceId: service.id });
  const joinC = await C.client.request("POST", "/queue/join", { serviceId: service.id });
  const tA = joinA.data.data.token;
  const tB = joinB.data.data.token;
  const tC = joinC.data.data.token;
  check("A: tokens sequential L-001/L-002/L-003",
    tA.tokenNumber === "L-001" && tB.tokenNumber === "L-002" && tC.tokenNumber === "L-003",
    `${tA.tokenNumber} ${tB.tokenNumber} ${tC.tokenNumber}`);
  check("A: positions 1/2/3", tA.position === 1 && tB.position === 2 && tC.position === 3);
  check("A: waits 0/10/20 min at 10-min average",
    tA.estimatedWaitingTime === 0 && tB.estimatedWaitingTime === 10 && tC.estimatedWaitingTime === 20,
    `${tA.estimatedWaitingTime} ${tB.estimatedWaitingTime} ${tC.estimatedWaitingTime}`);
  const dup = await A.client.request("POST", "/queue/join", { serviceId: service.id });
  check("A: duplicate active token same user/service rejected (409)", dup.status === 409);

  // ---- Scenario B: staff calls next ----
  const call1 = await staff1.request("POST", "/staff/call-next", {});
  check("B: call-next serves L-001", call1.status === 200 && call1.data.data.token.tokenNumber === "L-001");
  check("B: serving token assigned to counter 1",
    String(call1.data.data.token.counter?.id || call1.data.data.token.counter) === String(counters[0].id));
  const myB = await B.client.request("GET", "/queue/my-token");
  const tokB = myB.data.data.token;
  check("B: B now position 1, 1 ahead, 10-min wait",
    tokB.position === 1 && tokB.peopleAhead === 1 && tokB.estimatedWaitingTime === 10,
    JSON.stringify({ p: tokB.position, a: tokB.peopleAhead, w: tokB.estimatedWaitingTime }));
  const callAgain = await staff1.request("POST", "/staff/call-next", {});
  check("B: one serving token per counter (second call-next 409)", callAgain.status === 409);

  // second counter serves B
  const call2 = await staff2.request("POST", "/staff/call-next", {});
  check("B: counter 2 serves L-002", call2.status === 200 && call2.data.data.token.tokenNumber === "L-002");

  // ---- Scenario C: complete, then next can be called ----
  const completeA = await staff1.request("POST", `/queue/${tA.id}/complete`, {});
  check("C: staff completes L-001", completeA.status === 200 && completeA.data.data.token.status === "completed");
  const myC = await C.client.request("GET", "/queue/my-token");
  check("C: C wait recalculated (1 ahead, 10 min)",
    myC.data.data.token.peopleAhead === 1 && myC.data.data.token.estimatedWaitingTime === 10);

  // ---- Scenario G: conflicting staff ops on same token ----
  const [g1, g2] = await Promise.all([
    staff1.request("POST", `/queue/${tC.id}/call`, {}),
    staff2.request("POST", `/queue/${tC.id}/call`, {}),
  ]);
  const statuses = [g1.status, g2.status].sort();
  check("G: simultaneous conflicting calls -> exactly one wins",
    statuses[0] === 200 && statuses[1] === 409, statuses.join(","));
  // free both counters
  await staff2.request("POST", `/queue/${tB.id}/complete`, {});
  const winner = g1.status === 200 ? staff1 : staff2;
  await winner.request("POST", `/queue/${tC.id}/complete`, {});

  // ---- Scenario D: cancel waiting token; cancelled cannot be called ----
  const D = await registerUser("d");
  const E = await registerUser("e");
  userIds.push(D.id, E.id);
  const joinD = await D.client.request("POST", "/queue/join", { serviceId: service.id });
  const joinE = await E.client.request("POST", "/queue/join", { serviceId: service.id });
  const tD = joinD.data.data.token;
  const tE = joinE.data.data.token;
  const cancelD = await D.client.request("PATCH", `/queue/${tD.id}/cancel`, {});
  check("D: owner cancels waiting token", cancelD.status === 200 && cancelD.data.data.token.status === "cancelled");
  const myE = await E.client.request("GET", "/queue/my-token");
  check("D: E position updates to 1 after cancel", myE.data.data.token.position === 1);
  const callCancelled = await staff1.request("POST", `/queue/${tD.id}/call`, {});
  check("D: cancelled token cannot be called (409)", callCancelled.status === 409, `got ${callCancelled.status}`);

  // ---- Scenario E: skip ----
  const skipE = await staff1.request("POST", `/queue/${tE.id}/skip`, {});
  check("E: staff skips waiting token", skipE.status === 200 && skipE.data.data.token.status === "skipped");
  const statusAfterSkip = await staff1.request("GET", `/queue/status/${service.id}`);
  const queueStatus = statusAfterSkip.data.data.queue;
  check("E: queue empty + consistent after skip",
    queueStatus.waitingCount === 0 && queueStatus.nowServing.length === 0 && queueStatus.nextToken === null,
    JSON.stringify(queueStatus));

  // ---- Scenario F: 10 simultaneous joins, unique sequential ----
  const joiners = [];
  for (let i = 0; i < 10; i += 1) {
    const u = await registerUser(`f${i}`);
    userIds.push(u.id);
    joiners.push(u);
  }
  const joins = await Promise.all(
    joiners.map((u) => u.client.request("POST", "/queue/join", { serviceId: service.id }))
  );
  const numbers = joins.map((j) => j.data?.data?.token?.sequenceNumber).sort((a, b) => a - b);
  check("F: 10 simultaneous joins all succeed", joins.every((j) => j.status === 201));
  check("F: sequence numbers unique + contiguous",
    new Set(numbers).size === 10 && numbers[9] - numbers[0] === 9, numbers.join(","));

  // paused counters block joining (both paused)
  await staff1.request("PATCH", `/queue/counters/${counters[0].id}/pause`, {});
  await staff2.request("PATCH", `/queue/counters/${counters[1].id}/pause`, {});
  const late = await registerUser("late");
  userIds.push(late.id);
  const blockedJoin = await late.client.request("POST", "/queue/join", { serviceId: service.id });
  check("paused: join blocked when all counters paused (409)", blockedJoin.status === 409);

  // ---- Cleanup ----
  await mongoose.connect(MONGO);
  const db = mongoose.connection.db;
  const oid = (id) => new mongoose.Types.ObjectId(id);
  await db.collection("notifications").deleteMany({ user: { $in: userIds.map(oid) } });
  await db.collection("tokens").deleteMany({ service: oid(service.id) });
  await db.collection("counters").deleteMany({ service: oid(service.id) });
  await db.collection("services").deleteOne({ _id: oid(service.id) });
  await db.collection("queuesequences").deleteMany({ service: oid(service.id) });
  await db.collection("users").deleteMany({ _id: { $in: userIds.map(oid) } });
  const leftover = await db.collection("tokens").countDocuments({ service: oid(service.id) });
  check("cleanup removed lifecycle entities", leftover === 0);
  await mongoose.disconnect();

  console.log(`\nLifecycle tests: ${passed} passed, ${failed} failed`);
  process.exit(failed ? 1 : 0);
}

main().catch((error) => {
  console.error("Lifecycle test run failed:", error);
  process.exit(1);
});
