/**
 * Phase 7 UI E2E via Chrome-for-Testing CDP.
 * Admin creates service/counter/staff through the UI, assigns staff,
 * views analytics, toggles queue joining off/on in settings (user
 * sees the banner + disabled join), new staff serves real tokens
 * with Call Next / Complete / Skip confirmation modals, and role
 * redirects are verified. Test entities are cleaned up afterwards.
 */
import { spawn } from "node:child_process";
import { writeFileSync, mkdirSync } from "node:fs";
import mongoose from "mongoose";

const BASE = "http://localhost:5000/api";
const WEB = "http://localhost:5173";
const CHROME = `${process.env.HOME}/.cache/chrome-for-testing/chrome-linux64/chrome`;
const SHOTS = `${process.env.HOME}/workspace/queueless/screenshots`;
mkdirSync(SHOTS, { recursive: true });

let passed = 0;
let failed = 0;
function check(name, condition, detail = "") {
  if (condition) { passed += 1; console.log(`  PASS  ${name}`); }
  else { failed += 1; console.log(`  FAIL  ${name} ${detail}`); }
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function makeClient() {
  let cookie = "";
  return {
    async request(method, path, body) {
      const response = await fetch(`${BASE}${path}`, {
        method,
        headers: { "Content-Type": "application/json", ...(cookie ? { Cookie: cookie } : {}) },
        body: body === undefined ? undefined : JSON.stringify(body),
      });
      const match = /queueless_token=([^;]*)/.exec(response.headers.get("set-cookie") || "");
      if (match) cookie = match[1] ? `queueless_token=${match[1]}` : "";
      let data = null;
      try { data = await response.json(); } catch { /* noop */ }
      return { status: response.status, data };
    },
  };
}

async function launchChrome(port, profile) {
  const proc = spawn(CHROME, [
    "--headless=new", "--no-sandbox", "--disable-gpu", "--hide-scrollbars",
    `--remote-debugging-port=${port}`, `--user-data-dir=/tmp/${profile}`,
    "--window-size=1440,1100", "about:blank",
  ], { stdio: "ignore" });
  for (let i = 0; i < 40; i += 1) {
    try {
      const res = await fetch(`http://127.0.0.1:${port}/json/list`);
      const targets = await res.json();
      const page = targets.find((t) => t.type === "page");
      if (page) {
        const ws = new WebSocket(page.webSocketDebuggerUrl);
        await new Promise((resolve, reject) => { ws.onopen = resolve; ws.onerror = reject; });
        let nextId = 1;
        const pending = new Map();
        ws.onmessage = (event) => {
          const msg = JSON.parse(event.data);
          if (msg.id && pending.has(msg.id)) { pending.get(msg.id)(msg); pending.delete(msg.id); }
        };
        const send = (method, params = {}) =>
          new Promise((resolve) => {
            const id = nextId++;
            pending.set(id, resolve);
            ws.send(JSON.stringify({ id, method, params }));
          });
        await send("Page.enable");
        await send("Runtime.enable");
        return { proc, ws, send };
      }
    } catch { /* retry */ }
    await sleep(250);
  }
  proc.kill();
  throw new Error("Chrome CDP did not start");
}

async function evaluate(cdp, expression) {
  const msg = await cdp.send("Runtime.evaluate", {
    expression, awaitPromise: true, returnByValue: true,
  });
  if (msg.result?.exceptionDetails) {
    throw new Error(JSON.stringify(msg.result.exceptionDetails).slice(0, 500));
  }
  return msg.result?.result?.value;
}
async function navigate(cdp, url) {
  await cdp.send("Page.navigate", { url });
  await sleep(1300);
}
async function bodyText(cdp) {
  return (await evaluate(cdp, "document.body ? document.body.innerText : ''")) || "";
}
async function waitForText(cdp, text, timeoutMs = 12000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    const body = await bodyText(cdp);
    if (body.includes(text)) return body;
    await sleep(300);
  }
  return bodyText(cdp);
}
async function screenshot(cdp, filename) {
  await sleep(500);
  const msg = await cdp.send("Page.captureScreenshot", { format: "png" });
  writeFileSync(`${SHOTS}/${filename}`, Buffer.from(msg.result.data, "base64"));
  console.log(`  screenshot ${filename}`);
}

