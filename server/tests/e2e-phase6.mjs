/** Phase 6 UI E2E via Chrome-for-Testing CDP (temporary verification). */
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
        await new Promise((resolve, reject) => {
          ws.onopen = resolve;
          ws.onerror = reject;
        });
        let nextId = 1;
        const pending = new Map();
        ws.onmessage = (event) => {
          const msg = JSON.parse(event.data);
          if (msg.id && pending.has(msg.id)) {
            pending.get(msg.id)(msg);
            pending.delete(msg.id);
          }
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
    expression,
    awaitPromise: true,
    returnByValue: true,
  });
  if (msg.result?.exceptionDetails) {
    throw new Error(JSON.stringify(msg.result.exceptionDetails).slice(0, 400));
  }
  return msg.result?.result?.value;
}

async function navigate(cdp, url) {
  await cdp.send("Page.navigate", { url });
  await sleep(1200);
}

async function bodyText(cdp) {
  return (await evaluate(cdp, "document.body ? document.body.innerText : ''")) || "";
}

async function waitForText(cdp, text, timeoutMs = 10000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    const body = await bodyText(cdp);
    if (body.includes(text)) return body;
    await sleep(300);
  }
  return bodyText(cdp);
}

async function loginUi(cdp, email, password) {
  await navigate(cdp, `${WEB}/login`);
  await waitForText(cdp, "Welcome back");
  await evaluate(cdp, `(() => {
    const setValue = (el, value) => {
      const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set;
      setter.call(el, value);
      el.dispatchEvent(new Event('input', { bubbles: true }));
      el.dispatchEvent(new Event('change', { bubbles: true }));
    };
    const email = document.querySelector('input[type="email"]');
    const pass = document.querySelector('input[type="password"]');
    setValue(email, ${JSON.stringify(email)});
    setValue(pass, ${JSON.stringify(password)});
    const button = [...document.querySelectorAll('button')].find(b => b.textContent.trim().startsWith('Login'));
    button.click();
    return true;
  })()`);
  await sleep(1800);
}

async function screenshot(cdp, filename) {
  const msg = await cdp.send("Page.captureScreenshot", { format: "png" });
  writeFileSync(`${SHOTS}/${filename}`, Buffer.from(msg.result.data, "base64"));
  console.log(`  screenshot ${filename}`);
}

const stamp = Date.now();
const throwawayIds = [];
let demoTokenId = null;

