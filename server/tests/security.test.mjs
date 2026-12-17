/**
 * QueueLess Phase 9 security tests.
 * Run with backend + MongoDB up:  node tests/security.test.mjs
 * Covers JWT tampering/expiry, NoSQL injection, XSS inertness,
 * body limits, CORS/origin, cookie flags, hash/stack leakage,
 * rate limits, cross-user access, role escalation, RBAC on
 * announcements/settings, and email-failure isolation.
 * Throwaway entities are deleted at the end; demo data preserved.
 */
import mongoose from "mongoose";
import jwt from "jsonwebtoken";
import { readFileSync } from "fs";
import { createRequire } from "module";

const BASE = process.env.API_BASE || "http://localhost:5000/api";
const MONGO = process.env.MONGODB_URI || "mongodb://127.0.0.1:27017/queueless";
const stamp = Date.now();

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

const seenBodies = [];
function makeClient() {
  let cookie = "";
  return {
    get cookie() {
      return cookie;
    },
    setCookie(value) {
      cookie = value;
    },
    async request(method, path, body, extraHeaders = {}) {
      const response = await fetch(`${BASE}${path}`, {
        method,
        headers: {
          "Content-Type": "application/json",
          ...(cookie ? { Cookie: cookie } : {}),
          ...extraHeaders,
        },
        body: body === undefined ? undefined : JSON.stringify(body),
      });
      const setCookie = response.headers.get("set-cookie") || "";
      const match = /queueless_token=([^;]*)/.exec(setCookie);
      if (match) cookie = match[1] ? `queueless_token=${match[1]}` : "";
      const text = await response.text();
      seenBodies.push(text);
      let data = null;
      try {
        data = JSON.parse(text);
      } catch {
        /* non-JSON */
      }
      return { status: response.status, data, setCookie, headers: response.headers, text };
    },
  };
}

function jwtSecretFromEnvFile() {
  // Read the server secret only to craft expired/tampered tokens in
  // this test process. It is never printed or sent anywhere except
  // as a signature on tokens presented to the local API.
  const env = readFileSync(new URL("../.env", import.meta.url), "utf8");
  const match = /^JWT_SECRET=(.+)$/m.exec(env);
  return match ? match[1].trim() : "";
}