// --- DOM helpers injected into the page ---
const HELPERS = `
  window.__ql = {
    setValue(el, value) {
      const proto = el.tagName === 'TEXTAREA' ? window.HTMLTextAreaElement.prototype
        : el.tagName === 'SELECT' ? window.HTMLSelectElement.prototype
        : window.HTMLInputElement.prototype;
      const setter = Object.getOwnPropertyDescriptor(proto, 'value').set;
      setter.call(el, value);
      el.dispatchEvent(new Event('input', { bubbles: true }));
      el.dispatchEvent(new Event('change', { bubbles: true }));
    },
    byLabel(label) {
      const labels = [...document.querySelectorAll('label')];
      const found = labels.find(l => l.textContent.trim().startsWith(label));
      if (!found) return null;
      return document.getElementById(found.htmlFor) || found.parentElement.querySelector('input,textarea,select');
    },
    fill(label, value) {
      const el = this.byLabel(label);
      if (!el) return false;
      this.setValue(el, value);
      return true;
    },
    clickButton(text) {
      const buttons = [...document.querySelectorAll('button')].filter(b => !b.disabled);
      const found = buttons.find(b => b.textContent.trim() === text)
        || buttons.find(b => b.textContent.trim().startsWith(text));
      if (!found) return false;
      found.click();
      return true;
    },
    clickLastButton(text) {
      const buttons = [...document.querySelectorAll('button')].filter(
        b => !b.disabled && b.textContent.trim() === text
      );
      if (!buttons.length) return false;
      buttons[buttons.length - 1].click();
      return true;
    },
    selectByLabel(label, optionTextIncludes) {
      const el = this.byLabel(label);
      if (!el) return false;
      const option = [...el.options].find(o => o.textContent.includes(optionTextIncludes));
      if (!option) return false;
      this.setValue(el, option.value);
      return true;
    },
    selectByAria(ariaLabel, optionTextIncludes) {
      const el = document.querySelector('select[aria-label="' + ariaLabel + '"]');
      if (!el) return false;
      const option = [...el.options].find(o => o.textContent.includes(optionTextIncludes));
      if (!option) return false;
      this.setValue(el, option.value);
      return true;
    },
  };
  true;
`;

async function loginUi(cdp, email, password) {
  await navigate(cdp, `${WEB}/login`);
  await waitForText(cdp, "Welcome back");
  await evaluate(cdp, HELPERS);
  await evaluate(cdp, `(() => {
    const email = document.querySelector('input[type="email"]');
    const pass = document.querySelector('input[type="password"]');
    window.__ql.setValue(email, ${JSON.stringify(email)});
    window.__ql.setValue(pass, ${JSON.stringify(password)});
    return window.__ql.clickButton('Login');
  })()`);
  await sleep(2000);
  await evaluate(cdp, HELPERS);
}

const stamp = Date.now();
const suffix = stamp.toString(36).toUpperCase().slice(-4);
const serviceName = `Phase Seven UI Service ${suffix}`;
const serviceCode = `U${suffix}`;
const counterName = `Phase Seven UI Counter ${suffix}`;
const counterCode = `W${suffix}`;
const staffName = "Phase Seven UI Staff";
const staffEmail = `p7-ui-staff-${stamp}@queueless.local`;
const createdEmails = [staffEmail];