async function main() {
  console.log("QueueLess Phase 6 UI E2E\n");
  await mongoose.connect("mongodb://127.0.0.1:27017/queueless");
  const db = mongoose.connection.db;

  const staff = makeClient();
  let r = await staff.request("POST", "/auth/login", {
    email: "staff@queueless.local", password: "Staff@12345",
  });
  check("staff API login", r.status === 200);
  const demo = makeClient();
  r = await demo.request("POST", "/auth/login", {
    email: "user@queueless.local", password: "User@12345",
  });
  check("demo user API login", r.status === 200);

  r = await demo.request("GET", "/services");
  const admission = r.data.data.services.find((s) => s.serviceCode === "ADM");
  check("Admission service found", Boolean(admission));

  // Throwaway ahead of demo, another behind (for staff waiting list).
  const ahead = makeClient();
  r = await ahead.request("POST", "/auth/register", {
    fullName: "Phase Six Ahead",
    email: `p6-ahead-${stamp}@queueless.local`,
    password: "User@12345",
  });
  throwawayIds.push(r.data.user.id);
  r = await ahead.request("POST", "/queue/join", { serviceId: admission.id });
  const aheadToken = r.data.data.token;
  check("throwaway joins ahead", r.status === 201, aheadToken?.tokenNumber);

  r = await demo.request("POST", "/queue/join", { serviceId: admission.id });
  const demoToken = r.data?.data?.token;
  demoTokenId = demoToken?.id;
  check("demo joins queue", r.status === 201, demoToken?.tokenNumber);
  console.log(`  demo token ${demoToken?.tokenNumber}, ahead ${aheadToken?.tokenNumber}`);

  const behind = makeClient();
  r = await behind.request("POST", "/auth/register", {
    fullName: "Phase Six Behind",
    email: `p6-behind-${stamp}@queueless.local`,
    password: "User@12345",
  });
  throwawayIds.push(r.data.user.id);
  r = await behind.request("POST", "/queue/join", { serviceId: admission.id });
  const behindToken = r.data.data.token;
  check("throwaway joins behind", r.status === 201, behindToken?.tokenNumber);

  // --- Demo user browser: my-token live update without reload ---
  const userCdp = await launchChrome(9223, `ql-p6-user-${stamp}`);
  try {
    await loginUi(userCdp, "user@queueless.local", "User@12345");
    await navigate(userCdp, `${WEB}/dashboard/my-token`);
    let body = await waitForText(userCdp, demoToken.tokenNumber);
    check("my-token shows demo token", body.includes(demoToken.tokenNumber));
    check("my-token shows Waiting + Live", body.includes("Waiting") && body.includes("Live"));
    check("position #2 before call", body.includes("#2"), body.slice(0, 300));

    // Staff advances queue via REST while page stays open.
    r = await staff.request("POST", `/queue/${aheadToken.id}/call`, {});
    check("staff calls ahead token", r.status === 200);
    body = await waitForText(userCdp, "1 person ahead of you", 8000);
    check(
      "page live-updates: position #1, 1 person ahead (serving)",
      body.includes("#1") && body.includes("1 person ahead of you")
    );
    r = await staff.request("POST", `/queue/${aheadToken.id}/complete`, {});
    check("staff completes ahead token", r.status === 200);
    r = await staff.request("POST", `/queue/${demoToken.id}/call`, {});
    check("staff calls demo token", r.status === 200);
    body = await waitForText(userCdp, "Now Serving", 8000);
    check("page live-updates to Now Serving without reload", body.includes("Now Serving"));
    check("counter shown on token card", body.includes("Counter 1"));
    check("token-called toast shown", body.includes("has been called"));
    await sleep(600);
    await screenshot(userCdp, "phase6-my-token-serving-desktop.png");
  } finally {
    userCdp.ws.close();
    userCdp.proc.kill();
  }

  // --- Staff browser: real waiting list ---
  const staffCdp = await launchChrome(9224, `ql-p6-staff-${stamp}`);
  try {
    await loginUi(staffCdp, "staff@queueless.local", "Staff@12345");
    await navigate(staffCdp, `${WEB}/staff`);
    const body = await waitForText(staffCdp, "Staff Console");
    check("staff console shows serving demo token", body.includes(demoToken.tokenNumber));
    check("staff waiting list shows behind token", body.includes(behindToken.tokenNumber));
    check("staff page has no Preview data label", !body.includes("Preview data"));
    check("staff page shows Live", body.includes("Live"));
    await sleep(600);
    await screenshot(staffCdp, "phase6-staff-live-desktop.png");
  } finally {
    staffCdp.ws.close();
    staffCdp.proc.kill();
  }

  // --- Admin browser: real stats ---
  const adminCdp = await launchChrome(9225, `ql-p6-admin-${stamp}`);
  try {
    await loginUi(adminCdp, "admin@queueless.local", "Admin@12345");
    await navigate(adminCdp, `${WEB}/admin`);
    const body = await waitForText(adminCdp, "Admin Overview");
    check("admin shows Total Waiting", body.includes("Total Waiting"));
    check("admin shows Currently Serving", body.includes("Currently Serving"));
    check("admin recent activity shows demo token", body.includes(demoToken.tokenNumber));
    check("admin page has no Preview data label", !body.includes("Preview data"));
    await sleep(800);
    await screenshot(adminCdp, "phase6-admin-live-desktop.png");
  } finally {
    adminCdp.ws.close();
    adminCdp.proc.kill();
  }

  // --- Cleanup: complete demo, cancel behind, delete throwaways ---
  r = await staff.request("POST", `/queue/${demoTokenId}/complete`, {});
  check("cleanup: demo token completed", r.status === 200);
  r = await behind.request("PATCH", `/queue/${behindToken.id}/cancel`, {});
  check("cleanup: behind token cancelled", r.status === 200);
  const throwawayObjectIds = throwawayIds.map((id) => new mongoose.Types.ObjectId(id));
  await db.collection("tokens").deleteMany({ user: { $in: throwawayObjectIds } });
  await db.collection("users").deleteMany({ _id: { $in: throwawayObjectIds } });
  const demoDoc = await db.collection("tokens").findOne({
    _id: new mongoose.Types.ObjectId(demoTokenId),
  });
  check("DB: demo token completed", demoDoc?.status === "completed");

  await mongoose.disconnect();
  console.log(`\nUI E2E: ${passed} passed, ${failed} failed`);
  process.exit(failed ? 1 : 0);
}

main().catch(async (error) => {
  console.error("E2E failed:", error);
  try { await mongoose.disconnect(); } catch { /* noop */ }
  process.exit(1);
});