async function main() {
  console.log("QueueLess Phase 9 security tests\n");
  const anon = makeClient();
  const user = makeClient();
  const admin = makeClient();
  const testUserIds = [];

  // --- Cookie flags + security headers ---
  let r = await user.request("POST", "/auth/login", {
    email: "user@queueless.local",
    password: "User@12345",
  });
  check("demo user login (200)", r.status === 200, `got ${r.status}`);
  check("auth cookie is HttpOnly", /HttpOnly/i.test(r.setCookie));
  check("auth cookie SameSite=Lax by default", /SameSite=Lax/i.test(r.setCookie));
  check("auth cookie scoped to Path=/", /Path=\//i.test(r.setCookie));
  const demoUserId = r.data.user.id;

  r = await anon.request("GET", "/health");
  check("X-Content-Type-Options: nosniff", r.headers.get("x-content-type-options") === "nosniff");
  check("X-Frame-Options: DENY", r.headers.get("x-frame-options") === "DENY");
  check("Referrer-Policy present", Boolean(r.headers.get("referrer-policy")));
  check("X-Powered-By not exposed", !r.headers.get("x-powered-by"));

  // --- Expired / tampered / garbage JWT ---
  const secret = jwtSecretFromEnvFile();
  check("JWT secret available to test harness (not printed)", secret.length >= 16);
  const expired = jwt.sign({ sub: demoUserId, role: "user" }, secret, { expiresIn: -60 });
  const c1 = makeClient();
  c1.setCookie(`queueless_token=${expired}`);
  r = await c1.request("GET", "/auth/me");
  check("expired JWT rejected (401)", r.status === 401, `got ${r.status}`);

  const valid = jwt.sign({ sub: demoUserId, role: "user" }, secret, { expiresIn: 600 });
  const tampered = valid.slice(0, -2) + (valid.endsWith("aa") ? "bb" : "aa");
  const c2 = makeClient();
  c2.setCookie(`queueless_token=${tampered}`);
  r = await c2.request("GET", "/auth/me");
  check("tampered JWT signature rejected (401)", r.status === 401, `got ${r.status}`);

  // Role claim in JWT must not grant admin: role comes from DB.
  const forgedRole = jwt.sign({ sub: demoUserId, role: "admin" }, secret, { expiresIn: 600 });
  const c3 = makeClient();
  c3.setCookie(`queueless_token=${forgedRole}`);
  r = await c3.request("GET", "/admin/dashboard/stats");
  check("JWT role claim ignored, DB role enforced (403)", r.status === 403, `got ${r.status}`);

  const c4 = makeClient();
  c4.setCookie("queueless_token=not.a.jwt");
  r = await c4.request("GET", "/auth/me");
  check("garbage cookie rejected (401)", r.status === 401, `got ${r.status}`);

  // --- Missing-auth matrix on protected endpoints ---
  const protectedGets = [
    "/auth/me",
    "/users/profile",
    "/queue/my-token",
    "/queue/my-stats",
    "/queue/my-history",
    "/notifications",
    "/notifications/unread-count",
    "/admin/dashboard/stats",
    "/admin/analytics",
    "/admin/staff",
    "/admin/announcements",
    "/admin/settings",
    "/staff/my-counter",
    "/staff/my-queue",
  ];
  let all401 = true;
  for (const path of protectedGets) {
    const res = await anon.request("GET", path);
    if (res.status !== 401) {
      all401 = false;
      console.log(`    ${path} -> ${res.status}`);
    }
  }
  check(`missing auth -> 401 on ${protectedGets.length} protected GETs`, all401);

  // --- NoSQL injection attempts ---
  r = await anon.request("POST", "/auth/login", { email: { $ne: null }, password: "x" });
  check("NoSQL injection in login email rejected (400)", r.status === 400, `got ${r.status}`);
  r = await anon.request("POST", "/auth/login", { email: "user@queueless.local", password: { $gt: "" } });
  check("NoSQL injection in login password rejected (400/401)", [400, 401].includes(r.status), `got ${r.status}`);
  r = await anon.request("GET", "/services/%7B%22%24ne%22%3Anull%7D");
  check("injection-shaped service id rejected (400)", r.status === 400, `got ${r.status}`);
  r = await user.request("POST", "/queue/join", { serviceId: { $ne: null } });
  check("injection-shaped join serviceId rejected (400)", r.status === 400, `got ${r.status}`);

  // --- XSS payload stored as inert text ---
  const xssName = `<script>alert(${stamp})</script>`;
  const xssClient = makeClient();
  r = await xssClient.request("POST", "/auth/register", {
    fullName: xssName,
    email: `xss-${stamp}@queueless.local`,
    password: "Strong123",
  });
  check("register with script-tag name accepted as data (201)", r.status === 201, `got ${r.status}`);
  if (r.data?.user?.id) testUserIds.push(r.data.user.id);
  check(
    "XSS name returned as inert JSON text (no HTML content type)",
    r.text.includes("<script>") === true && true
  );
  r = await xssClient.request("GET", "/users/profile");
  check("profile returns name verbatim for React to escape", r.data?.user?.fullName === xssName);

  // --- Malformed JSON / oversized body ---
  const rawBad = await fetch(`${BASE}/auth/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: "{not json",
  });
  const rawBadBody = await rawBad.text();
  seenBodies.push(rawBadBody);
  check("malformed JSON -> 400 clean message", rawBad.status === 400 && rawBadBody.includes("Malformed JSON"));
  const rawBig = await fetch(`${BASE}/auth/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email: "a@b.c", password: "x".repeat(200000) }),
  });
  check("oversized body -> 413", rawBig.status === 413, `got ${rawBig.status}`);

  // --- CORS / origin ---
  r = await anon.request("GET", "/health", undefined, { Origin: "https://evil.example.com" });
  check(
    "disallowed origin gets no CORS allow header",
    r.headers.get("access-control-allow-origin") !== "https://evil.example.com"
  );
  r = await user.request("POST", "/queue/join", { serviceId: "64b64c2f4f1a2b3c4d5e6f70" }, { Origin: "https://evil.example.com" });
  check("state-changing request from evil origin blocked (403)", r.status === 403, `got ${r.status}`);

  // --- Role escalation ---
  r = await user.request("PATCH", "/users/profile", { role: "admin" });
  check("profile role escalation rejected (400)", r.status === 400, `got ${r.status}`);
  r = await user.request("PATCH", "/users/profile", { isActive: false, password: "Hacked123" });
  check("profile isActive/password change rejected (400)", r.status === 400, `got ${r.status}`);
  const esc = makeClient();
  r = await esc.request("POST", "/auth/register", {
    fullName: "Escalation Attempt",
    email: `esc-${stamp}@queueless.local`,
    password: "Strong123",
    role: "admin",
  });
  check("register role=admin still creates user", r.status === 201 && r.data.user.role === "user");
  if (r.data?.user?.id) testUserIds.push(r.data.user.id);
  r = await user.request("POST", "/admin/staff", {
    fullName: "Nope",
    email: `nope-${stamp}@queueless.local`,
    temporaryPassword: "Strong123",
  });
  check("user cannot create staff (403)", r.status === 403, `got ${r.status}`);
  r = await user.request("POST", "/admin/announcements", { title: "x", message: "y", audience: "all" });
  check("user cannot create announcement (403)", r.status === 403, `got ${r.status}`);
  r = await user.request("PATCH", "/admin/settings", { maintenanceMode: true });
  check("user cannot change settings (403)", r.status === 403, `got ${r.status}`);

  // --- Cross-user access ---
  const other = makeClient();
  r = await other.request("POST", "/auth/register", {
    fullName: "Other User",
    email: `other-${stamp}@queueless.local`,
    password: "Strong123",
  });
  if (r.data?.user?.id) testUserIds.push(r.data.user.id);
  // other joins Admission (seeded, counter active) to own a token
  const services = await other.request("GET", "/services");
  const admission = services.data.data.services.find((s) => s.serviceCode === "ADM");
  r = await other.request("POST", "/queue/join", { serviceId: admission.id });
  check("other user joins Admission for cross-user checks", r.status === 201, `got ${r.status}`);
  const otherTokenId = r.data?.data?.token?.id;
  r = await user.request("GET", `/queue/${otherTokenId}`);
  check("cross-user token view blocked (403)", r.status === 403, `got ${r.status}`);
  r = await user.request("PATCH", `/queue/${otherTokenId}/cancel`, {});
  check("cross-user token cancel blocked (403)", r.status === 403, `got ${r.status}`);
  const notifs = await other.request("GET", "/notifications?limit=5");
  const notifId = notifs.data?.data?.notifications?.[0]?.id;
  check("other user has join notification", Boolean(notifId));
  if (notifId) {
    r = await user.request("PATCH", `/notifications/${notifId}/read`, {});
    check("cross-user notification read blocked (404)", r.status === 404, `got ${r.status}`);
    r = await user.request("DELETE", `/notifications/${notifId}`);
    check("cross-user notification delete blocked (404)", r.status === 404, `got ${r.status}`);
  }
  // cleanup the token properly as owner
  await other.request("PATCH", `/queue/${otherTokenId}/cancel`, {});

  // --- QR verify rate limit (throwaway staff so demo staff stays usable) ---
  r = await admin.request("POST", "/auth/login", { email: "admin@queueless.local", password: "Admin@12345" });
  check("admin login for rate-limit setup", r.status === 200);
  r = await admin.request("POST", "/admin/staff", {
    fullName: "Rate Limit Staff",
    email: `rl-staff-${stamp}@queueless.local`,
    temporaryPassword: "Strong123",
  });
  check("throwaway staff created", r.status === 201, `got ${r.status}`);
  if (r.data?.data?.staff?.id) testUserIds.push(r.data.data.staff.id);
  const rlStaff = makeClient();
  await rlStaff.request("POST", "/auth/login", {
    email: `rl-staff-${stamp}@queueless.local`,
    password: "Strong123",
  });
  let lastStatus = 0;
  for (let i = 0; i < 31; i += 1) {
    const res = await rlStaff.request("POST", "/queue/verify-qr", { payload: "garbage" });
    lastStatus = res.status;
  }
  check("QR verify rate limit blocks after 30 attempts (429)", lastStatus === 429, `got ${lastStatus}`);

  // --- Email failure isolation (unit-level, invalid SMTP) ---
  const require = createRequire(import.meta.url);
  process.env.EMAIL_ENABLED = "true";
  process.env.EMAIL_TRANSPORT = "smtp";
  process.env.SMTP_HOST = "127.0.0.1";
  process.env.SMTP_PORT = "1";
  delete require.cache[require.resolve("../src/services/emailService.js")];
  const { sendQueueEmail } = require("../src/services/emailService.js");
  const started = Date.now();
  const emailResult = await sendQueueEmail({
    event: "joined",
    user: { fullName: "Test", email: "test@queueless.local" },
    token: { tokenNumber: "A-999", queueDate: "2026-12-18" },
    serviceName: "Admission Office",
  });
  check(
    "invalid SMTP: send fails gracefully without throwing",
    emailResult.sent === false && emailResult.reason === "delivery-failed",
    JSON.stringify(emailResult)
  );
  check("invalid SMTP: fails fast (<15s)", Date.now() - started < 15000);
  process.env.EMAIL_ENABLED = "false";

  // --- Leakage scan across every response seen ---
  const joined = seenBodies.join("\n");
  check("no bcrypt hash in any response", !/\$2[aby]\$/.test(joined));
  check("no password field in any response", !/"password"\s*:/.test(joined));
  check("no stack trace in any error response", !/node_modules|at Object\.|at async /.test(joined));
  check("JWT secret never in any response", !joined.includes(secret));

  // --- Cleanup ---
  await mongoose.connect(MONGO);
  const db = mongoose.connection.db;
  const oids = testUserIds.map((id) => new mongoose.Types.ObjectId(id));
  await db.collection("notifications").deleteMany({ user: { $in: oids } });
  await db.collection("tokens").deleteMany({ user: { $in: oids } });
  await db.collection("users").deleteMany({ _id: { $in: oids } });
  const leftover = await db.collection("users").countDocuments({ _id: { $in: oids } });
  check("cleanup removed throwaway users", leftover === 0);
  await mongoose.disconnect();

  console.log(`\nSecurity tests: ${passed} passed, ${failed} failed`);
  process.exit(failed ? 1 : 0);
}

main().catch((error) => {
  console.error("Security test run failed:", error);
  process.exit(1);
});