async function main() {
  console.log("QueueLess Phase 7 UI E2E\n");
  await mongoose.connect("mongodb://127.0.0.1:27017/queueless");
  const db = mongoose.connection.db;
  const adminApi = makeClient();
  await adminApi.request("POST", "/auth/login", {
    email: "admin@queueless.local", password: "Admin@12345",
  });

  const adminCdp = await launchChrome(9231, `ql-p7-admin-${stamp}`);
  try {
    await loginUi(adminCdp, "admin@queueless.local", "Admin@12345");
    await navigate(adminCdp, `${WEB}/admin`);
    await evaluate(adminCdp, HELPERS);
    let body = await waitForText(adminCdp, "Total Registered Users");
    for (const label of [
      "Total Registered Users", "Total Staff Members", "Active Services",
      "Active Counters", "Waiting Tokens", "Currently Serving",
      "Completed Today", "Cancelled Today", "Live Queue Overview",
    ]) {
      check(`admin overview shows ${label}`, body.includes(label));
    }
    check("admin sidebar has all sections",
      ["Services", "Counters", "Staff", "Analytics", "Settings"].every((s) => body.includes(s)));
    await screenshot(adminCdp, "phase7-admin-overview.png");

    // --- Create service via UI ---
    await navigate(adminCdp, `${WEB}/admin/services`);
    await evaluate(adminCdp, HELPERS);
    await waitForText(adminCdp, "Service Management");
    check("open New Service modal", await evaluate(adminCdp, `window.__ql.clickButton('New Service')`));
    await sleep(500);
    await evaluate(adminCdp, `(() => {
      window.__ql.fill('Service Name', ${JSON.stringify(serviceName)});
      window.__ql.fill('Description', 'Created through the admin UI in Phase 7 E2E');
      window.__ql.fill('Service Code', ${JSON.stringify(serviceCode)});
      window.__ql.fill('Token Prefix', 'U');
      window.__ql.fill('Average Service Time', '6');
      return true;
    })()`);
    check("submit Create Service", await evaluate(adminCdp, `window.__ql.clickButton('Create Service')`));
    body = await waitForText(adminCdp, serviceName);
    check("new service appears in list", body.includes(serviceName) && body.includes(serviceCode));
    await screenshot(adminCdp, "phase7-admin-services.png");

    // --- Create counter via UI ---
    await navigate(adminCdp, `${WEB}/admin/counters`);
    await evaluate(adminCdp, HELPERS);
    await waitForText(adminCdp, "Counter Management");
    check("open New Counter modal", await evaluate(adminCdp, `window.__ql.clickButton('New Counter')`));
    await sleep(500);
    await evaluate(adminCdp, `(() => {
      window.__ql.fill('Counter Name', ${JSON.stringify(counterName)});
      window.__ql.fill('Counter Code', ${JSON.stringify(counterCode)});
      window.__ql.selectByLabel('Associated Service', ${JSON.stringify(serviceName)});
      return true;
    })()`);
    check("submit Create Counter", await evaluate(adminCdp, `window.__ql.clickButton('Create Counter')`));
    body = await waitForText(adminCdp, counterName);
    check("new counter appears in list", body.includes(counterName) && body.includes(counterCode));

    // --- Create staff via UI + assign to counter ---
    await navigate(adminCdp, `${WEB}/admin/staff`);
    await evaluate(adminCdp, HELPERS);
    await waitForText(adminCdp, "Staff Management");
    check("open Add Staff modal", await evaluate(adminCdp, `window.__ql.clickButton('Add Staff')`));
    await sleep(500);
    await evaluate(adminCdp, `(() => {
      window.__ql.fill('Full Name', ${JSON.stringify(staffName)});
      window.__ql.fill('Email', ${JSON.stringify(staffEmail)});
      window.__ql.fill('Temporary Password', 'Staff@12345');
      return true;
    })()`);
    check("submit Create Staff Account", await evaluate(adminCdp, `window.__ql.clickButton('Create Staff Account')`));
    body = await waitForText(adminCdp, staffEmail);
    check("new staff appears in list", body.includes(staffEmail));
    check("assign staff to counter via row select",
      await evaluate(adminCdp, `window.__ql.selectByAria(${JSON.stringify(`Assign counter to ${staffName}`)}, ${JSON.stringify(counterCode)})`));
    body = await waitForText(adminCdp, "notified live");
    check("assignment success toast", body.includes("notified live"));
    await sleep(800);
    await screenshot(adminCdp, "phase7-admin-staff.png");

    // Counters page now shows assigned staff.
    await navigate(adminCdp, `${WEB}/admin/counters`);
    await evaluate(adminCdp, HELPERS);
    body = await waitForText(adminCdp, staffName);
    check("counters page shows assigned staff", body.includes(staffName));
    await screenshot(adminCdp, "phase7-admin-counters.png");

    // --- Analytics charts ---
    await navigate(adminCdp, `${WEB}/admin/analytics`);
    await evaluate(adminCdp, HELPERS);
    body = await waitForText(adminCdp, "Daily Tokens");
    check("analytics page sections", ["Daily Tokens", "Service Distribution", "Token Status Breakdown", "Peak Queue Hours"].every((s) => body.includes(s)));
    const svgCount = await evaluate(adminCdp, `document.querySelectorAll('svg.recharts-surface').length`);
    check("analytics charts rendered (svg)", svgCount >= 3, `svg=${svgCount}`);
    await screenshot(adminCdp, "phase7-admin-analytics.png");

    // --- Settings: screenshot defaults, then pause joining ---
    await navigate(adminCdp, `${WEB}/admin/settings`);
    await evaluate(adminCdp, HELPERS);
    body = await waitForText(adminCdp, "System Settings");
    check("settings page fields", ["Application Name", "Queue joining enabled", "Maintenance mode", "Notification Preferences"].every((s) => body.includes(s)));
    await screenshot(adminCdp, "phase7-admin-settings.png");
    check("toggle queue joining off", await evaluate(adminCdp,
      `(() => { const sw = document.querySelector('button[role="switch"][aria-label="Queue joining enabled"]'); if (!sw) return false; sw.click(); return true; })()`));
    await sleep(300);
    check("save settings", await evaluate(adminCdp, `window.__ql.clickButton('Save Settings')`));
    body = await waitForText(adminCdp, "Queue joining is paused");
    check("settings saved toast/banner", body.includes("Queue joining is paused"));
  } finally {
    // keep admin browser open for restore step below via API instead
    adminCdp.ws.close();
    adminCdp.proc.kill();
  }

  // --- User sees banner + disabled join; cannot open /admin ---
  const userCdp = await launchChrome(9232, `ql-p7-user-${stamp}`);
  try {
    await loginUi(userCdp, "user@queueless.local", "User@12345");
    await navigate(userCdp, `${WEB}/dashboard/services`);
    await evaluate(userCdp, HELPERS);
    const body = await waitForText(userCdp, "Queue joining paused");
    check("user services page shows joining-paused banner", body.includes("Queue joining paused"));
    check("join buttons disabled with reason", body.includes("Joining Paused"));
    await navigate(userCdp, `${WEB}/admin`);
    await sleep(800);
    const path = await evaluate(userCdp, "window.location.pathname");
    const adminBody = await bodyText(userCdp);
    check("user redirected away from /admin", path !== "/admin" && !adminBody.includes("Live Queue Overview"), `path=${path}`);
  } finally {
    userCdp.ws.close();
    userCdp.proc.kill();
  }

  // Restore joining via API (admin UI toggle already verified).
  const restore = await adminApi.request("PATCH", "/admin/settings", {
    queueJoiningEnabled: true, maintenanceMode: false,
  });
  check("joining restored via API", restore.status === 200);

  // --- New staff serves real tokens ---
  const services = await adminApi.request("GET", "/services?includeInactive=true");
  const service = services.data.data.services.find((s) => s.serviceCode === serviceCode);
  check("UI-created service in DB/API", Boolean(service));
  const customers = [];
  for (const tag of ["one", "two"]) {
    const email = `p7-ui-cust-${tag}-${stamp}@queueless.local`;
    createdEmails.push(email);
    const client = makeClient();
    await client.request("POST", "/auth/register", {
      fullName: `Phase Seven UI Customer ${tag}`, email, password: "User@12345",
    });
    const join = await client.request("POST", "/queue/join", { serviceId: service.id });
    customers.push({ client, token: join.data.data.token });
  }
  check("two customers joined UI service", customers.every((c) => c.token));

  const staffCdp = await launchChrome(9233, `ql-p7-staff-${stamp}`);
  try {
    await loginUi(staffCdp, staffEmail, "Staff@12345");
    await navigate(staffCdp, `${WEB}/staff`);
    await evaluate(staffCdp, HELPERS);
    let body = await waitForText(staffCdp, counterName);
    check("staff sees only assigned counter", body.includes(counterName) && body.includes(serviceName));
    check("staff waiting list shows both tokens",
      body.includes(customers[0].token.tokenNumber) && body.includes(customers[1].token.tokenNumber));
    check("staff stat cards", ["Assigned Counter", "Waiting Queue", "Completed Today", "Skipped Today"].every((s) => body.includes(s)));

    check("click Call Next", await evaluate(staffCdp, `window.__ql.clickButton('Call Next')`));
    body = await waitForText(staffCdp, "Now Serving");
    check("first token now serving", body.includes(customers[0].token.tokenNumber) && body.includes("Now Serving"));
    await screenshot(staffCdp, "phase7-staff-dashboard.png");

    check("click Complete", await evaluate(staffCdp, `window.__ql.clickButton('Complete')`));
    await sleep(600);
    body = await bodyText(staffCdp);
    check("complete confirmation modal", body.includes(`Complete token ${customers[0].token.tokenNumber}?`));
    check("confirm Complete Token", await evaluate(staffCdp, `window.__ql.clickButton('Complete Token')`));
    body = await waitForText(staffCdp, "completed.");
    check("complete success toast", body.includes(`${customers[0].token.tokenNumber} completed.`));

    check("click Call Next again", await evaluate(staffCdp, `window.__ql.clickButton('Call Next')`));
    body = await waitForText(staffCdp, "Now Serving");
    check("second token now serving", body.includes(customers[1].token.tokenNumber));
    check("click Skip Token", await evaluate(staffCdp, `window.__ql.clickButton('Skip Token')`));
    await sleep(600);
    body = await bodyText(staffCdp);
    check("skip confirmation modal", body.includes(`Skip token ${customers[1].token.tokenNumber}?`));
    check("confirm Skip Token", await evaluate(staffCdp, `window.__ql.clickLastButton('Skip Token')`));
    body = await waitForText(staffCdp, "skipped.");
    check("skip success toast", body.includes(`${customers[1].token.tokenNumber} skipped.`));

    await navigate(staffCdp, `${WEB}/admin/services`);
    await sleep(800);
    const path = await evaluate(staffCdp, "window.location.pathname");
    check("staff redirected away from /admin/services", path !== "/admin/services", `path=${path}`);
  } finally {
    staffCdp.ws.close();
    staffCdp.proc.kill();
  }

  // --- Cleanup test entities + settings defaults ---
  await adminApi.request("PATCH", "/admin/settings", {
    appName: "QueueLess",
    defaultAverageServiceTime: 10,
    queueJoiningEnabled: true,
    maintenanceMode: false,
    notificationPreferences: { adminToasts: true, staffToasts: true },
  });
  if (service) {
    const serviceId = new mongoose.Types.ObjectId(service.id);
    await db.collection("tokens").deleteMany({ service: serviceId });
    await db.collection("queuesequences").deleteMany({ service: serviceId });
    await db.collection("counters").deleteMany({ service: serviceId });
    await db.collection("services").deleteOne({ _id: serviceId });
  }
  const users = await db.collection("users")
    .find({ email: { $in: createdEmails } }).project({ _id: 1 }).toArray();
  const ids = users.map((u) => u._id);
  await db.collection("tokens").deleteMany({ user: { $in: ids } });
  await db.collection("users").deleteMany({ _id: { $in: ids } });
  const remainingUsers = await db.collection("users").countDocuments({});
  const remainingServices = await db.collection("services").countDocuments({});
  check("cleanup: demo data preserved", remainingUsers === 3 && remainingServices === 4,
    `users=${remainingUsers} services=${remainingServices}`);

  await mongoose.disconnect();
  console.log(`\nUI E2E: ${passed} passed, ${failed} failed`);
  process.exit(failed ? 1 : 0);
}

main().catch(async (error) => {
  console.error("E2E failed:", error);
  try { await mongoose.disconnect(); } catch { /* noop */ }
  process.exit(1);
});
