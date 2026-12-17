/**
 * Phase 9 frontend route sweep (Chrome-for-Testing CDP).
 * Every public/user/admin/staff route with the correct role:
 * page loads, expected heading, no console errors, no horizontal
 * overflow at desktop width. Plus wrong-role/anon redirects,
 * form validation, bell dropdown, dark-mode persistence, and
 * responsive checks (390 mobile / 768 tablet) with screenshots.
 * Playwright is intentionally not used (browser download declined);
 * cached Chrome-for-Testing drives the same checks via CDP.
 */
import { spawn, execSync } from "node:child_process";
import { writeFileSync, mkdirSync } from "node:fs";

const WEB = "http://localhost:5173";
const CHROME = `${process.env.HOME}/.cache/chrome-for-testing/chrome-linux64/chrome`;
const SHOTS = `${process.env.HOME}/workspace/queueless/screenshots`;
mkdirSync(SHOTS, { recursive: true });
const stamp = Date.now();

let passed = 0;
let failed = 0;
function check(name, condition, detail = "") {
  if (condition) { passed += 1; console.log(`  PASS  ${name}`); }
  else { failed += 1; console.log(`  FAIL  ${name} ${detail}`); }
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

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
        const consoleErrors = [];
        ws.onmessage = (event) => {
          const msg = JSON.parse(event.data);
          if (msg.id && pending.has(msg.id)) { pending.get(msg.id)(msg); pending.delete(msg.id); return; }
          if (msg.method === "Runtime.consoleAPICalled" && msg.params.type === "error") {
            consoleErrors.push(msg.params.args.map((a) => a.value || a.description || "").join(" "));
          }
          if (msg.method === "Runtime.exceptionThrown") {
            consoleErrors.push(msg.params.exceptionDetails?.text || "exception");
          }
          if (msg.method === "Log.entryAdded" && msg.params.entry.level === "error") {
            const text = msg.params.entry.text || "";
            // Network 401s on session probe are expected pre-login.
            if (!/401|favicon/.test(text)) consoleErrors.push(text);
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
        await send("Log.enable");
        return { proc, ws, send, consoleErrors, profile };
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
    throw new Error(JSON.stringify(msg.result.exceptionDetails).slice(0, 400));
  }
  return msg.result?.result?.value;
}
async function navigate(cdp, url) {
  await cdp.send("Page.navigate", { url });
  await sleep(1400);
}
const bodyText = async (cdp) => (await evaluate(cdp, "document.body ? document.body.innerText : ''")) || "";
const pathname = async (cdp) => evaluate(cdp, "location.pathname");
const overflow = async (cdp) =>
  evaluate(cdp, "document.documentElement.scrollWidth - document.documentElement.clientWidth");

const HELPERS = `
  window.__ql = {
    setValue(el, value) {
      const proto = el.tagName === 'TEXTAREA' ? window.HTMLTextAreaElement.prototype
        : window.HTMLInputElement.prototype;
      Object.getOwnPropertyDescriptor(proto, 'value').set.call(el, value);
      el.dispatchEvent(new Event('input', { bubbles: true }));
      el.dispatchEvent(new Event('change', { bubbles: true }));
    },
    clickButton(text) {
      const buttons = [...document.querySelectorAll('button')].filter(b => !b.disabled);
      const found = buttons.find(b => b.textContent.trim() === text)
        || buttons.find(b => b.textContent.trim().startsWith(text));
      if (!found) return false;
      found.click();
      return true;
    },
  };
  true;
`;

async function loginUi(cdp, email, password) {
  await navigate(cdp, `${WEB}/login`);
  await evaluate(cdp, HELPERS);
  await evaluate(cdp, `(() => {
    window.__ql.setValue(document.querySelector('input[type="email"]'), ${JSON.stringify(email)});
    window.__ql.setValue(document.querySelector('input[type="password"]'), ${JSON.stringify(password)});
    return window.__ql.clickButton('Login');
  })()`);
  await sleep(2200);
}

async function sweep(cdp, role, routes) {
  for (const [path, expect] of routes) {
    const before = cdp.consoleErrors.length;
    await navigate(cdp, `${WEB}${path}`);
    const body = await bodyText(cdp);
    const over = await overflow(cdp);
    const errors = cdp.consoleErrors.slice(before);
    check(
      `${role} ${path} loads ("${expect}")`,
      body.includes(expect) && body.length > 120,
      `path=${await pathname(cdp)} bodyStart=${body.slice(0, 80).replace(/\n/g, " ")}`
    );
    check(`${role} ${path} no console errors`, errors.length === 0, errors.join(" | ").slice(0, 200));
    check(`${role} ${path} no horizontal overflow`, over <= 1, `overflow=${over}px`);
  }
}

async function screenshot(cdp, filename) {
  await sleep(500);
  const msg = await cdp.send("Page.captureScreenshot", { format: "png" });
  writeFileSync(`${SHOTS}/${filename}`, Buffer.from(msg.result.data, "base64"));
  console.log(`  screenshot ${filename}`);
}

async function setViewport(cdp, width, height) {
  await cdp.send("Emulation.setDeviceMetricsOverride", {
    width, height, deviceScaleFactor: 1, mobile: width < 768,
  });
  await sleep(600);
}

async function main() {
  console.log("QueueLess Phase 9 route sweep E2E\n");
  const browsers = [];
  try {
    // ---------- Anonymous: public routes + redirects + validation ----------
    const anon = await launchChrome(9331, `ql-p9-anon-${stamp}`);
    browsers.push(anon);
    await sweep(anon, "anon", [
      ["/", "Skip The Wait"],
      ["/login", "Welcome back"],
      ["/register", "Create"],
      ["/forgot-password", "password"],
    ]);
    await navigate(anon, `${WEB}/`);
    await screenshot(anon, "phase9-desktop-landing.png");
    for (const path of ["/dashboard", "/admin", "/staff", "/admin/services"]) {
      await navigate(anon, `${WEB}${path}`);
      check(`anon ${path} redirects to login`, (await pathname(anon)) === "/login", await pathname(anon));
    }
    // login validation: empty submit shows errors, stays on /login
    await navigate(anon, `${WEB}/login`);
    await evaluate(anon, HELPERS);
    await evaluate(anon, "window.__ql.clickButton('Login')");
    await sleep(700);
    let body = await bodyText(anon);
    check("login empty submit shows validation + stays", (await pathname(anon)) === "/login" && /required|valid/i.test(body));
    // wrong credentials
    await evaluate(anon, `(() => {
      window.__ql.setValue(document.querySelector('input[type="email"]'), 'user@queueless.local');
      window.__ql.setValue(document.querySelector('input[type="password"]'), 'WrongPass123');
      return window.__ql.clickButton('Login');
    })()`);
    await sleep(1500);
    body = await bodyText(anon);
    check("login wrong password shows error, no session", /invalid/i.test(body) && (await pathname(anon)) === "/login");
    // register validation
    await navigate(anon, `${WEB}/register`);
    await evaluate(anon, HELPERS);
    await evaluate(anon, "window.__ql.clickButton('Create')");
    await sleep(700);
    body = await bodyText(anon);
    check("register empty submit shows validation", /required|valid|at least/i.test(body));
    // unknown route -> NotFound
    await navigate(anon, `${WEB}/no-such-page-xyz`);
    body = await bodyText(anon);
    check("unknown route shows NotFound page", /not found|404/i.test(body));

    // ---------- User ----------
    const user = await launchChrome(9332, `ql-p9-user-${stamp}`);
    browsers.push(user);
    await loginUi(user, "user@queueless.local", "User@12345");
    check("user login lands on dashboard", (await pathname(user)).startsWith("/dashboard"), await pathname(user));
    await sweep(user, "user", [
      ["/dashboard", "Welcome back"],
      ["/dashboard/services", "Admission Office"],
      ["/dashboard/my-token", "My Token"],
      ["/dashboard/tokens", "token"],
      ["/dashboard/history", "History"],
      ["/dashboard/notifications", "Notifications"],
      ["/dashboard/settings", "Profile"],
    ]);
    for (const path of ["/admin", "/admin/services", "/staff"]) {
      await navigate(user, `${WEB}${path}`);
      check(`user ${path} redirected away`, !(await pathname(user)).startsWith(path), await pathname(user));
    }
    // bell dropdown
    await navigate(user, `${WEB}/dashboard`);
    await evaluate(user, `document.querySelector('button[aria-label*="notification" i]')?.click()`);
    await sleep(800);
    body = await bodyText(user);
    check("bell dropdown opens with notifications panel", /notification/i.test(body));
    await evaluate(user, "document.body.click()");
    // duplicate API request count on dashboard load (performance entries)
    await navigate(user, `${WEB}/dashboard`);
    const apiCalls = await evaluate(user, `
      performance.getEntriesByType('resource')
        .map(r => r.name).filter(n => n.includes('/api/'))
        .map(n => new URL(n).pathname)`);
    const counts = {};
    for (const p of apiCalls) counts[p] = (counts[p] || 0) + 1;
    const dupes = Object.entries(counts).filter(([, n]) => n > 3);
    console.log("  dashboard API calls:", JSON.stringify(counts));
    check("dashboard load: no endpoint called >3 times", dupes.length === 0, JSON.stringify(dupes));
    // dark mode toggle persists across reload
    const themeBefore = await evaluate(user, "document.documentElement.classList.contains('dark')");
    await evaluate(user, `document.querySelector('button[aria-label*="theme" i], button[aria-label*="dark" i], button[aria-label*="light" i]')?.click()`);
    await sleep(500);
    const themeAfter = await evaluate(user, "document.documentElement.classList.contains('dark')");
    await navigate(user, `${WEB}/dashboard`);
    const themeReload = await evaluate(user, "document.documentElement.classList.contains('dark')");
    check("dark mode toggle flips + persists", themeBefore !== themeAfter && themeReload === themeAfter,
      `${themeBefore}->${themeAfter}->${themeReload}`);
    // restore light for screenshots consistency
    if (themeReload) {
      await evaluate(user, `document.querySelector('button[aria-label*="theme" i], button[aria-label*="dark" i], button[aria-label*="light" i]')?.click()`);
      await sleep(400);
    }

    // ---------- Staff ----------
    const staff = await launchChrome(9333, `ql-p9-staff-${stamp}`);
    browsers.push(staff);
    await loginUi(staff, "staff@queueless.local", "Staff@12345");
    check("staff login lands on /staff", (await pathname(staff)) === "/staff", await pathname(staff));
    await sweep(staff, "staff", [
      ["/staff", "Staff Console"],
      ["/staff/notifications", "Notifications"],
    ]);
    for (const path of ["/admin", "/admin/staff", "/dashboard"]) {
      await navigate(staff, `${WEB}${path}`);
      check(`staff ${path} redirected away`, (await pathname(staff)) === "/staff", await pathname(staff));
    }

    // ---------- Admin ----------
    const admin = await launchChrome(9334, `ql-p9-admin-${stamp}`);
    browsers.push(admin);
    await loginUi(admin, "admin@queueless.local", "Admin@12345");
    check("admin login lands on /admin", (await pathname(admin)) === "/admin", await pathname(admin));
    await sweep(admin, "admin", [
      ["/admin", "Admin Overview"],
      ["/admin/services", "Service Management"],
      ["/admin/counters", "Counter Management"],
      ["/admin/staff", "Staff"],
      ["/admin/analytics", "Queue Analytics"],
      ["/admin/announcements", "Announcements"],
      ["/admin/notifications", "Notifications"],
      ["/admin/settings", "Settings"],
    ]);
    // search + modal spot checks on services page
    await navigate(admin, `${WEB}/admin/services`);
    await evaluate(admin, HELPERS);
    await evaluate(admin, `(() => {
      const input = document.querySelector('input[placeholder*="Search name" i]');
      if (input) window.__ql.setValue(input, 'Admission');
      return Boolean(input);
    })()`);
    await sleep(800);
    body = await bodyText(admin);
    check("admin services search filters list", body.includes("Admission Office") && !body.includes("Student Support"));
    await evaluate(admin, "window.__ql.clickButton('New Service')");
    await sleep(700);
    body = await bodyText(admin);
    check("create-service modal opens", /Service Name|Create service|New Service/.test(body));
    await evaluate(admin, `document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))`);
    await evaluate(admin, "window.__ql.clickButton('Cancel')");
    await sleep(500);

    // ---------- Responsive ----------
    await setViewport(anon, 390, 844);
    await navigate(anon, `${WEB}/`);
    check("mobile 390 landing no overflow", (await overflow(anon)) <= 1, `overflow=${await overflow(anon)}`);
    await screenshot(anon, "phase9-mobile-landing.png");

    await setViewport(user, 390, 844);
    await navigate(user, `${WEB}/dashboard`);
    check("mobile 390 dashboard no overflow", (await overflow(user)) <= 1, `overflow=${await overflow(user)}`);
    await screenshot(user, "phase9-mobile-dashboard.png");
    // mobile nav drawer
    const drawerOpened = await evaluate(user, `(() => {
      const btn = document.querySelector('button[aria-label*="menu" i], button[aria-label*="sidebar" i], button[aria-label*="navigation" i]');
      if (!btn) return false;
      btn.click();
      return true;
    })()`);
    await sleep(700);
    body = await bodyText(user);
    check("mobile nav drawer opens with links", drawerOpened && body.includes("Join a Queue"));
    await navigate(user, `${WEB}/dashboard/my-token`);
    check("mobile 390 my-token no overflow", (await overflow(user)) <= 1);

    await setViewport(admin, 768, 1024);
    await navigate(admin, `${WEB}/admin`);
    check("tablet 768 admin overview no overflow", (await overflow(admin)) <= 1, `overflow=${await overflow(admin)}`);
    await screenshot(admin, "phase9-tablet-admin.png");

    await setViewport(staff, 390, 844);
    await navigate(staff, `${WEB}/staff`);
    check("mobile 390 staff console no overflow", (await overflow(staff)) <= 1, `overflow=${await overflow(staff)}`);
  } finally {
    for (const b of browsers) {
      try { b.ws.close(); } catch { /* noop */ }
      try { b.proc.kill(); } catch { /* noop */ }
    }
    await sleep(800);
    try { execSync(`rm -rf /tmp/ql-p9-*-${stamp}`); } catch { /* noop */ }
  }

  console.log(`\nRoute sweep E2E: ${passed} passed, ${failed} failed`);
  process.exit(failed ? 1 : 0);
}

main().catch((error) => {
  console.error("Route sweep failed:", error);
  process.exit(1);
});
