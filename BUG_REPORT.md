# QueueLess Bug Report (Phase 9 QA)

Bugs found during Phase 9 testing, fixes applied, and remaining
known issues. Severity: Critical / High / Medium / Low.

## Fixed in Phase 9

### B-01 — No HTTP security headers (Medium, security)
- **Found:** API responses had no `X-Content-Type-Options`,
  `X-Frame-Options`, `Referrer-Policy`, and exposed `X-Powered-By`.
- **Fix:** new `server/src/middleware/securityHeaders.js` (nosniff,
  frame DENY, no-referrer, CORP same-site, restrictive
  Permissions-Policy, HSTS in production) + `app.disable("x-powered-by")`.
- **Verified:** security suite header checks pass.

### B-02 — No explicit request body size limit; malformed JSON error leaked parser detail (Medium, security)
- **Found:** `express.json()` used defaults; malformed JSON returned
  the body-parser error shape instead of the consistent API format.
- **Fix:** explicit `100kb` limits for JSON + urlencoded; error handler
  maps `entity.too.large` → 413 and parse failures → clean 400
  "Malformed JSON in request body."
- **Verified:** security suite (400/413 checks).

### B-03 — Notification/Announcement/SystemSettings indexes not synced at startup (Medium, reliability)
- **Found:** `server.js` called `syncIndexes()` for only 5 of 8 models;
  notification dedupe unique index and lookup indexes were not
  guaranteed on a fresh database.
- **Fix:** all 8 models now sync indexes at startup.
- **Verified:** backend startup log "Database indexes verified."

### B-04 — No graceful shutdown / process-level error handlers (Medium, reliability)
- **Found:** SIGTERM/SIGINT killed the process mid-request; unhandled
  rejections had no logging path.
- **Fix:** graceful shutdown (close HTTP, close MongoDB, 10s force
  timeout), `unhandledRejection` logging, `uncaughtException` →
  log + graceful shutdown.
- **Verified:** server restarts cleanly during QA; code path reviewed.

### B-05 — Email transporter had no timeouts (Medium, reliability)
- **Found:** a misconfigured/unreachable SMTP server could hang the
  fire-and-forget send indefinitely.
- **Fix:** `connectionTimeout` 10s, `greetingTimeout` 10s,
  `socketTimeout` 15s in `emailService`.
- **Verified:** security suite invalid-SMTP check fails gracefully <15s.

### B-06 — External Google Fonts dependency broke offline/CSP + console errors (Medium, UX/perf)
- **Found:** `@import` of Google Fonts in CSS failed on every page in
  restricted networks (console error on all 21 swept routes) and is an
  external dependency for a placement demo.
- **Fix:** self-hosted Inter via `@fontsource-variable/inter`;
  font stack updated to "Inter Variable".
- **Verified:** route sweep console errors 21 → 0; landing screenshot.

### B-07 — Tablet (768px) header title/breadcrumbs overlapped Live pill (Low, responsive)
- **Found:** phase9 tablet screenshot: breadcrumbs + search crowded
  the header at 768px.
- **Fix:** breadcrumbs and header search now show only ≥1024px.
- **Verified:** sweep overflow checks pass at 390/768/1440.

### B-08 — Interrupted test run left throwaway data in dev DB (Low, test hygiene)
- **Found:** an early QA run where the dev server died mid-suite left
  18 test users, 1 service, 2 counters, 163 notifications.
- **Fix:** cleaned to demo state (3 demo users, 4 seeded services,
  4 counters, 0 active tokens); documented in TESTING.md. Suites
  themselves clean up on completion (verified every run).
- **Note:** root cause was the QA harness process management, not the
  application; no app code change needed.

### B-09 — Mongoose `new: true` deprecation warnings (Low, maintainability)
- **Found:** 9 call sites used deprecated `new: true`, spamming logs.
- **Fix:** migrated to `returnDocument: "after"` (sequence, counter,
  token, settings, notification services).
- **Verified:** queue/admin/phase8 suites pass; warnings gone.

### B-10 — Admin/staff screens shipped in main bundle (Low, performance)
- **Found:** main chunk 557.79 kB (gzip 165.59 kB) included admin
  management + staff console code for every customer.
- **Fix:** lazy-loaded AdminServices/Counters/Staff/Settings/
  Announcements + StaffPage routes.
- **Result:** main chunk 500.78 kB (gzip 152.87 kB); admin/staff code
  in 5–18 kB lazy chunks. Recharts (465 kB) and html5-qrcode
  (369 kB) were already lazy.

## Remaining known issues (not fixed in Phase 9)

### K-01 — `npm audit` unavailable in this environment (process)
Registry blocks the audit endpoint (403). Run `npm audit` for both
packages in an unrestricted environment before deployment and fix
any high/critical advisories.

### K-02 — Header search is inert on pages that don't consume it (Low, UX)
Header search filters Services/History/Tokens/Staff pages via outlet
context; on admin pages (which have their own search) and overview
pages it has no effect. Acceptable, but a future polish could hide it
where unused or wire it globally.

### K-03 — In-memory rate limiters + single-instance Socket.io (deployment)
Login/QR rate limits and Socket.io rooms are per-instance. Multi-
instance production needs Redis (rate-limit store + Socket.io
adapter + sticky sessions).

### K-04 — Camera QR scan unverified on physical device (testing gap)
Headless environment has no camera. Manual-paste verification is
fully tested; camera flow is code-reviewed and needs a real
phone/laptop test over HTTPS after deployment.

### K-05 — Forgot-password / change-password not implemented (feature gap)
Forgot-password page is an honest notice (no fake reset email).
Implement token-based reset before public launch if required.

### K-06 — Email is fire-and-forget, no retry queue (reliability)
SMTP failure logs and drops the email; in-app notification remains
the reliable channel. Add a queue/retry if email becomes critical.
