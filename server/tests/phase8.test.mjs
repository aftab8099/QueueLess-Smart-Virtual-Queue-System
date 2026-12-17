/**
 * QueueLess Phase 8 tests: QR verification, persistent
 * notifications, announcements, analytics upgrade, optional email,
 * smarter waiting estimates.
 * Run with backend + MongoDB up:  node tests/phase8.test.mjs
 * Real HTTP + cookie sessions, direct DB verification, full
 * cleanup of test entities. Demo accounts/seeded data preserved
 * (announcement notifications delivered to the demo user are
 * removed again during cleanup).
 */
import mongoose from "mongoose";
import { createRequire } from "module";

const require = createRequire(import.meta.url);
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
    login(email, password) {
      return this.request("POST", "/auth/login", { email, password });
    },
  };
}

const stamp = Date.now();
const suffix = stamp.toString(36).toUpperCase().slice(-5);
const today = new Intl.DateTimeFormat("en-CA", {
  timeZone: process.env.QUEUE_TIMEZONE || "Asia/Kolkata",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
}).format(new Date());

async function main() {
  console.log("QueueLess Phase 8 tests (QR / notifications / analytics)\n");
  await mongoose.connect(MONGO);
  const db = mongoose.connection.db;
  const oid = (id) => new mongoose.Types.ObjectId(id);

  const admin = makeClient();
  const anon = makeClient();
  check("admin login", (await admin.login("admin@queueless.local", "Admin@12345")).status === 200);

  // --- Fixtures: two services, counters, staff, customers ---
  const svcRes = await admin.request("POST", "/services", {
    name: `Phase Eight Service ${suffix}`,
    description: "Phase 8 test service",
    serviceCode: `E${suffix}`,
    tokenPrefix: "Z",
    averageServiceTime: 7,
  });
  const service = svcRes.data.data.service;
  const svc2Res = await admin.request("POST", "/services", {
    name: `Phase Eight Other ${suffix}`,
    description: "Other service for authorization checks",
    serviceCode: `F${suffix}`,
    tokenPrefix: "Y",
    averageServiceTime: 5,
  });
  const service2 = svc2Res.data.data.service;
  check("test services created", svcRes.status === 201 && svc2Res.status === 201);

  const staff1Res = await admin.request("POST", "/admin/staff", {
    fullName: "Phase Eight Staff One",
    email: `p8-staff1-${stamp}@queueless.local`,
    temporaryPassword: "Staff@12345",
  });
  const staff2Res = await admin.request("POST", "/admin/staff", {
    fullName: "Phase Eight Staff Two",
    email: `p8-staff2-${stamp}@queueless.local`,
    temporaryPassword: "Staff@12345",
  });
  const staff1Id = staff1Res.data.data.staff.id;
  const staff2Id = staff2Res.data.data.staff.id;

  const counterRes = await admin.request("POST", "/counters", {
    name: `Phase Eight Counter ${suffix}`,
    counterCode: `W${suffix}1`,
    serviceId: service.id,
    assignedStaffId: staff1Id,
  });
  const counter2Res = await admin.request("POST", "/counters", {
    name: `Phase Eight Counter2 ${suffix}`,
    counterCode: `W${suffix}2`,
    serviceId: service2.id,
    assignedStaffId: staff2Id,
  });
  const counter = counterRes.data.data.counter;
  check("counters created + staff assigned", counterRes.status === 201 && counter2Res.status === 201);

  const staff1 = makeClient();
  const staff2 = makeClient();
  await staff1.login(`p8-staff1-${stamp}@queueless.local`, "Staff@12345");
  await staff2.login(`p8-staff2-${stamp}@queueless.local`, "Staff@12345");

  const staffNotifs = await staff1.request("GET", "/notifications");
  check(
    "staff assignment notification persisted",
    staffNotifs.data.data.notifications.some((n) => n.type === "counter_changed")
  );

  async function makeUser(label) {
    const client = makeClient();
    const email = `p8-${label}-${stamp}@queueless.local`;
    const res = await client.request("POST", "/auth/register", {
      fullName: `Phase Eight ${label}`,
      email,
      password: "User@12345",
    });
    return { client, email, id: res.data.user.id };
  }
  const userA = await makeUser("alpha");
  const userB = await makeUser("bravo");
  const userC = await makeUser("charlie");
  const userD = await makeUser("delta");
  const userE = await makeUser("echo");

  // --- QR generation on join ---
  const joinA = await userA.client.request("POST", "/queue/join", { serviceId: service.id });
  const tokenA = joinA.data.data.token;
  check("join returns token", joinA.status === 201 && tokenA.tokenNumber === "Z-001");
  check("join returns QR payload", Boolean(tokenA.qr && tokenA.qr.payload));
  check(
    "QR image is PNG data URL",
    Boolean(tokenA.qr && tokenA.qr.imageDataUrl.startsWith("data:image/png;base64,"))
  );
  const payloadA = JSON.parse(tokenA.qr.payload);
  check(
    "QR payload has app/v/tokenId/code only",
    payloadA.app === "QueueLess" && payloadA.v === 1 && payloadA.tokenId === tokenA.id &&
      typeof payloadA.code === "string" && !tokenA.qr.payload.includes("@")
  );
  check("estimate basis is configured average", tokenA.estimateBasis === "configured average");

  const dbTokenA = await db.collection("tokens").findOne({ _id: oid(tokenA.id) });
  check("only QR hash stored in DB", Boolean(dbTokenA.qrTokenHash) && dbTokenA.qrTokenHash !== payloadA.code);
  check("qrIssuedAt recorded", Boolean(dbTokenA.qrIssuedAt));

  const myToken = await userA.client.request("GET", "/queue/my-token");
  check(
    "my-token includes same QR payload",
    myToken.data.data.token.qr.payload === tokenA.qr.payload
  );

  const joinB = await userB.client.request("POST", "/queue/join", { serviceId: service.id });
  const tokenB = joinB.data.data.token;
  check("second user joins Z-002", tokenB.tokenNumber === "Z-002");

  // --- Notifications on join ---
  const notifA1 = await userA.client.request("GET", "/notifications");
  check(
    "queue_joined notification persisted",
    notifA1.data.data.notifications.some((n) => n.type === "queue_joined") &&
      notifA1.data.data.unreadCount >= 1
  );
  const unread = await userA.client.request("GET", "/notifications/unread-count");
  check("unread-count endpoint", unread.data.data.unreadCount === notifA1.data.data.unreadCount);

  // --- QR verification ---
  const verify1 = await staff1.request("POST", "/queue/verify-qr", { payload: tokenA.qr.payload });
  check("assigned staff verifies valid QR", verify1.status === 200 && verify1.data.data.valid === true);
  check(
    "verify returns minimal token info",
    verify1.data.data.token.tokenNumber === "Z-001" &&
      verify1.data.data.token.status === "waiting" &&
      verify1.data.data.token.position === 1 &&
      !JSON.stringify(verify1.data.data).includes("@queueless.local")
  );
  const dbAfterVerify = await db.collection("tokens").findOne({ _id: oid(tokenA.id) });
  check(
    "scan does not change queue status",
    dbAfterVerify.status === "waiting" && dbAfterVerify.qrVerificationCount === 1 &&
      Boolean(dbAfterVerify.qrVerifiedAt)
  );
  const verify2 = await staff1.request("POST", "/queue/verify-qr", {
    tokenId: payloadA.tokenId,
    code: payloadA.code,
  });
  check(
    "rescan reports alreadyVerified + count",
    verify2.status === 200 && verify2.data.data.alreadyVerified === true &&
      verify2.data.data.verificationCount === 2
  );
  const badCode = await staff1.request("POST", "/queue/verify-qr", {
    payload: JSON.stringify({ ...payloadA, code: "X".repeat(20) }),
  });
  check("invalid code rejected 400", badCode.status === 400);
  const garbage = await staff1.request("POST", "/queue/verify-qr", { payload: "not-a-qr" });
  check("garbage payload rejected 400", garbage.status === 400);
  const userVerify = await userA.client.request("POST", "/queue/verify-qr", { payload: tokenA.qr.payload });
  check("customer role cannot verify (403)", userVerify.status === 403);
  const otherStaffVerify = await staff2.request("POST", "/queue/verify-qr", { payload: tokenA.qr.payload });
  check("other-service staff cannot verify (403)", otherStaffVerify.status === 403);
  const anonVerify = await anon.request("POST", "/queue/verify-qr", { payload: tokenA.qr.payload });
  check("anonymous cannot verify (401)", anonVerify.status === 401);
  const adminVerify = await admin.request("POST", "/queue/verify-qr", { payload: tokenB.qr.payload });
  check("admin can verify any service", adminVerify.status === 200);

  // --- Call / complete notifications + milestones ---
  const callNext = await staff1.request("POST", "/staff/call-next", {});
  check("staff call-next serves Z-001", callNext.status === 200);
  const notifA2 = await userA.client.request("GET", "/notifications?limit=20");
  check(
    "token_called notification",
    notifA2.data.data.notifications.some((n) => n.type === "token_called")
  );
  const notifB1 = await userB.client.request("GET", "/notifications?limit=20");
  check(
    "position milestone notification for next user",
    notifB1.data.data.notifications.some((n) => n.type === "position_updated")
  );
  const verifyServing = await staff1.request("POST", "/queue/verify-qr", { payload: tokenA.qr.payload });
  check(
    "serving token verifies with counter",
    verifyServing.status === 200 && verifyServing.data.data.token.status === "serving" &&
      Boolean(verifyServing.data.data.token.counter)
  );

  const complete = await staff1.request("POST", `/queue/${tokenA.id}/complete`, {});
  check("staff completes token", complete.status === 200);
  const notifA3 = await userA.client.request("GET", "/notifications?limit=20");
  check(
    "token_completed notification",
    notifA3.data.data.notifications.some((n) => n.type === "token_completed")
  );
  const verifyCompleted = await staff1.request("POST", "/queue/verify-qr", { payload: tokenA.qr.payload });
  check("completed token QR rejected 409", verifyCompleted.status === 409);

  // Dedupe: exactly one token_called notification for token A.
  const dedupeCount = await db.collection("notifications").countDocuments({
    dedupeKey: `token:${tokenA.id}:called`,
  });
  check("no duplicate called notification", dedupeCount === 1);

  // --- Cancel + skip notifications / QR states ---
  const cancelB = await userB.client.request("PATCH", `/queue/${tokenB.id}/cancel`, {});
  check("user B cancels", cancelB.status === 200);
  const notifB2 = await userB.client.request("GET", "/notifications?limit=20");
  check(
    "token_cancelled notification",
    notifB2.data.data.notifications.some((n) => n.type === "token_cancelled")
  );
  const verifyCancelled = await staff1.request("POST", "/queue/verify-qr", { payload: tokenB.qr.payload });
  check("cancelled token QR rejected 409", verifyCancelled.status === 409);

  const joinC = await userC.client.request("POST", "/queue/join", { serviceId: service.id });
  const tokenC = joinC.data.data.token;
  const skipC = await staff1.request("POST", `/queue/${tokenC.id}/skip`, {});
  check("staff skips waiting token", skipC.status === 200);
  const notifC = await userC.client.request("GET", "/notifications?limit=20");
  check(
    "token_skipped notification",
    notifC.data.data.notifications.some((n) => n.type === "token_skipped")
  );

  // --- Notification read/delete/ownership/persistence ---
  const firstNotif = notifA3.data.data.notifications[0];
  const foreign = await userB.client.request("PATCH", `/notifications/${firstNotif.id}/read`, {});
  check("cannot mark another user's notification (404)", foreign.status === 404);
  const markOne = await userA.client.request("PATCH", `/notifications/${firstNotif.id}/read`, {});
  check(
    "mark read works + unread decreases",
    markOne.status === 200 && markOne.data.data.notification.isRead === true &&
      markOne.data.data.unreadCount === notifA3.data.data.unreadCount - 1
  );
  const markAll = await userA.client.request("PATCH", "/notifications/read-all", {});
  check("mark all read -> unread 0", markAll.status === 200 && markAll.data.data.unreadCount === 0);
  const unreadOnly = await userA.client.request("GET", "/notifications?unreadOnly=true");
  check("unreadOnly filter empty after read-all", unreadOnly.data.data.notifications.length === 0);
  const del = await userA.client.request("DELETE", `/notifications/${firstNotif.id}`);
  check("delete notification works", del.status === 200);
  const delAgain = await userA.client.request("DELETE", `/notifications/${firstNotif.id}`);
  check("delete missing notification 404", delAgain.status === 404);

  const relogin = makeClient();
  await relogin.login(userA.email, "User@12345");
  const persisted = await relogin.request("GET", "/notifications?limit=20");
  check(
    "notifications persist after re-login",
    persisted.data.data.notifications.length >= 2
  );

  // --- Counter pause/resume notifications ---
  const joinE = await userE.client.request("POST", "/queue/join", { serviceId: service.id });
  const tokenE = joinE.data.data.token;
  const pause = await staff1.request("PATCH", `/queue/counters/${counter.id}/pause`, {});
  check("staff pauses counter", pause.status === 200);
  const notifE1 = await userE.client.request("GET", "/notifications?limit=20");
  check(
    "counter paused notification to waiting user",
    notifE1.data.data.notifications.some(
      (n) => n.type === "counter_changed" && /paused/i.test(n.title)
    )
  );
  const resume = await staff1.request("PATCH", `/queue/counters/${counter.id}/resume`, {});
  check("staff resumes counter", resume.status === 200);
  const notifE2 = await userE.client.request("GET", "/notifications?limit=20");
  check(
    "counter resumed notification",
    notifE2.data.data.notifications.some(
      (n) => n.type === "counter_changed" && /resumed/i.test(n.title)
    )
  );
  await userE.client.request("PATCH", `/queue/${tokenE.id}/cancel`, {});

  // --- Announcements ---
  const annAll = await admin.request("POST", "/admin/announcements", {
    title: `Phase Eight Announcement ${suffix}`,
    message: "This is a Phase 8 test announcement for all users.",
    audience: "all",
    isActive: true,
  });
  check("admin creates all-users announcement", annAll.status === 201);
  check("announcement delivered to recipients", annAll.data.data.delivered >= 5);
  const announcementId = annAll.data.data.announcement.id;
  const notifAAfterAnn = await userA.client.request("GET", "/notifications?limit=20");
  check(
    "customer received announcement notification",
    notifAAfterAnn.data.data.notifications.some((n) => n.type === "announcement")
  );
  const userAnn = await userA.client.request("POST", "/admin/announcements", {
    title: "Nope announcement",
    message: "Customers must not broadcast.",
    audience: "all",
  });
  check("customer cannot create announcement (403)", userAnn.status === 403);

  const deactivate = await admin.request("PATCH", `/admin/announcements/${announcementId}`, {
    isActive: false,
  });
  check("announcement deactivated", deactivate.data.data.announcement.isActive === false);
  const reactivate = await admin.request("PATCH", `/admin/announcements/${announcementId}`, {
    isActive: true,
  });
  check(
    "reactivation does not duplicate deliveries",
    reactivate.data.data.delivered === 0
  );

  // Service audience: only active-token holders in that service.
  const joinD = await userD.client.request("POST", "/queue/join", { serviceId: service.id });
  const tokenD = joinD.data.data.token;
  const annService = await admin.request("POST", "/admin/announcements", {
    title: `Service Announcement ${suffix}`,
    message: "Only active token holders of this service should get this.",
    audience: "service",
    serviceId: service.id,
    isActive: true,
  });
  check("service announcement delivered to active holder(s)", annService.data.data.delivered === 1);
  const notifD = await userD.client.request("GET", "/notifications?limit=20");
  check(
    "active holder received service announcement",
    notifD.data.data.notifications.some(
      (n) => n.type === "announcement" && n.title.includes("Service Announcement")
    )
  );
  const notifAFinal = await userA.client.request("GET", "/notifications?limit=30");
  check(
    "non-holder did not receive service announcement",
    !notifAFinal.data.data.notifications.some((n) => n.title.includes("Service Announcement"))
  );
  const annList = await admin.request("GET", "/admin/announcements");
  check(
    "announcement history lists both",
    annList.data.data.announcements.length >= 2
  );
  await userD.client.request("PATCH", `/queue/${tokenD.id}/cancel`, {});

  // --- Analytics upgrade ---
  const analyticsRes = await admin.request(
    "GET",
    `/admin/analytics?from=${today}&to=${today}&serviceId=${service.id}`
  );
  const analytics = analyticsRes.data.data.analytics;
  const dbServiceTokens = await db.collection("tokens").countDocuments({
    service: oid(service.id),
    queueDate: today,
  });
  check(
    "analytics service filter matches DB",
    analytics.summary.totalTokens === dbServiceTokens,
    `api=${analytics.summary.totalTokens} db=${dbServiceTokens}`
  );
  check(
    "analytics new metrics present",
    typeof analytics.summary.avgWaitingMinutes === "number" &&
      typeof analytics.summary.avgServiceDurationMinutes === "number" &&
      analytics.summary.completionRate !== null
  );
  check("weekly trend has 8 weeks", analytics.weeklyTrend.length === 8);
  check(
    "service utilization row present",
    analytics.serviceUtilization.some(
      (r) => r.service.id === service.id && r.counters === 1
    )
  );
  check(
    "avg wait by service present",
    analytics.avgWaitByService.some((r) => r.service.id === service.id)
  );
  const badAnalytics = await admin.request("GET", "/admin/analytics?serviceId=not-an-id");
  check("analytics invalid serviceId 400", badAnalytics.status === 400);

  // --- Estimate basis switches to recent actual with >=3 samples ---
  const now = Date.now();
  const fakeCompleted = [0, 1, 2].map((i) => ({
    tokenNumber: `Z-9${i}0`,
    tokenPrefix: "Z",
    sequenceNumber: 900 + i,
    user: oid(userA.id),
    service: oid(service.id),
    counter: oid(counter.id),
    queueDate: today,
    status: "completed",
    position: null,
    estimatedWaitingTime: 0,
    joinedAt: new Date(now - 30 * 60000),
    calledAt: new Date(now - 20 * 60000),
    completedAt: new Date(now - 16 * 60000), // 4-minute service
    cancelledAt: null,
    skippedAt: null,
    qrVerificationCount: 0,
    createdAt: new Date(now - 30 * 60000),
    updatedAt: new Date(now - 16 * 60000),
  }));
  await db.collection("tokens").insertMany(fakeCompleted);
  // Complete one real token through the API to clear the estimate cache.
  const joinCache = await userC.client.request("POST", "/queue/join", { serviceId: service.id });
  await staff1.request("POST", "/staff/call-next", {});
  await staff1.request("POST", `/queue/${joinCache.data.data.token.id}/complete`, {});
  const servicesRes = await userA.client.request("GET", "/services");
  const svcSummary = servicesRes.data.data.services.find((s) => s.id === service.id);
  check(
    "estimate basis becomes recent actual",
    svcSummary.queue.estimateBasis === "recent actual",
    JSON.stringify(svcSummary.queue)
  );
  check(
    "effective average reflects actual durations",
    svcSummary.queue.effectiveAverageServiceTime < 7
  );

  // --- Email (optional, json transport unit check) ---
  const emailService = require("../src/services/emailService.js");
  const prevEnv = { ...process.env };
  process.env.EMAIL_ENABLED = "false";
  const disabledResult = await emailService.sendQueueEmail({
    event: "called",
    user: { fullName: "Test User", email: "test@example.com" },
    token: { tokenNumber: "Z-001", queueDate: today },
    serviceName: "Admission Office",
    counterName: "Counter 1",
  });
  check("email disabled -> skipped, no throw", disabledResult.skipped === true);
  process.env.EMAIL_ENABLED = "true";
  process.env.EMAIL_TRANSPORT = "json";
  const jsonResult = await emailService.sendQueueEmail({
    event: "called",
    user: { fullName: "Test User", email: "test@example.com" },
    token: { tokenNumber: "Z-001", queueDate: today },
    serviceName: "Admission Office",
    counterName: "Counter 1",
  });
  check(
    "email json transport composes called message",
    jsonResult.sent === true &&
      typeof jsonResult.message === "string" &&
      jsonResult.message.includes("Z-001")
  );
  process.env.EMAIL_ENABLED = prevEnv.EMAIL_ENABLED || "false";
  if (prevEnv.EMAIL_TRANSPORT) process.env.EMAIL_TRANSPORT = prevEnv.EMAIL_TRANSPORT;
  else delete process.env.EMAIL_TRANSPORT;

  // --- Cleanup ---
  const testUserIds = [userA.id, userB.id, userC.id, userD.id, userE.id, staff1Id, staff2Id].map(oid);
  const demoUser = await db.collection("users").findOne({ email: "user@queueless.local" });
  await db.collection("notifications").deleteMany({
    $or: [
      { user: { $in: testUserIds } },
      { relatedAnnouncement: { $in: [oid(announcementId), oid(annService.data.data.announcement.id)] } },
    ],
  });
  await db.collection("announcements").deleteMany({
    _id: { $in: [oid(announcementId), oid(annService.data.data.announcement.id)] },
  });
  await db.collection("tokens").deleteMany({ service: { $in: [oid(service.id), oid(service2.id)] } });
  await db.collection("counters").deleteMany({ service: { $in: [oid(service.id), oid(service2.id)] } });
  await db.collection("services").deleteMany({ _id: { $in: [oid(service.id), oid(service2.id)] } });
  await db.collection("users").deleteMany({ _id: { $in: testUserIds } });
  await db.collection("queuesequences").deleteMany({
    service: { $in: [oid(service.id), oid(service2.id)] },
  });
  const leftover = await db.collection("users").countDocuments({ _id: { $in: testUserIds } });
  check("cleanup removed test entities", leftover === 0);
  if (demoUser) {
    const demoAnn = await db.collection("notifications").countDocuments({
      user: demoUser._id,
      type: "announcement",
      title: { $regex: suffix },
    });
    check("demo user announcement notifications cleaned", demoAnn === 0);
  }

  console.log(`\nPhase 8 tests: ${passed} passed, ${failed} failed`);
  await mongoose.disconnect();
  process.exit(failed ? 1 : 0);
}

main().catch(async (error) => {
  console.error("Phase 8 test run crashed:", error);
  try {
    await mongoose.disconnect();
  } catch {
    /* ignore */
  }
  process.exit(1);
});
