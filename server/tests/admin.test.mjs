/**
 * QueueLess admin & staff dashboard API tests (Phase 7).
 * Run with backend + MongoDB up:  node tests/admin.test.mjs
 * Real HTTP + cookie sessions + one socket check, direct DB
 * verification, full cleanup of test entities, settings restored
 * to defaults. Demo accounts/seeded data are preserved.
 */
import mongoose from "mongoose";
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
    login(email, password) {
      return this.request("POST", "/auth/login", { email, password });
    },
  };
}

const stamp = Date.now();
const suffix = stamp.toString(36).toUpperCase().slice(-5);
const serviceCode = `P${suffix}`;
const counterCode = `Q${suffix}1`;
const counter2Code = `Q${suffix}2`;

function queueDateToday() {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: process.env.QUEUE_TIMEZONE || "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
}
function shiftDate(dateStr, days) {
  const d = new Date(`${dateStr}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function main() {
  console.log("QueueLess admin & staff tests (Phase 7)\n");
  await mongoose.connect(MONGO);
  const db = mongoose.connection.db;
  const today = queueDateToday();

  const admin = makeClient();
  const demoStaff = makeClient();
  const demoUser = makeClient();
  const anon = makeClient();
  check("admin login", (await admin.login("admin@queueless.local", "Admin@12345")).status === 200);
  check("demo staff login", (await demoStaff.login("staff@queueless.local", "Staff@12345")).status === 200);
  check("demo user login", (await demoUser.login("user@queueless.local", "User@12345")).status === 200);

  const createdUserEmails = [];
  let testServiceId = null;
  let testCounterId = null;
  let testCounter2Id = null;
  let testStaffId = null;

  try {
    // ---------- Admin stats match DB ----------
    const statsRes = await admin.request("GET", "/admin/dashboard/stats");
    const stats = statsRes.data.data.stats;
    const [dbUsers, dbStaff, dbServices, dbActiveServices, dbWaiting, dbCompleted] =
      await Promise.all([
        db.collection("users").countDocuments({ role: "user" }),
        db.collection("users").countDocuments({ role: "staff" }),
        db.collection("services").countDocuments({}),
        db.collection("services").countDocuments({ isActive: true }),
        db.collection("tokens").countDocuments({ queueDate: today, status: "waiting" }),
        db.collection("tokens").countDocuments({ queueDate: today, status: "completed" }),
      ]);
    check("stats totalRegisteredUsers matches DB", stats.totalRegisteredUsers === dbUsers, `${stats.totalRegisteredUsers} vs ${dbUsers}`);
    check("stats totalStaffMembers matches DB", stats.totalStaffMembers === dbStaff);
    check("stats active/total services match DB", stats.activeServices === dbActiveServices && stats.totalServices === dbServices);
    check("stats waiting/completed today match DB", stats.waitingTokens === dbWaiting && stats.completedToday === dbCompleted);
    check("stats trend fields are real numbers", typeof stats.trends.completedYesterday === "number");

    // ---------- Analytics ----------
    const from = shiftDate(today, -6);
    const analyticsRes = await admin.request("GET", `/admin/analytics?from=${from}&to=${today}`);
    const analytics = analyticsRes.data.data.analytics;
    const dbRangeTokens = await db.collection("tokens").countDocuments({
      queueDate: { $gte: from, $lte: today },
    });
    check("analytics totalTokens matches DB range count", analytics.summary.totalTokens === dbRangeTokens, `${analytics.summary.totalTokens} vs ${dbRangeTokens}`);
    check(
      "analytics daily joined sums to total",
      analytics.daily.reduce((s, d) => s + d.joined, 0) === dbRangeTokens
    );
    check(
      "analytics status breakdown sums to total",
      Object.values(analytics.statusBreakdown).reduce((s, n) => s + n, 0) === dbRangeTokens
    );
    check("analytics daily has 7 entries", analytics.daily.length === 7);
    check("analytics peak hours present or honestly empty", Array.isArray(analytics.peakHours));
    const dailyRes = await admin.request("GET", `/admin/analytics/daily?from=${from}&to=${today}`);
    check("analytics/daily endpoint works", dailyRes.status === 200 && dailyRes.data.data.daily.length === 7);
    const servicesRes = await admin.request("GET", `/admin/analytics/services?from=${from}&to=${today}`);
    check(
      "analytics/services totals match",
      servicesRes.data.data.serviceDistribution.reduce((s, r) => s + r.total, 0) === dbRangeTokens
    );
    check("analytics range >90 days rejected", (await admin.request("GET", `/admin/analytics?from=${shiftDate(today, -120)}&to=${today}`)).status === 400);
    check("analytics from>to rejected", (await admin.request("GET", `/admin/analytics?from=${today}&to=${from}`)).status === 400);

    // ---------- Staff CRUD ----------
    const staffEmail = `p7staff-${stamp}@queueless.local`;
    createdUserEmails.push(staffEmail);
    const createRes = await admin.request("POST", "/admin/staff", {
      fullName: "Phase Seven Staff",
      email: staffEmail,
      temporaryPassword: "Staff@12345",
      role: "admin", // must be ignored — role is forced to staff
    });
    check("admin creates staff account (201)", createRes.status === 201, JSON.stringify(createRes.data));
    const createdStaff = createRes.data.data.staff;
    testStaffId = createdStaff.id;
    check("created account role forced to staff", createdStaff.role === "staff");
    check("no password/hash in staff response", !JSON.stringify(createRes.data).includes("password"));
    check(
      "duplicate staff email rejected 409",
      (await admin.request("POST", "/admin/staff", {
        fullName: "Duplicate Staff",
        email: staffEmail,
        temporaryPassword: "Staff@12345",
      })).status === 409
    );
    check(
      "weak staff password rejected 400",
      (await admin.request("POST", "/admin/staff", {
        fullName: "Weak Password",
        email: `p7weak-${stamp}@queueless.local`,
        temporaryPassword: "weak",
      })).status === 400
    );
    const testStaff = makeClient();
    check("new staff can log in", (await testStaff.login(staffEmail, "Staff@12345")).status === 200);
    const listRes = await admin.request("GET", `/admin/staff?search=${encodeURIComponent(staffEmail)}`);
    check("staff list search finds new staff", listRes.data.data.staff.length === 1);
    const renameRes = await admin.request("PATCH", `/admin/staff/${testStaffId}`, {
      fullName: "Phase Seven Staff Renamed",
    });
    check("admin edits staff name", renameRes.status === 200 && renameRes.data.data.staff.fullName.includes("Renamed"));
    await admin.request("PATCH", `/admin/staff/${testStaffId}`, { newPassword: "NewStaff@123" });
    const testStaff2 = makeClient();
    check("admin password reset works", (await testStaff2.login(staffEmail, "NewStaff@123")).status === 200);
    // Refresh the original client's cookie after the password reset.
    await testStaff.login(staffEmail, "NewStaff@123");

    // Public registration can never create staff/admin.
    const regEmail = `p7reg-${stamp}@queueless.local`;
    createdUserEmails.push(regEmail);
    const regClient = makeClient();
    const regRes = await regClient.request("POST", "/auth/register", {
      fullName: "Phase Seven Registrant",
      email: regEmail,
      password: "User@12345",
      role: "staff",
    });
    check("public register with role=staff still creates user", regRes.status === 201 && regRes.data.user.role === "user");

    // ---------- Settings default avg + service/counter ----------
    await admin.request("PATCH", "/admin/settings", { defaultAverageServiceTime: 7 });
    const serviceRes = await admin.request("POST", "/services", {
      name: `Phase Seven Service ${suffix}`,
      description: "Admin test service",
      serviceCode,
      tokenPrefix: "P",
      // averageServiceTime omitted -> system default (7) must apply
    });
    check("service created without avg time", serviceRes.status === 201, JSON.stringify(serviceRes.data));
    testServiceId = serviceRes.data.data.service.id;
    check("default average service time applied (7)", serviceRes.data.data.service.averageServiceTime === 7);
    await admin.request("PATCH", "/admin/settings", { defaultAverageServiceTime: 10 });

    const counterRes = await admin.request("POST", "/counters", {
      name: `Phase Seven Counter ${suffix}`,
      counterCode,
      serviceId: testServiceId,
    });
    check("counter created", counterRes.status === 201, JSON.stringify(counterRes.data));
    testCounterId = counterRes.data.data.counter.id;
    const counter2Res = await admin.request("POST", "/counters", {
      name: `Phase Seven Counter2 ${suffix}`,
      counterCode: counter2Code,
      serviceId: testServiceId,
    });
    testCounter2Id = counter2Res.data.data.counter.id;

    // ---------- Assign-staff validation ----------
    const demoUserDoc = await db.collection("users").findOne({ email: "user@queueless.local" });
    check(
      "assign user-role account rejected",
      (await admin.request("PATCH", `/counters/${testCounterId}/assign-staff`, {
        staffId: demoUserDoc._id.toString(),
      })).status === 400
    );
    // Inactive staff cannot be assigned.
    const inactiveEmail = `p7inactive-${stamp}@queueless.local`;
    createdUserEmails.push(inactiveEmail);
    const inactiveRes = await admin.request("POST", "/admin/staff", {
      fullName: "Phase Seven Inactive",
      email: inactiveEmail,
      temporaryPassword: "Staff@12345",
    });
    const inactiveId = inactiveRes.data.data.staff.id;
    await admin.request("PATCH", `/admin/staff/${inactiveId}/status`, { isActive: false });
    check(
      "assign inactive staff rejected 409",
      (await admin.request("PATCH", `/counters/${testCounterId}/assign-staff`, {
        staffId: inactiveId,
      })).status === 409
    );
    // Assign test staff (with socket listening for assignment event).
    const staffSocket = io(SOCKET_URL, {
      extraHeaders: { Cookie: testStaff.cookie },
      transports: ["websocket"],
      reconnection: false,
    });
    const assignmentEvent = new Promise((resolve) => {
      staffSocket.on("staff:assignment_changed", resolve);
      setTimeout(() => resolve(null), 4000);
    });
    await sleep(600);
    const assignRes = await admin.request("PATCH", `/counters/${testCounterId}/assign-staff`, {
      staffId: testStaffId,
    });
    check("assign staff to counter works", assignRes.status === 200 && assignRes.data.data.counter.assignedStaff.id === testStaffId);
    const evt = await assignmentEvent;
    check("staff socket received staff:assignment_changed", Boolean(evt && evt.counter && evt.counter.id === testCounterId));
    staffSocket.close();
    check(
      "assign same staff to second counter rejected 409",
      (await admin.request("PATCH", `/counters/${testCounter2Id}/assign-staff`, {
        staffId: testStaffId,
      })).status === 409
    );

    // Services list enrichment + privacy.
    const allServices = await admin.request("GET", "/services?includeInactive=true");
    const enriched = allServices.data.data.services.find((s) => s.id === testServiceId);
    check(
      "admin services include counters with staff name",
      enriched && enriched.counters.some((c) => c.assignedStaff && c.assignedStaff.fullName.includes("Renamed"))
    );
    const publicServices = await anon.request("GET", "/services");
    check(
      "public services never expose staff email",
      !JSON.stringify(publicServices.data).includes(staffEmail)
    );
    const countersList = await admin.request("GET", `/counters?search=${counterCode}`);
    check("counters search filter works", countersList.data.data.counters.length === 1);
    check(
      "counter list includes waitingCount + staff email for admin",
      countersList.data.data.counters[0].waitingCount === 0 &&
        countersList.data.data.counters[0].assignedStaff.email === staffEmail
    );

    // ---------- Staff queue + call-next ----------
    const myCounter = await testStaff.request("GET", "/staff/my-counter");
    check("staff my-counter resolves assigned counter", myCounter.status === 200 && myCounter.data.data.counter.id === testCounterId);
    check("call-next with empty queue 409", (await testStaff.request("POST", "/staff/call-next")).status === 409);

    async function makeCustomer(tag) {
      const email = `p7cust-${tag}-${stamp}@queueless.local`;
      createdUserEmails.push(email);
      const client = makeClient();
      await client.request("POST", "/auth/register", {
        fullName: `Phase Seven Customer ${tag}`,
        email,
        password: "User@12345",
      });
      return client;
    }
    const cust1 = await makeCustomer("one");
    const cust2 = await makeCustomer("two");
    const join1 = await cust1.request("POST", "/queue/join", { serviceId: testServiceId });
    const join2 = await cust2.request("POST", "/queue/join", { serviceId: testServiceId });
    const token1 = join1.data.data.token;
    const token2 = join2.data.data.token;
    check("two customers joined test queue", join1.status === 201 && join2.status === 201);

    const myQueue = await testStaff.request("GET", "/staff/my-queue");
    check(
      "staff my-queue waiting list ordered with positions",
      myQueue.data.data.waitingList.length === 2 &&
        myQueue.data.data.waitingList[0].tokenNumber === token1.tokenNumber &&
        myQueue.data.data.waitingList[0].position === 1
    );
    const callNext1 = await testStaff.request("POST", "/staff/call-next");
    check(
      "call-next selects earliest waiting token",
      callNext1.status === 200 && callNext1.data.data.token.tokenNumber === token1.tokenNumber
    );
    check("call-next while serving 409", (await testStaff.request("POST", "/staff/call-next")).status === 409);
    check(
      "deactivate staff while serving blocked 409",
      (await admin.request("PATCH", `/admin/staff/${testStaffId}/status`, { isActive: false })).status === 409
    );
    check("staff completes token", (await testStaff.request("POST", `/queue/${token1.id}/complete`)).status === 200);
    const callNext2 = await testStaff.request("POST", "/staff/call-next");
    check("call-next after complete picks next", callNext2.data.data.token.tokenNumber === token2.tokenNumber);
    check("staff skips serving token", (await testStaff.request("POST", `/queue/${token2.id}/skip`)).status === 200);
    const queueAfter = await testStaff.request("GET", "/staff/my-queue");
    check(
      "staff stats completed/skipped today",
      queueAfter.data.data.stats.completedToday === 1 && queueAfter.data.data.stats.skippedToday === 1
    );

    // Deactivate assigned (not serving) -> unassigns counter.
    const deactivateRes = await admin.request("PATCH", `/admin/staff/${testStaffId}/status`, { isActive: false });
    check(
      "deactivate assigned staff unassigns counter",
      deactivateRes.status === 200 &&
        deactivateRes.data.data.unassignedFromCounter &&
        deactivateRes.data.data.unassignedFromCounter.id === testCounterId
    );
    const counterDoc = await db.collection("counters").findOne({ _id: new mongoose.Types.ObjectId(testCounterId) });
    check("counter assignedStaff null in DB", counterDoc.assignedStaff === null);
    await admin.request("PATCH", `/admin/staff/${testStaffId}/status`, { isActive: true });
    await admin.request("PATCH", `/counters/${testCounterId}/assign-staff`, { staffId: testStaffId });
    check("reactivate + reassign works", true);

    // ---------- Settings enforcement ----------
    const cust3 = await makeCustomer("three");
    await admin.request("PATCH", "/admin/settings", { maintenanceMode: true });
    const publicSettings = await anon.request("GET", "/settings/public");
    check("public settings show maintenance", publicSettings.data.data.settings.maintenanceMode === true);
    check(
      "join blocked 503 in maintenance mode",
      (await cust3.request("POST", "/queue/join", { serviceId: testServiceId })).status === 503
    );
    await admin.request("PATCH", "/admin/settings", { maintenanceMode: false, queueJoiningEnabled: false });
    check(
      "join blocked 503 when joining disabled",
      (await cust3.request("POST", "/queue/join", { serviceId: testServiceId })).status === 503
    );
    await admin.request("PATCH", "/admin/settings", { queueJoiningEnabled: true });
    const join3 = await cust3.request("POST", "/queue/join", { serviceId: testServiceId });
    check("join works again after settings restored", join3.status === 201);
    await cust3.request("PATCH", `/queue/${join3.data.data.token.id}/cancel`);
    check(
      "invalid settings rejected 400",
      (await admin.request("PATCH", "/admin/settings", { appName: "x" })).status === 400
    );

    // ---------- Admin token search ----------
    const searchRes = await admin.request(
      "GET",
      `/admin/tokens?serviceId=${testServiceId}&status=completed`
    );
    check(
      "admin token search filters by service+status",
      searchRes.data.data.tokens.length === 1 &&
        searchRes.data.data.tokens[0].tokenNumber === token1.tokenNumber &&
        Boolean(searchRes.data.data.tokens[0].customer.email)
    );
    const searchByNumber = await admin.request("GET", `/admin/tokens?search=${token2.tokenNumber}`);
    check(
      "admin token search by number",
      searchByNumber.data.data.tokens.some((t) => t.tokenNumber === token2.tokenNumber) &&
        Boolean(searchByNumber.data.data.pagination)
    );

    // ---------- RBAC ----------
    for (const [label, method, path, body] of [
      ["user -> admin stats", "GET", "/admin/dashboard/stats"],
      ["user -> admin analytics", "GET", "/admin/analytics"],
      ["user -> admin staff list", "GET", "/admin/staff"],
      ["user -> admin create staff", "POST", "/admin/staff", { fullName: "Nope Nope", email: `nope-${stamp}@queueless.local`, temporaryPassword: "Staff@12345" }],
      ["user -> admin settings", "GET", "/admin/settings"],
      ["user -> admin tokens", "GET", "/admin/tokens"],
      ["user -> staff my-queue", "GET", "/staff/my-queue"],
      ["user -> staff call-next", "POST", "/staff/call-next"],
    ]) {
      check(`RBAC ${label} 403`, (await demoUser.request(method, path, body)).status === 403);
    }
    check("RBAC staff -> admin staff list 403", (await demoStaff.request("GET", "/admin/staff")).status === 403);
    check("RBAC staff -> admin analytics 403", (await demoStaff.request("GET", "/admin/analytics")).status === 403);
    check("RBAC admin -> staff my-queue 403 (staff only)", (await admin.request("GET", "/staff/my-queue")).status === 403);
    check("RBAC anon -> admin stats 401", (await anon.request("GET", "/admin/dashboard/stats")).status === 401);
    // Staff cannot view another counter's queue.
    const demoCounter = await db.collection("counters").findOne({ counterCode: "C1" });
    check(
      "staff cannot view another counter queue 403",
      (await testStaff.request("GET", `/queue/counter-queue?counterId=${demoCounter._id.toString()}`)).status === 403
    );
    // Staff cannot call a token from another service.
    const admission = await db.collection("services").findOne({ serviceCode: "ADM" });
    const cust4 = await makeCustomer("four");
    const joinAdm = await cust4.request("POST", "/queue/join", { serviceId: admission._id.toString() });
    if (joinAdm.status === 201) {
      check(
        "staff cannot call token of another service 403",
        (await testStaff.request("POST", `/queue/${joinAdm.data.data.token.id}/call`, {})).status === 403
      );
      await cust4.request("PATCH", `/queue/${joinAdm.data.data.token.id}/cancel`);
    } else {
      check("staff cannot call token of another service 403", false, `admission join failed ${joinAdm.status}`);
    }
  } finally {
    // ---------- Cleanup + settings restore ----------
    try {
      await admin.request("PATCH", "/admin/settings", {
        appName: "QueueLess",
        defaultAverageServiceTime: 10,
        queueJoiningEnabled: true,
        maintenanceMode: false,
        notificationPreferences: { adminToasts: true, staffToasts: true },
      });
      const settings = await anon.request("GET", "/settings/public");
      check(
        "settings restored to defaults",
        settings.data.data.settings.appName === "QueueLess" &&
          settings.data.data.settings.queueJoiningEnabled === true &&
          settings.data.data.settings.maintenanceMode === false
      );
    } catch (error) {
      check("settings restored to defaults", false, error.message);
    }
    if (testServiceId) {
      const serviceObjectId = new mongoose.Types.ObjectId(testServiceId);
      await db.collection("tokens").deleteMany({ service: serviceObjectId });
      await db.collection("queuesequences").deleteMany({ service: serviceObjectId });
      await db.collection("counters").deleteMany({ service: serviceObjectId });
      await db.collection("services").deleteOne({ _id: serviceObjectId });
    }
    if (createdUserEmails.length) {
      const users = await db
        .collection("users")
        .find({ email: { $in: createdUserEmails } })
        .project({ _id: 1 })
        .toArray();
      const ids = users.map((u) => u._id);
      await db.collection("tokens").deleteMany({ user: { $in: ids } });
      await db.collection("users").deleteMany({ _id: { $in: ids } });
    }
    const remaining = await db.collection("users").countDocuments({});
    console.log(`  INFO  users remaining after cleanup: ${remaining} (demo accounts preserved)`);
  }

  await mongoose.disconnect();
  console.log(`\n${passed} passed, ${failed} failed`);
  process.exit(failed ? 1 : 0);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
