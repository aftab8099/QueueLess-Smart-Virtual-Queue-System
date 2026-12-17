/**
 * QueueLess queue-management API tests (Phase 4 + Phase 5 dashboard APIs).
 * Run with backend + MongoDB up:  node tests/queue.test.mjs
 * Real HTTP + cookie sessions against the real API/MongoDB, with
 * direct database verification. Uses unique service/counter codes
 * per run and cleans up everything it created, preserving demo
 * accounts and seeded queue data.
 */
import mongoose from "mongoose";
import bcrypt from "bcryptjs";

const BASE = process.env.API_BASE || "http://localhost:5000/api";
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

const stamp = Date.now();
const suffix = stamp.toString(36).toUpperCase().slice(-5);
const serviceCode = `T${suffix}`;
const service2Code = `U${suffix}`;
const counterCode1 = `K${suffix}1`;
const counterCode2 = `K${suffix}2`;
const counterCode3 = `K${suffix}3`;

async function main() {
  console.log("QueueLess queue tests (Phase 4 + 5)\n");
  await mongoose.connect(MONGO);
  const db = mongoose.connection.db;

  // --- Test staff accounts (created directly in DB, like seed script) ---
  const staffHash = await bcrypt.hash("Staff@12345", 10);
  const staffDocs = ["a", "b", "inactive"].map((tag) => ({
    fullName: `Queue Test Staff ${tag}`,
    email: `qstaff-${tag}-${stamp}@queueless.local`,
    password: staffHash,
    role: "staff",
    avatar: "",
    isActive: tag !== "inactive",
    createdAt: new Date(),
    updatedAt: new Date(),
  }));
  const staffInsert = await db.collection("users").insertMany(staffDocs);
  const [staffAId, staffBId, inactiveStaffId] = Object.values(
    staffInsert.insertedIds
  ).map(String);

  const admin = makeClient();
  let r = await admin.request("POST", "/auth/login", {
    email: "admin@queueless.local",
    password: "Admin@12345",
  });
  check("admin login", r.status === 200, `got ${r.status}`);

  const staffA = makeClient();
  r = await staffA.request("POST", "/auth/login", {
    email: staffDocs[0].email,
    password: "Staff@12345",
  });
  check("staff A login", r.status === 200, `got ${r.status}`);
  const staffB = makeClient();
  r = await staffB.request("POST", "/auth/login", {
    email: staffDocs[1].email,
    password: "Staff@12345",
  });
  check("staff B login", r.status === 200, `got ${r.status}`);

  // --- Register 10 customer users ---
  const users = [];
  for (let i = 0; i < 10; i += 1) {
    const client = makeClient();
    const res = await client.request("POST", "/auth/register", {
      fullName: `Queue Tester ${i}`,
      email: `qtest-${stamp}-${i}@queueless.local`,
      password: "Strong123",
    });
    users.push({ client, id: res.data?.user?.id, token: null });
  }
  check("10 test users registered", users.every((u) => u.id));

  // --- Authorization basics ---
  const anon = makeClient();
  r = await anon.request("POST", "/queue/join", { serviceId: "x" });
  check("unauthenticated join rejected (401)", r.status === 401, `got ${r.status}`);
  r = await users[0].client.request("POST", "/services", {
    name: "Nope",
    serviceCode: `X${suffix}`,
    averageServiceTime: 5,
  });
  check("normal user cannot create service (403)", r.status === 403, `got ${r.status}`);

  // --- Service creation ---
  r = await admin.request("POST", "/services", {
    name: "Queue Test Service",
    description: "Phase 4 test service",
    serviceCode,
    tokenPrefix: "T",
    averageServiceTime: 10,
  });
  check("admin creates service (201)", r.status === 201, JSON.stringify(r.data));
  const serviceId = r.data?.data?.service?.id;
  r = await admin.request("POST", "/services", {
    name: "Duplicate",
    serviceCode,
    averageServiceTime: 5,
  });
  check("duplicate serviceCode rejected (409)", r.status === 409, `got ${r.status}`);
  r = await anon.request("GET", "/services/not-an-id");
  check("invalid service id rejected (400)", r.status === 400, `got ${r.status}`);
  r = await anon.request("GET", `/services/${new mongoose.Types.ObjectId()}`);
  check("missing service returns 404", r.status === 404, `got ${r.status}`);

  // Join before any counter exists -> queue not open
  r = await users[0].client.request("POST", "/queue/join", { serviceId });
  check("join with no active counter rejected (409)", r.status === 409, `got ${r.status}`);

  // --- Counter creation + staff assignment rules ---
  r = await admin.request("POST", "/counters", {
    name: "Test Counter 1",
    counterCode: counterCode1,
    serviceId,
    assignedStaffId: staffAId,
  });
  check("admin creates counter + assigns staff (201)", r.status === 201, JSON.stringify(r.data));
  const counter1Id = r.data?.data?.counter?.id;
  r = await admin.request("POST", "/counters", {
    name: "Dup Counter",
    counterCode: counterCode1,
    serviceId,
  });
  check("duplicate counterCode rejected (409)", r.status === 409, `got ${r.status}`);
  r = await admin.request("POST", "/counters", {
    name: "Test Counter 2",
    counterCode: counterCode2,
    serviceId,
    assignedStaffId: staffAId,
  });
  check("staff on two counters rejected (409)", r.status === 409, `got ${r.status}`);
  r = await admin.request("POST", "/counters", {
    name: "Test Counter 2",
    counterCode: counterCode2,
    serviceId,
  });
  check("second counter created unassigned (201)", r.status === 201, `got ${r.status}`);
  const counter2Id = r.data?.data?.counter?.id;
  r = await admin.request("POST", "/counters", {
    name: "Bad Staff Counter",
    counterCode: counterCode3,
    serviceId,
    assignedStaffId: users[0].id,
  });
  check("assigning user-role account rejected (400)", r.status === 400, `got ${r.status}`);
  r = await admin.request("PATCH", `/counters/${counter2Id}`, {
    assignedStaffId: inactiveStaffId,
  });
  check("assigning inactive staff rejected (409)", r.status === 409, `got ${r.status}`);

  // --- Simultaneous joins: 8 users at once ---
  const joinResults = await Promise.all(
    users.slice(0, 8).map((u) => u.client.request("POST", "/queue/join", { serviceId }))
  );
  check(
    "8 simultaneous joins all succeed (201)",
    joinResults.every((x) => x.status === 201),
    joinResults.map((x) => x.status).join(",")
  );
  const tokens = joinResults.map((x) => x.data.data.token);
  tokens.forEach((t, i) => {
    users[i].token = t;
  });
  const sequences = tokens.map((t) => t.sequenceNumber).sort((a, b) => a - b);
  check(
    "simultaneous tokens are unique + sequential 1..8",
    JSON.stringify(sequences) === JSON.stringify([1, 2, 3, 4, 5, 6, 7, 8]),
    sequences.join(",")
  );
  check(
    "token numbers use prefix format T-001..",
    tokens.every((t) => /^T-\d{3}$/.test(t.tokenNumber)),
    tokens.map((t) => t.tokenNumber).join(",")
  );
  const bySeq = (n) => tokens.find((t) => t.sequenceNumber === n);
  const userOfSeq = (n) => users[tokens.indexOf(bySeq(n))];

  // Duplicate active token
  r = await users[0].client.request("POST", "/queue/join", { serviceId });
  check(
    "duplicate active token rejected (409) with existing token",
    r.status === 409 && r.data?.data?.token?.tokenNumber === users[0].token.tokenNumber,
    JSON.stringify(r.data)
  );

  // Positions + waiting time (nobody serving yet)
  r = await userOfSeq(8).client.request("GET", "/queue/my-token");
  check(
    "position/wait for 8th token (pos 8, 7 ahead, 70 min)",
    r.data?.data?.token?.position === 8 &&
      r.data.data.token.peopleAhead === 7 &&
      r.data.data.token.estimatedWaitingTime === 70,
    JSON.stringify(r.data?.data?.token)
  );
  r = await userOfSeq(1).client.request("GET", "/queue/my-token");
  check(
    "first token position 1, wait 0",
    r.data?.data?.token?.position === 1 &&
      r.data.data.token.estimatedWaitingTime === 0,
    JSON.stringify(r.data?.data?.token)
  );

  // Privacy: other user's token
  r = await userOfSeq(2).client.request("GET", `/queue/${bySeq(1).id}`);
  check("viewing another user's token rejected (403)", r.status === 403, `got ${r.status}`);
  r = await userOfSeq(2).client.request("PATCH", `/queue/${bySeq(1).id}/cancel`);
  check("cancelling another user's token rejected (403)", r.status === 403, `got ${r.status}`);

  // Cancel own waiting token (seq 8) -> positions update
  r = await userOfSeq(8).client.request("PATCH", `/queue/${bySeq(8).id}/cancel`);
  check("owner cancels own waiting token (200)", r.status === 200 && r.data.data.token.status === "cancelled", `got ${r.status}`);
  r = await userOfSeq(8).client.request("PATCH", `/queue/${bySeq(8).id}/cancel`);
  check("cancelling cancelled token rejected (409)", r.status === 409, `got ${r.status}`);
  r = await users[0].client.request("GET", `/queue/status/${serviceId}`);
  const statusJson = JSON.stringify(r.data);
  check(
    "queue status: 7 waiting, next is T-001, no private data",
    r.data?.data?.queue?.waitingCount === 7 &&
      r.data.data.queue.nextToken === "T-001" &&
      !statusJson.includes("@queueless") &&
      !statusJson.includes("fullName"),
    statusJson.slice(0, 300)
  );

  // Staff controls: unassigned staff, queue order
  r = await staffB.request("POST", `/queue/${bySeq(1).id}/call`, {});
  check("unassigned staff cannot call (403)", r.status === 403, `got ${r.status}`);
  r = await staffA.request("POST", `/queue/${bySeq(2).id}/call`, {});
  check("calling out of queue order rejected (409)", r.status === 409, `got ${r.status}`);
  r = await staffA.request("POST", `/queue/${bySeq(1).id}/call`, {});
  check("staff calls next token (200, serving)", r.status === 200 && r.data.data.token.status === "serving", JSON.stringify(r.data));
  const counter1Doc = await db.collection("counters").findOne({ counterCode: counterCode1 });
  check(
    "DB: counter currentToken set to called token",
    String(counter1Doc.currentToken) === bySeq(1).id
  );
  r = await userOfSeq(1).client.request("PATCH", `/queue/${bySeq(1).id}/cancel`);
  check("owner cannot cancel serving token (409)", r.status === 409, `got ${r.status}`);

  // Assign staff B to counter 2, then conflicting simultaneous calls
  r = await admin.request("PATCH", `/counters/${counter2Id}`, { assignedStaffId: staffBId });
  check("admin assigns staff B to counter 2", r.status === 200, `got ${r.status}`);
  const [callB, callAdmin] = await Promise.all([
    staffB.request("POST", `/queue/${bySeq(2).id}/call`, {}),
    admin.request("POST", `/queue/${bySeq(2).id}/call`, { counterId: counter2Id }),
  ]);
  const callStatuses = [callB.status, callAdmin.status].sort();
  check(
    "simultaneous conflicting calls: exactly one succeeds",
    JSON.stringify(callStatuses) === JSON.stringify([200, 409]),
    callStatuses.join(",")
  );
  r = await admin.request("POST", `/queue/${bySeq(2).id}/complete`, {});
  check("admin completes serving token (200)", r.status === 200 && r.data.data.token.status === "completed", `got ${r.status}`);
  r = await admin.request("POST", `/queue/${bySeq(2).id}/complete`, {});
  check("completing completed token rejected (409)", r.status === 409, `got ${r.status}`);

  // Waiting time recalculated: seq4 -> waiting ahead seq3 + serving seq1
  r = await userOfSeq(4).client.request("GET", "/queue/my-token");
  check(
    "wait recalculated (pos 2, 2 ahead, 20 min)",
    r.data?.data?.token?.position === 2 &&
      r.data.data.token.peopleAhead === 2 &&
      r.data.data.token.estimatedWaitingTime === 20,
    JSON.stringify(r.data?.data?.token)
  );

  // Skip waiting (seq3), then skip serving (seq1)
  r = await staffA.request("POST", `/queue/${bySeq(3).id}/skip`, {});
  check("staff skips waiting token (200)", r.status === 200 && r.data.data.token.status === "skipped", `got ${r.status}`);
  r = await userOfSeq(4).client.request("GET", "/queue/my-token");
  check("position updates after skip (pos 1)", r.data?.data?.token?.position === 1, JSON.stringify(r.data?.data?.token));
  r = await staffA.request("POST", `/queue/${bySeq(1).id}/skip`, {});
  check("staff skips serving token (200)", r.status === 200, `got ${r.status}`);
  const counter1After = await db.collection("counters").findOne({ counterCode: counterCode1 });
  check("DB: counter cleared after skip", counter1After.currentToken === null);

  // Call seq4, wrong staff complete, right staff complete
  r = await staffA.request("POST", `/queue/${bySeq(4).id}/call`, {});
  check("staff calls seq4 after skips (200)", r.status === 200, `got ${r.status}`);
  r = await staffB.request("POST", `/queue/${bySeq(4).id}/complete`, {});
  check("other counter's staff cannot complete (403)", r.status === 403, `got ${r.status}`);
  r = await admin.request("DELETE", `/counters/${counter1Id}`);
  check("deleting serving counter rejected (409)", r.status === 409, `got ${r.status}`);
  r = await staffA.request("POST", `/queue/${bySeq(4).id}/complete`, {});
  check("serving staff completes token (200)", r.status === 200, `got ${r.status}`);

  // Pause/resume + transitions
  r = await staffA.request("PATCH", `/queue/counters/${counter1Id}/pause`);
  check("assigned staff pauses counter (200)", r.status === 200 && r.data.data.counter.status === "paused", `got ${r.status}`);
  r = await staffA.request("PATCH", `/queue/counters/${counter1Id}/pause`);
  check("pausing paused counter rejected (409)", r.status === 409, `got ${r.status}`);
  r = await admin.request("PATCH", `/counters/${counter2Id}/status`, { status: "paused" });
  check("admin pauses counter 2", r.status === 200, `got ${r.status}`);
  r = await users[9].client.request("POST", "/queue/join", { serviceId });
  check("join blocked when all counters paused (409)", r.status === 409, `got ${r.status}`);
  r = await staffA.request("PATCH", `/queue/counters/${counter1Id}/resume`);
  check("staff resumes counter (200)", r.status === 200 && r.data.data.counter.status === "active", `got ${r.status}`);
  r = await users[9].client.request("POST", "/queue/join", { serviceId });
  check(
    "join succeeds after resume with next sequence T-009",
    r.status === 201 && r.data.data.token.tokenNumber === "T-009",
    JSON.stringify(r.data)
  );
  const lastTokenId = r.data.data.token.id;
  await users[9].client.request("PATCH", `/queue/${lastTokenId}/cancel`);
  r = await admin.request("PATCH", `/counters/${counter2Id}/status`, { status: "inactive" });
  check("paused -> inactive allowed", r.status === 200, `got ${r.status}`);
  r = await admin.request("PATCH", `/queue/counters/${counter2Id}/pause`);
  check("inactive -> paused rejected (409)", r.status === 409, `got ${r.status}`);
  r = await admin.request("PATCH", `/counters/${counter2Id}/status`, { status: "active" });
  check("inactive -> active allowed", r.status === 200, `got ${r.status}`);

  // Admin cannot join as customer
  r = await admin.request("POST", "/queue/join", { serviceId });
  check("admin joining queue rejected (403)", r.status === 403, `got ${r.status}`);

  // History + my-token empty
  r = await userOfSeq(1).client.request("GET", "/queue/my-history?limit=1");
  check(
    "my-history returns own tokens with pagination",
    r.status === 200 && r.data.data.tokens.length === 1 && r.data.data.pagination.total >= 1,
    JSON.stringify(r.data?.data?.pagination)
  );
  r = await users[9].client.request("GET", "/queue/my-token");
  check("my-token null after cancel (200)", r.status === 200 && r.data.data.token === null, JSON.stringify(r.data));

  // Inactive service behaviour
  r = await admin.request("POST", "/services", {
    name: "Inactive Test Service",
    serviceCode: service2Code,
    tokenPrefix: "U",
    averageServiceTime: 5,
  });
  const service2Id = r.data?.data?.service?.id;
  await admin.request("POST", "/counters", {
    name: "Inactive Counter",
    counterCode: counterCode3,
    serviceId: service2Id,
  });
  await admin.request("PATCH", `/services/${service2Id}`, { isActive: false });
  r = await users[9].client.request("POST", "/queue/join", { serviceId: service2Id });
  check("joining inactive service rejected (409)", r.status === 409, `got ${r.status}`);
  r = await anon.request("GET", "/services");
  check(
    "public list hides inactive services",
    !r.data.data.services.some((s) => s.serviceCode === service2Code)
  );
  r = await users[0].client.request("GET", "/services?includeInactive=true");
  check("non-admin includeInactive rejected (403)", r.status === 403, `got ${r.status}`);
  r = await admin.request("GET", "/services?includeInactive=true");
  check(
    "admin includeInactive shows inactive",
    r.data.data.services.some((s) => s.serviceCode === service2Code)
  );

  // Code change after tokens + delete semantics
  r = await admin.request("PATCH", `/services/${serviceId}`, { serviceCode: `Z${suffix}` });
  check("serviceCode change after tokens rejected (409)", r.status === 409, `got ${r.status}`);
  r = await admin.request("DELETE", `/counters/${counter2Id}`);
  check(
    "deleting counter with history deactivates it",
    r.status === 200 && r.data.data.deactivated === true,
    JSON.stringify(r.data)
  );
  r = await admin.request("DELETE", `/services/${serviceId}`);
  check(
    "deleting service with tokens deactivates it",
    r.status === 200 && r.data.data.deactivated === true,
    JSON.stringify(r.data)
  );

  // DB verification
  const seqDoc = await db.collection("queuesequences").findOne({
    service: new mongoose.Types.ObjectId(serviceId),
  });
  check("DB: sequence lastSequence = 9", seqDoc?.lastSequence === 9, JSON.stringify(seqDoc));
  const tokenCount = await db.collection("tokens").countDocuments({
    service: new mongoose.Types.ObjectId(serviceId),
  });
  check("DB: 9 tokens stored for test service", tokenCount === 9, `got ${tokenCount}`);


  // --- Phase 5: my-stats, services summary, history filter, progress ---
  r = await userOfSeq(2).client.request("GET", "/queue/my-stats");
  check(
    "my-stats: completed user counts match DB",
    r.status === 200 &&
      r.data.data.completedVisits === 1 &&
      r.data.data.activeTokens === 0 &&
      r.data.data.totalVisits === 1,
    JSON.stringify(r.data)
  );
  r = await userOfSeq(8).client.request("GET", "/queue/my-stats");
  check(
    "my-stats: cancelled user counts match DB",
    r.status === 200 && r.data.data.cancelledTokens === 1 && r.data.data.totalVisits === 1,
    JSON.stringify(r.data)
  );
  r = await userOfSeq(5).client.request("GET", "/queue/my-stats");
  check(
    "my-stats: waiting user has 1 active token",
    r.status === 200 && r.data.data.activeTokens === 1 && r.data.data.waitingTokens === 1,
    JSON.stringify(r.data)
  );
  r = await admin.request("GET", "/queue/my-stats");
  check("my-stats: admin rejected (403, user only)", r.status === 403, `got ${r.status}`);
  r = await anon.request("GET", "/queue/my-stats");
  check("my-stats: unauthenticated rejected (401)", r.status === 401, `got ${r.status}`);

  r = await admin.request("GET", "/services?includeInactive=true");
  const summaryService = r.data.data.services.find((x) => x.serviceCode === serviceCode);
  check(
    "services list includes live queue summary",
    Boolean(summaryService?.queue) &&
      summaryService.queue.waitingCount === 3 &&
      summaryService.queue.nowServing.length === 0 &&
      summaryService.queue.estimatedWaitForNewJoiner === 30 &&
      summaryService.queue.isOpen === false,
    JSON.stringify(summaryService?.queue)
  );
  check(
    "join response recorded initialPeopleAhead + progressPercent",
    tokens.every(
      (t) => typeof t.initialPeopleAhead === "number" && typeof t.progressPercent === "number"
    ),
    JSON.stringify(tokens[0])
  );
  r = await userOfSeq(7).client.request("GET", "/queue/my-token");
  check(
    "waiting token progressPercent within 0..99 with nowServing list",
    r.data.data.token.progressPercent >= 0 &&
      r.data.data.token.progressPercent <= 99 &&
      Array.isArray(r.data.data.token.nowServing) &&
      Array.isArray(r.data.data.activeTokens),
    JSON.stringify(r.data.data.token)
  );

  r = await userOfSeq(8).client.request("GET", "/queue/my-history?status=cancelled");
  check(
    "history status filter returns only cancelled",
    r.status === 200 &&
      r.data.data.tokens.length === 1 &&
      r.data.data.tokens[0].status === "cancelled" &&
      r.data.data.pagination.total === 1,
    JSON.stringify(r.data?.data)
  );
  r = await userOfSeq(8).client.request("GET", "/queue/my-history?status=completed");
  check(
    "history status filter empty for other status",
    r.status === 200 && r.data.data.tokens.length === 0 && r.data.data.pagination.total === 0,
    JSON.stringify(r.data?.data?.pagination)
  );
  r = await userOfSeq(8).client.request("GET", "/queue/my-history?status=bogus");
  check("history invalid status rejected (400)", r.status === 400, `got ${r.status}`);

  // --- Cleanup (preserve demo accounts + seeded data) ---
  const serviceIds = [serviceId, service2Id].map((id) => new mongoose.Types.ObjectId(id));
  await db.collection("tokens").deleteMany({ service: { $in: serviceIds } });
  await db.collection("queuesequences").deleteMany({ service: { $in: serviceIds } });
  await db.collection("counters").deleteMany({
    counterCode: { $in: [counterCode1, counterCode2, counterCode3] },
  });
  await db.collection("services").deleteMany({ _id: { $in: serviceIds } });
  await db.collection("users").deleteMany({
    email: { $regex: `^(qtest|qstaff-.*)-${stamp}` },
  });
  await db.collection("users").deleteMany({
    email: { $regex: `qstaff-.*-${stamp}@` },
  });
  console.log("\n  Cleanup done (demo accounts + seeded data preserved).");

  await mongoose.disconnect();
  console.log(`\nQueue tests: ${passed} passed, ${failed} failed.`);
  process.exit(failed ? 1 : 0);
}

main().catch(async (error) => {
  console.error("Queue tests crashed:", error);
  await mongoose.disconnect().catch(() => {});
  process.exit(1);
});
