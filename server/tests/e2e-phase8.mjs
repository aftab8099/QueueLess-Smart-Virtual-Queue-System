/**
 * QR card + download, bell badge, persistent notifications,
 * admin announcement live delivery, staff QR scan modal (manual
 * paste; camera cannot run headless), upgraded analytics.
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
const announcementTitle = `Phase Eight UI Announcement ${suffix}`;

async function main() {
  console.log("QueueLess Phase 8 UI E2E\n");
  await mongoose.connect("mongodb://127.0.0.1:27017/queueless");
  const db = mongoose.connection.db;

  const userApi = makeClient();
  await userApi.request("POST", "/auth/login", {
    email: "user@queueless.local", password: "User@12345",
  });
  const staffApi = makeClient();
  await staffApi.request("POST", "/auth/login", {
    email: "staff@queueless.local", password: "Staff@12345",
  });

  let tokenId = null;
  let qrPayload = null;

  // --- Customer: join Admission, QR card, bell, notifications ---
  const userCdp = await launchChrome(9241, `ql-p8-user-${stamp}`);
  try {
    await loginUi(userCdp, "user@queueless.local", "User@12345");
    await navigate(userCdp, `${WEB}/dashboard/services`);
    await evaluate(userCdp, HELPERS);
    await waitForText(userCdp, "Admission Office");
    check("click Join Queue (Admission)", await evaluate(userCdp, `window.__ql.clickButton('Join Queue')`));
    let body = await waitForText(userCdp, "Show this QR at the counter");
    check("my-token QR section visible", body.includes("Show this QR at the counter"));
    check("download QR button visible", body.includes("Download QR (PNG)"));
    const qrImg = await evaluate(userCdp, `(() => {
      const img = document.querySelector('img[alt^="QR code for token"]');
      return img ? { alt: img.alt, srcPrefix: img.src.slice(0, 22) } : null;
    })()`);
    check("QR image rendered as PNG data URL", Boolean(qrImg && qrImg.srcPrefix.startsWith("data:image/png")));
    const tokenNumber = qrImg ? qrImg.alt.replace("QR code for token ", "") : "";
    check("token number on QR card", /^A-\d+$/.test(tokenNumber), tokenNumber);
    await screenshot(userCdp, "phase8-my-token-qr.png");

    const myToken = await userApi.request("GET", "/queue/my-token");
    tokenId = myToken.data.data.token.id;
    qrPayload = myToken.data.data.token.qr.payload;
    check("API QR payload captured for staff scan", Boolean(qrPayload));

    const bellLabel = await evaluate(userCdp, `(() => {
      const btn = document.querySelector('button[aria-label^="Notifications"]');
      return btn ? btn.getAttribute('aria-label') : '';
    })()`);
    check("bell shows unread count", /unread/.test(bellLabel), bellLabel);

    await navigate(userCdp, `${WEB}/dashboard/notifications`);
    await evaluate(userCdp, HELPERS);
    body = await waitForText(userCdp, `Token ${tokenNumber} confirmed`);
    check("join notification in history", body.includes(`Token ${tokenNumber} confirmed`));
    check("mark all as read button", body.includes("Mark all as read"));
    await screenshot(userCdp, "phase8-notifications.png");

    // --- Admin: announcement (user page stays open for live check) ---
    const adminCdp = await launchChrome(9242, `ql-p8-admin-${stamp}`);
    try {
      await loginUi(adminCdp, "admin@queueless.local", "Admin@12345");
      await navigate(adminCdp, `${WEB}/admin/announcements`);
      await evaluate(adminCdp, HELPERS);
      body = await waitForText(adminCdp, "New announcement");
      check("announcements page loads", body.includes("Announcement history"));
      check("sidebar has Announcements", body.includes("Announcements"));
      await evaluate(adminCdp, `(() => {
        window.__ql.fill('Title', ${JSON.stringify(announcementTitle)});
        window.__ql.fill('Message', 'Phase 8 UI test announcement for all customers.');
        return true;
      })()`);
      check("send announcement", await evaluate(adminCdp, `window.__ql.clickButton('Send announcement')`));
      body = await waitForText(adminCdp, announcementTitle);
      check("announcement in history with recipients", body.includes(announcementTitle) && body.includes("recipient"));
      await screenshot(adminCdp, "phase8-admin-announcements.png");

      // Live delivery to the already-open customer notifications page.
      body = await waitForText(userCdp, announcementTitle, 8000);
      check("announcement delivered live to customer", body.includes(announcementTitle));

      // --- Admin analytics upgrade ---
      await navigate(adminCdp, `${WEB}/admin/analytics`);
      await evaluate(adminCdp, HELPERS);
      body = await waitForText(adminCdp, "Service Utilization");
      for (const label of [
        "Average Waiting Time", "Average Service Duration", "Completion Rate",
        "Hourly Queue Distribution", "Average Waiting Time by Service",
        "Weekly Token Trend", "Service Utilization", "Today",
      ]) {
        check(`analytics shows ${label}`, body.includes(label));
      }
      const selected = await evaluate(adminCdp, `window.__ql.selectByLabel('Service', 'Admission Office')`);
      check("analytics service filter selectable", selected === true);
      await sleep(1500);
      body = await bodyText(adminCdp);
      check("analytics still renders after service filter", body.includes("Total Tokens"));
      await screenshot(adminCdp, "phase8-admin-analytics.png");
    } finally {
      adminCdp.ws.close();
      adminCdp.proc.kill();
    }

    // Mark all read from the customer page.
    await evaluate(userCdp, HELPERS);
    await evaluate(userCdp, `window.__ql.clickButton('Mark all as read')`);
    await sleep(1200);
    body = await bodyText(userCdp);
    check("mark all read clears unread label", !body.includes("unread notification"));
  } finally {
    userCdp.ws.close();
    userCdp.proc.kill();
  }

  // --- Staff: Scan QR modal, valid + invalid payload ---
  const staffCdp = await launchChrome(9243, `ql-p8-staff-${stamp}`);
  try {
    await loginUi(staffCdp, "staff@queueless.local", "Staff@12345");
    let body = await waitForText(staffCdp, "Staff Console", 8000);
    if (!body.includes("Staff Console")) {
      await navigate(staffCdp, `${WEB}/staff`);
      body = await waitForText(staffCdp, "Staff Console", 8000);
    }
    await evaluate(staffCdp, HELPERS);
    check("Scan QR button on staff console", body.includes("Scan QR"));
    check("open scan modal", await evaluate(staffCdp, `window.__ql.clickButton('Scan QR')`));
    body = await waitForText(staffCdp, "Start camera");
    check("scanner modal with camera + paste fallback", body.includes("Start camera") && body.includes("Verify pasted QR"));
    await evaluate(staffCdp, `(() => {
      window.__ql.fill('QR payload', ${JSON.stringify(qrPayload)});
      return true;
    })()`);
    check("verify pasted QR", await evaluate(staffCdp, `window.__ql.clickButton('Verify pasted QR')`));
    body = await waitForText(staffCdp, "verified");
    check("valid QR success panel", /Token A-\d+ verified/.test(body));
    check("success panel shows customer", body.includes("Aftab Alam"));
    await screenshot(staffCdp, "phase8-staff-scan-qr.png");

    await evaluate(staffCdp, `(() => {
      window.__ql.fill('QR payload', '{"app":"QueueLess","v":1,"tokenId":"000000000000000000000001","code":"invalid"}');
      return true;
    })()`);
    await evaluate(staffCdp, `window.__ql.clickButton('Verify pasted QR')`);
    body = await waitForText(staffCdp, "Verification failed");
    check("invalid QR error panel", body.includes("Verification failed"));
  } finally {
    staffCdp.ws.close();
    staffCdp.proc.kill();
  }

  // --- Cleanup: complete demo token, remove announcement + notifs ---
  if (tokenId) {
    await staffApi.request("POST", "/staff/call-next", {});
    const done = await staffApi.request("POST", `/queue/${tokenId}/complete`, {});
    check("cleanup: demo token completed", done.status === 200);
  }
  const announcements = await db.collection("announcements")
    .find({ title: announcementTitle }).toArray();
  const annIds = announcements.map((a) => a._id);
  await db.collection("notifications").deleteMany({
    $or: [
      { relatedAnnouncement: { $in: annIds } },
      ...(tokenId ? [{ relatedToken: new mongoose.Types.ObjectId(tokenId) }] : []),
    ],
  });
  await db.collection("announcements").deleteMany({ _id: { $in: annIds } });
  const leftoverAnn = await db.collection("announcements").countDocuments({ title: announcementTitle });
  check("cleanup: announcement removed", leftoverAnn === 0);

  console.log(`\nPhase 8 UI E2E: ${passed} passed, ${failed} failed`);
  await mongoose.disconnect();
  process.exit(failed ? 1 : 0);
}

main().catch(async (error) => {
  console.error("Phase 8 UI E2E crashed:", error);
  try { await mongoose.disconnect(); } catch { /* ignore */ }
  process.exit(1);
});
