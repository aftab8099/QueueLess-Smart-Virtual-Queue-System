/**
 * QueueLess Phase 3 authentication API tests.
 * Run with backend + MongoDB up:  node tests/auth.test.mjs
 * Uses real HTTP requests with cookie handling against the real API
 * and real MongoDB. Demo accounts (admin/staff/user) are kept;
 * throwaway accounts created here are deleted at the end.
 */
import mongoose from "mongoose";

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

/** Minimal cookie jar per "browser". */
function makeClient() {
  let cookie = "";
  return {
    get cookie() {
      return cookie;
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
      let data = null;
      try {
        data = await response.json();
      } catch {
        /* non-JSON */
      }
      return { status: response.status, data, setCookie };
    },
  };
}

const stamp = Date.now();
const throwawayEmail = `throwaway-${stamp}@queueless.local`;
const escalationEmail = `escalation-${stamp}@queueless.local`;

async function main() {
  console.log("QueueLess Phase 3 auth tests\n");

  // Health + database
  const anon = makeClient();
  let r = await anon.request("GET", "/health");
  check("health reports database connected", r.status === 200 && r.data.database === "connected", JSON.stringify(r.data));

  // Validation
  r = await anon.request("POST", "/auth/register", { fullName: "Bad Email", email: "not-an-email", password: "Strong123" });
  check("invalid email registration rejected (400)", r.status === 400, `got ${r.status}`);
  r = await anon.request("POST", "/auth/register", { fullName: "Weak Pass", email: `weak-${stamp}@queueless.local`, password: "weak" });
  check("weak password registration rejected (400)", r.status === 400, `got ${r.status}`);

  // Demo user via public registration (kept for the user to log in)
  const userClient = makeClient();
  r = await userClient.request("POST", "/auth/register", {
    fullName: "Aftab Alam",
    email: "user@queueless.local",
    password: "User@12345",
  });
  if (r.status === 409) {
    r = await userClient.request("POST", "/auth/login", { email: "user@queueless.local", password: "User@12345" });
    check("demo user already existed, login works", r.status === 200, `got ${r.status}`);
  } else {
    check("new user registration (201)", r.status === 201, `got ${r.status} ${JSON.stringify(r.data)}`);
    check("registration sets HttpOnly cookie", /HttpOnly/i.test(r.setCookie) && /SameSite=Lax/i.test(r.setCookie), r.setCookie);
    check("registered role is user", r.data.user.role === "user");
    check("password hash not in response", !JSON.stringify(r.data).includes("password"));
  }

  // Duplicate email
  r = await makeClient().request("POST", "/auth/register", {
    fullName: "Aftab Alam",
    email: "user@queueless.local",
    password: "User@12345",
  });
  check("duplicate email registration rejected (409)", r.status === 409, `got ${r.status}`);

  // Role escalation via register body must be ignored
  const escClient = makeClient();
  r = await escClient.request("POST", "/auth/register", {
    fullName: "Escalation Test",
    email: escalationEmail,
    password: "Strong123",
    role: "admin",
  });
  check("register with role:admin still creates user role", r.status === 201 && r.data.user.role === "user", JSON.stringify(r.data));
  r = await escClient.request("GET", "/users/admin-test");
  check("escalation account cannot access admin-test (403)", r.status === 403, `got ${r.status}`);

  // Login correct / incorrect
  const loginClient = makeClient();
  r = await loginClient.request("POST", "/auth/login", { email: "user@queueless.local", password: "WrongPass123" });
  check("login with incorrect password rejected (401 generic)", r.status === 401 && r.data.message === "Invalid email or password.", `got ${r.status}`);
  r = await loginClient.request("POST", "/auth/login", { email: "nobody@queueless.local", password: "Whatever123" });
  check("login with unknown email same generic 401", r.status === 401 && r.data.message === "Invalid email or password.", `got ${r.status}`);
  r = await loginClient.request("POST", "/auth/login", { email: "user@queueless.local", password: "User@12345", rememberMe: true });
  check("login with correct credentials (200 + cookie)", r.status === 200 && Boolean(loginClient.cookie), `got ${r.status}`);

  // Session / me
  r = await loginClient.request("GET", "/auth/me");
  check("GET /auth/me with cookie (200, real user)", r.status === 200 && r.data.user.email === "user@queueless.local", `got ${r.status}`);
  r = await loginClient.request("GET", "/auth/me");
  check("session persists on repeat request (refresh)", r.status === 200, `got ${r.status}`);
  r = await makeClient().request("GET", "/auth/me");
  check("GET /auth/me without cookie (401)", r.status === 401, `got ${r.status}`);

  // RBAC as normal user
  r = await loginClient.request("GET", "/users/admin-test");
  check("normal user blocked from admin-test (403)", r.status === 403, `got ${r.status}`);
  r = await loginClient.request("GET", "/users/staff-test");
  check("normal user blocked from staff-test (403)", r.status === 403, `got ${r.status}`);

  // Profile
  r = await loginClient.request("GET", "/users/profile");
  check("GET profile (200)", r.status === 200 && r.data.user.email === "user@queueless.local", `got ${r.status}`);
  r = await loginClient.request("PATCH", "/users/profile", { fullName: "Aftab A." });
  check("PATCH profile fullName (200)", r.status === 200 && r.data.user.fullName === "Aftab A.", `got ${r.status}`);
  r = await loginClient.request("PATCH", "/users/profile", { role: "admin" });
  check("PATCH profile role escalation rejected (400)", r.status === 400, `got ${r.status}`);
  r = await loginClient.request("GET", "/users/profile");
  check("role unchanged after escalation attempt", r.data.user.role === "user");
  await loginClient.request("PATCH", "/users/profile", { fullName: "Aftab Alam" });

  // Admin + staff seeded accounts
  const adminClient = makeClient();
  r = await adminClient.request("POST", "/auth/login", { email: "admin@queueless.local", password: "Admin@12345" });
  check("admin login (200, role admin)", r.status === 200 && r.data.user.role === "admin", `got ${r.status}`);
  r = await adminClient.request("GET", "/users/admin-test");
  check("admin can access admin-test (200)", r.status === 200, `got ${r.status}`);
  r = await adminClient.request("GET", "/users/staff-test");
  check("admin blocked from staff-only test (403)", r.status === 403, `got ${r.status}`);

  const staffClient = makeClient();
  r = await staffClient.request("POST", "/auth/login", { email: "staff@queueless.local", password: "Staff@12345" });
  check("staff login (200, role staff)", r.status === 200 && r.data.user.role === "staff", `got ${r.status}`);
  r = await staffClient.request("GET", "/users/staff-test");
  check("staff can access staff-test (200)", r.status === 200, `got ${r.status}`);
  r = await staffClient.request("GET", "/users/admin-test");
  check("staff blocked from admin-test (403)", r.status === 403, `got ${r.status}`);

  // CSRF origin check
  r = await makeClient().request(
    "POST",
    "/auth/login",
    { email: "user@queueless.local", password: "User@12345" },
    { Origin: "https://evil.example.com" }
  );
  check("cross-site Origin POST blocked (403)", r.status === 403, `got ${r.status}`);

  // Logout
  r = await loginClient.request("POST", "/auth/logout");
  check("logout (200, cookie cleared)", r.status === 200 && !loginClient.cookie, `got ${r.status}`);
  r = await loginClient.request("GET", "/auth/me");
  check("protected route after logout (401)", r.status === 401, `got ${r.status}`);

  // Inactive account + bcrypt hash in DB + rate limiting (throwaway)
  await mongoose.connect(MONGO);
  const users = mongoose.connection.collection("users");
  const demo = await users.findOne({ email: "user@queueless.local" });
  check("password stored as bcrypt hash in MongoDB", Boolean(demo) && /^\$2[aby]\$/.test(demo.password));

  const throwClient = makeClient();
  r = await throwClient.request("POST", "/auth/register", {
    fullName: "Throwaway User",
    email: throwawayEmail,
    password: "Strong123",
  });
  check("throwaway registration for inactive test (201)", r.status === 201, `got ${r.status}`);
  await users.updateOne({ email: throwawayEmail }, { $set: { isActive: false } });
  r = await makeClient().request("POST", "/auth/login", { email: throwawayEmail, password: "Strong123" });
  check("inactive account login rejected (403)", r.status === 403, `got ${r.status} ${JSON.stringify(r.data)}`);
  r = await throwClient.request("GET", "/auth/me");
  check("inactive account existing session rejected (403)", r.status === 403, `got ${r.status}`);

  // Rate limiting: 10 attempts allowed, 11th blocked
  let lastStatus = 0;
  for (let i = 0; i < 11; i += 1) {
    // eslint-disable-next-line no-await-in-loop
    const attempt = await makeClient().request("POST", "/auth/login", {
      email: `ratelimit-${stamp}@queueless.local`,
      password: "Wrong123",
    });
    lastStatus = attempt.status;
  }
  check("login rate limit blocks after 10 attempts (429)", lastStatus === 429, `got ${lastStatus}`);

  // Cleanup throwaways only; demo accounts stay.
  await users.deleteMany({ email: { $in: [throwawayEmail, escalationEmail] } });
  await mongoose.disconnect();

  console.log(`\n${passed} passed, ${failed} failed`);
  process.exit(failed ? 1 : 0);
}

main().catch((error) => {
  console.error("Test run crashed:", error);
  process.exit(1);
});
