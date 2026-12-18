/**
 * QueueLess polish tests: change-password, user notification
 * preferences, notification ownership/dedupe, and queue-number
 * consistency (position / peopleAhead / estimated wait / counter /
 * progress / closed-queue states).
 * Run with backend + MongoDB up:  node tests/polish.test.mjs
 * Real HTTP + cookie sessions against the real API/MongoDB.
 * Everything created here is cleaned up; demo accounts preserved.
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
const oid = (id) => new mongoose.Types.ObjectId(id);

async function register(tag) {
  const client = makeClient();
  const email = `polish-${tag}-${stamp}@queueless.local`;
  const res = await client.request("POST", "/auth/register", {
    fullName: `Polish Tester ${tag}`,
    email,
    password: "Polish@12345",
  });
  return { client, email, id: res.data?.user?.id, res };
}

async function main() {
  console.log("QueueLess polish tests\n");
  await mongoose.connect(MONGO);
  const db = mongoose.connection.db;

  const admin = makeClient();
  let r = await admin.request("POST", "/auth/login", {
    email: "admin@queueless.local",
    password: "Admin@12345",
  });
  check("admin login", r.status === 200, `got ${r.status}`);

  // ---------- Change password ----------
  const pwUser = await register("pw");
  check("register pw user", pwUser.res.status === 201, `got ${pwUser.res.status}`);

  r = await makeClient().request("PATCH", "/users/change-password", {
    currentPassword: "Polish@12345",
    newPassword: "NewPolish@123",
  });
  check("change-password without auth rejected (401)", r.status === 401, `got ${r.status}`);

  r = await pwUser.client.request("PATCH", "/users/change-password", {
    currentPassword: "WrongPass@123",
    newPassword: "NewPolish@123",
  });
  check(
    "wrong current password rejected (401 generic)",
    r.status === 401 && r.data.message === "Current password is incorrect.",
    `got ${r.status} ${JSON.stringify(r.data)}`
  );

  r = await pwUser.client.request("PATCH", "/users/change-password", {
    currentPassword: "Polish@12345",
    newPassword: "weak",
  });
  check("weak new password rejected (400, register rules)", r.status === 400, `got ${r.status}`);

  r = await pwUser.client.request("PATCH", "/users/change-password", {
    currentPassword: "Polish@12345",
    newPassword: "Polish@12345",
  });
  check("new == current rejected (400)", r.status === 400, `got ${r.status}`);

  r = await pwUser.client.request("PATCH", "/users/change-password", {
    currentPassword: "Polish@12345",
    newPassword: "NewPolish@123",
    confirmPassword: "Different@123",
  });
  check("confirm mismatch rejected (400)", r.status === 400, `got ${r.status}`);

  r = await pwUser.client.request("PATCH", "/users/change-password", {
    currentPassword: "Polish@12345",
    newPassword: "NewPolish@123",
    confirmPassword: "NewPolish@123",
  });
  check(
    "change-password succeeds, no password/hash in response",
    r.status === 200 && !/\$2[aby]\$/.test(JSON.stringify(r.data)),
    `got ${r.status} ${JSON.stringify(r.data)}`
  );

  r = await makeClient().request("POST", "/auth/login", {
    email: pwUser.email,
    password: "Polish@12345",
  });
  check("old password no longer logs in (401)", r.status === 401, `got ${r.status}`);
  r = await makeClient().request("POST", "/auth/login", {
    email: pwUser.email,
    password: "NewPolish@123",
  });
  check("new password logs in (200)", r.status === 200, `got ${r.status}`);

  // ---------- Notification preferences ----------
  const userA = await register("a");
  const userB = await register("b");
  const userC = await register("c");
  const userD = await register("d");
  const userE = await register("e");
  check(
    "preference defaults are all on",
    userA.res.data.user.notificationPreferences?.emailNotifications === true &&
      userA.res.data.user.notificationPreferences?.positionUpdateNotifications === true &&
      userA.res.data.user.notificationPreferences?.announcementNotifications === true,
    JSON.stringify(userA.res.data.user.notificationPreferences)
  );

  r = await userA.client.request("PATCH", "/users/profile", {
    notificationPreferences: { announcementNotifications: false },
  });
  check(
    "PATCH profile persists one preference, others stay on",
    r.status === 200 &&
      r.data.user.notificationPreferences.announcementNotifications === false &&
      r.data.user.notificationPreferences.emailNotifications === true,
    JSON.stringify(r.data)
  );
  r = await userA.client.request("GET", "/users/profile");
  check(
    "preference survives refetch",
    r.data.user.notificationPreferences.announcementNotifications === false
  );
  r = await userA.client.request("PATCH", "/users/profile", {
    notificationPreferences: { emailNotifications: "yes" },
  });
  check("non-boolean preference rejected (400)", r.status === 400, `got ${r.status}`);
  r = await userA.client.request("PATCH", "/users/profile", {
    role: "admin",
    notificationPreferences: { emailNotifications: false },
  });
  check("role escalation via profile still rejected (400)", r.status === 400, `got ${r.status}`);

  r = await userD.client.request("PATCH", "/users/profile", {
    notificationPreferences: { positionUpdateNotifications: false },
  });
  check("user D opts out of position updates", r.status === 200, `got ${r.status}`);

  // ---------- Queue consistency ----------
  const staffHash = await bcrypt.hash("Staff@12345", 10);
  const staffInsert = await db.collection("users").insertOne({
    fullName: "Polish Test Staff",
    email: `polish-staff-${stamp}@queueless.local`,
    password: staffHash,
    role: "staff",
    avatar: "",
    isActive: true,
    createdAt: new Date(),
    updatedAt: new Date(),
  });
  const staffId = String(staffInsert.insertedId);
  const staff = makeClient();
  r = await staff.request("POST", "/auth/login", {
    email: `polish-staff-${stamp}@queueless.local`,
    password: "Staff@12345",
  });
  check("staff login", r.status === 200, `got ${r.status}`);

  r = await admin.request("POST", "/services", {
    name: "Polish Test Service",
    serviceCode: `P${suffix}`,
    tokenPrefix: "P",
    averageServiceTime: 10,
  });
  check("admin creates service", r.status === 201, JSON.stringify(r.data));
  const serviceId = r.data?.data?.service?.id;

  // Empty queue, no counter: closed (estimate is hypothetical and
  // must be hidden by clients while isOpen is false).
  r = await userA.client.request("GET", `/queue/status/${serviceId}`);
  const closedQueue = r.data?.data?.queue;
  check(
    "no-counter queue: isOpen false, empty counts",
    closedQueue?.isOpen === false &&
      closedQueue?.joiningEnabled === true &&
      closedQueue?.maintenanceMode === false &&
      closedQueue?.waitingCount === 0 &&
      closedQueue?.nowServing?.length === 0 &&
      closedQueue?.nextToken === null,
    JSON.stringify(closedQueue)
  );
  r = await userA.client.request("GET", "/services");
  const summary = r.data?.data?.services?.find((s) => s.id === serviceId)?.queue;
  check(
    "service summary agrees: closed",
    summary?.isOpen === false && typeof summary?.estimatedWaitForNewJoiner === "number",
    JSON.stringify(summary)
  );

  r = await admin.request("POST", "/counters", {
    name: "Polish Counter 1",
    counterCode: `PC${suffix}`,
    serviceId,
    assignedStaffId: staffId,
  });
  check("admin creates counter", r.status === 201, JSON.stringify(r.data));
  const counterId = r.data?.data?.counter?.id;

  r = await userA.client.request("GET", `/queue/status/${serviceId}`);
  check(
    "open empty queue: isOpen true, new-joiner estimate 0",
    r.data.data.queue.isOpen === true &&
      r.data.data.queue.estimatedWaitingTimeForNewToken === 0,
    JSON.stringify(r.data.data.queue)
  );

  const joinA = await userA.client.request("POST", "/queue/join", { serviceId });
  const tokenA = joinA.data?.data?.token;
  check(
    "first join: position 1, 0 ahead, 0 min, counter null, progress 90",
    tokenA?.position === 1 &&
      tokenA?.peopleAhead === 0 &&
      tokenA?.estimatedWaitingTime === 0 &&
      tokenA?.counter === null &&
      tokenA?.progressPercent === 90,
    JSON.stringify(tokenA)
  );
  const joinB = await userB.client.request("POST", "/queue/join", { serviceId });
  const tokenB = joinB.data?.data?.token;
  check(
    "second join: position 2, 1 ahead, 10 min, counter null",
    tokenB?.position === 2 &&
      tokenB?.peopleAhead === 1 &&
      tokenB?.estimatedWaitingTime === 10 &&
      tokenB?.counter === null,
    JSON.stringify(tokenB)
  );

  r = await staff.request("POST", "/staff/call-next", {});
  check(
    "called token: serving, counter shown, 0 min, progress 100",
    r.data?.data?.token?.status === "serving" &&
      r.data?.data?.token?.counter?.id === counterId &&
      r.data?.data?.token?.estimatedWaitingTime === 0 &&
      r.data?.data?.token?.progressPercent === 100,
    JSON.stringify(r.data?.data?.token)
  );
  r = await userB.client.request("GET", "/queue/my-token");
  check(
    "waiting behind serving: position 1, 1 ahead, 10 min, nowServing set",
    r.data.data.token.position === 1 &&
      r.data.data.token.peopleAhead === 1 &&
      r.data.data.token.estimatedWaitingTime === 10 &&
      r.data.data.token.nowServing.includes(tokenA.tokenNumber) &&
      r.data.data.token.counter === null,
    JSON.stringify(r.data.data.token)
  );

  // Pause the only counter: waiting estimate becomes null, queue closed.
  r = await staff.request("PATCH", `/queue/counters/${counterId}/pause`, {});
  check("staff pauses counter", r.status === 200, `got ${r.status}`);
  r = await userB.client.request("GET", "/queue/my-token");
  check(
    "all counters paused: waiting estimate null, position/ahead exact",
    r.data.data.token.estimatedWaitingTime === null &&
      r.data.data.token.position === 1 &&
      r.data.data.token.peopleAhead === 1,
    JSON.stringify(r.data.data.token)
  );
  r = await userB.client.request("GET", `/queue/status/${serviceId}`);
  check(
    "paused queue status: isOpen false, waitingCount 1",
    r.data.data.queue.isOpen === false &&
      r.data.data.queue.waitingCount === 1,
    JSON.stringify(r.data.data.queue)
  );
  r = await staff.request("PATCH", `/queue/counters/${counterId}/resume`, {});
  check("staff resumes counter", r.status === 200, `got ${r.status}`);

  r = await staff.request("POST", `/queue/${tokenA.id}/complete`, {});
  check("complete A", r.status === 200, `got ${r.status}`);
  r = await userA.client.request("GET", "/queue/my-history?status=completed");
  const historyA = r.data?.data?.tokens?.[0];
  check(
    "completed history: counter/position/ahead/estimate null, progress 100",
    historyA?.counter === null &&
      historyA?.position === null &&
      historyA?.peopleAhead === null &&
      historyA?.estimatedWaitingTime === null &&
      historyA?.progressPercent === 100,
    JSON.stringify(historyA)
  );
  r = await userB.client.request("GET", "/queue/my-token");
  check(
    "B next after completion: position 1, 0 ahead, 0 min",
    r.data.data.token.position === 1 &&
      r.data.data.token.peopleAhead === 0 &&
      r.data.data.token.estimatedWaitingTime === 0,
    JSON.stringify(r.data.data.token)
  );

  // Call then skip B: reached serving, so progress 100, counter null after.
  await staff.request("POST", "/staff/call-next", {});
  r = await staff.request("POST", `/queue/${tokenB.id}/skip`, {});
  check(
    "skipped after being called: progress 100, counter null, estimate null",
    r.data?.data?.token?.progressPercent === 100 &&
      r.data?.data?.token?.counter === null &&
      r.data?.data?.token?.estimatedWaitingTime === null,
    JSON.stringify(r.data?.data?.token)
  );

  // ---------- Position-notification preference ----------
  const joinC = await userC.client.request("POST", "/queue/join", { serviceId });
  const tokenC = joinC.data?.data?.token;
  const joinD = await userD.client.request("POST", "/queue/join", { serviceId });
  check("C and D joined", joinC.status === 201 && joinD.status === 201);
  await userC.client.request("PATCH", `/queue/${tokenC.id}/cancel`, {});
  r = await userD.client.request("GET", "/notifications?limit=50");
  check(
    "opted-out user gets no position milestone notification",
    !r.data.data.notifications.some((n) => n.type === "position_updated"),
    JSON.stringify(r.data.data.notifications.map((n) => n.type))
  );
  const joinE = await userE.client.request("POST", "/queue/join", { serviceId });
  const tokenD = joinD.data?.data?.token;
  await userD.client.request("PATCH", `/queue/${tokenD.id}/cancel`, {});
  r = await userE.client.request("GET", "/notifications?limit=50");
  check(
    "default-on user gets position milestone notification",
    r.data.data.notifications.some((n) => n.type === "position_updated"),
    JSON.stringify(r.data.data.notifications.map((n) => n.type))
  );

  // ---------- Announcement preference ----------
  const joinA2 = await userA.client.request("POST", "/queue/join", { serviceId });
  check("A rejoins for announcement test", joinA2.status === 201, `got ${joinA2.status}`);
  r = await admin.request("POST", "/admin/announcements", {
    title: `Polish announcement ${suffix}`,
    message: "Polish test announcement message.",
    audience: "service",
    serviceId,
  });
  check("admin creates service announcement", r.status === 201, JSON.stringify(r.data));
  const announcementId = r.data?.data?.announcement?.id;
  r = await userA.client.request("GET", "/notifications?limit=50");
  check(
    "announcement-opted-out user receives no announcement",
    !r.data.data.notifications.some((n) => n.type === "announcement"),
    JSON.stringify(r.data.data.notifications.map((n) => n.type))
  );
  r = await userE.client.request("GET", "/notifications?limit=50");
  check(
    "default-on user receives announcement",
    r.data.data.notifications.some((n) => n.type === "announcement"),
    JSON.stringify(r.data.data.notifications.map((n) => n.type))
  );

  // ---------- Notification ownership / unread / dedupe ----------
  r = await userE.client.request("GET", "/notifications/unread-count");
  const unreadBefore = r.data?.data?.unreadCount;
  const listE = await userE.client.request("GET", "/notifications?limit=50");
  const firstUnread = listE.data.data.notifications.find((n) => !n.isRead);
  check(
    "unread-count endpoint matches list",
    typeof unreadBefore === "number" &&
      unreadBefore ===
        listE.data.data.notifications.filter((n) => !n.isRead).length &&
      listE.data.data.unreadCount === unreadBefore,
    `count=${unreadBefore}`
  );
  r = await userA.client.request(
    "PATCH",
    `/notifications/${firstUnread.id}/read`,
    {}
  );
  check("cannot mark another user's notification read (404)", r.status === 404, `got ${r.status}`);
  r = await userE.client.request(
    "PATCH",
    `/notifications/${firstUnread.id}/read`,
    {}
  );
  check(
    "mark own read decrements unread count",
    r.status === 200 && r.data.data.unreadCount === unreadBefore - 1,
    JSON.stringify(r.data)
  );
  r = await userE.client.request("PATCH", "/notifications/read-all", {});
  check(
    "mark-all-read returns real remaining count (0)",
    r.status === 200 && r.data.data.unreadCount === 0,
    JSON.stringify(r.data)
  );
  r = await userE.client.request("GET", "/notifications/unread-count");
  check("unread count is 0 after mark-all", r.data.data.unreadCount === 0);

  const dupes = await db
    .collection("notifications")
    .aggregate([
      { $match: { dedupeKey: { $exists: true } } },
      { $group: { _id: "$dedupeKey", count: { $sum: 1 } } },
      { $match: { count: { $gt: 1 } } },
    ])
    .toArray();
  check("no duplicate dedupeKeys in notifications", dupes.length === 0, JSON.stringify(dupes));

  // ---------- Cleanup ----------
  const testUserIds = [pwUser, userA, userB, userC, userD, userE]
    .map((u) => u.id)
    .filter(Boolean)
    .map(oid);
  testUserIds.push(oid(staffId));
  await db.collection("notifications").deleteMany({ user: { $in: testUserIds } });
  if (announcementId) {
    await db.collection("announcements").deleteMany({ _id: oid(announcementId) });
  }
  await db.collection("tokens").deleteMany({ service: oid(serviceId) });
  await db.collection("queuesequences").deleteMany({ service: oid(serviceId) });
  await db.collection("counters").deleteMany({ _id: oid(counterId) });
  await db.collection("services").deleteMany({ _id: oid(serviceId) });
  await db.collection("users").deleteMany({ _id: { $in: testUserIds } });
  console.log("\n  Cleanup done (demo accounts + seeded data preserved).");

  await mongoose.disconnect();
  console.log(`\nPolish tests: ${passed} passed, ${failed} failed.`);
  process.exit(failed ? 1 : 0);
}

main().catch(async (error) => {
  console.error("Polish tests crashed:", error);
  await mongoose.disconnect().catch(() => {});
  process.exit(1);
});
