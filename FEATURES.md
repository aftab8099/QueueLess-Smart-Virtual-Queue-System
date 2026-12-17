# QueueLess — Features

Feature list grouped by customer, staff, admin, system, and security, with implementation notes. QueueLess is a full-stack Smart Virtual Queue Management System (React 19 + Vite + Tailwind CSS v4 frontend; Node.js/Express 5 + MongoDB/Mongoose backend; Socket.io real-time layer).

## Customer features

### Account and profile
- **Public registration and login** — email/password with bcrypt hashing; the JWT session lives in an HttpOnly cookie (1 day, or 7 days with "remember me"). Public registration always creates role `user`; any `role` field in the request body is ignored.
- **Profile management** — view profile, update `fullName`/`avatar` only. Attempts to change `role`, `isActive`, `email`, or `password` via profile update are rejected with HTTP 400.
- **Session handling** — `/api/auth/me` restores the session on page load; expired sessions redirect to login. Inactive accounts are rejected.

### Discovering and joining queues
- **Live services list** — each service card shows waiting/serving counts, active counters, open/closed state, now-serving token, and the estimated wait for a new joiner, updated in real time via the `queue:public` socket room (counts and token numbers only, no private data).
- **One-click join** — joining requires an active counter for the service; it is blocked (HTTP 503) during maintenance mode or when queue joining is disabled. A partial unique index enforces one active token per user per service per day.
- **Atomic daily tokens** — token numbers like `A-001` reset daily (`Asia/Kolkata`). Allocation uses an atomic `$inc` upsert on a sequence document plus unique indexes, so simultaneous joins never collide or duplicate.

### Tracking the turn
- **Digital token card** — token number, service, status, position, people ahead, estimated wait with its basis (recent actual vs configured average), progress bar, and the token's QR code.
- **Real-time updates** — position, wait time, called/completed/cancelled/skipped events arrive over Socket.io after each database change; an honest "Live" indicator shows connection state, with an optional sound alert when called. On reconnect, state is refetched over REST.
- **Cancel token** — with a confirmation modal; cancelling immediately recalculates positions for everyone behind.
- **History and personal stats** — past tokens with status filter and pagination, plus aggregated stats (tokens joined/completed, average wait) from a dedicated `my-stats` endpoint.
- **Notifications** — persistent notification bell and history page (unread count, mark read / mark all read, delete), plus live toasts. Notifications are deduplicated by a unique `dedupeKey`.

## Staff features

### Counter console
- **Assigned-counter view** — staff see only their own counter (one counter per staff member, enforced by a partial unique index), its service, the currently serving token, and the waiting list in sequence order, all live.
- **Call next** — the backend selects the lowest waiting sequence for the counter's service; the client cannot choose or reorder tokens. If another action wins a race, exactly one succeeds.
- **Complete / skip** — with confirmation modals; completing a token refreshes positions, waits, the effective-average cache, and admin stats in real time.
- **Pause / resume counter** — pausing blocks new joins when no active counter remains for the service; existing waiting tokens keep their place.
- **Today's stats** — served/skipped counts and queue state for the staff member's counter.

### QR verification
- **Scan or paste** — camera scanning with html5-qrcode, or manual payload paste as a fallback.
- **Server-side verification** — HMAC-derived code checked with a timing-safe hash comparison against the stored SHA-256 hash; staff can verify only tokens of their counter's service (admins any service). Expired (previous-day) codes return 410; cancelled/skipped/completed tokens return 409.
- **Check-in proof only** — scanning records `qrVerifiedAt` and increments the verification count; it never completes or changes the token's status. Verification is rate-limited (429 after the limit).

## Admin features

### Operations management
- **Services CRUD** — name, description, unique service code, token prefix, configured average service time, active/inactive toggle. Deactivation and status changes broadcast live to customers and staff.
- **Counters CRUD** — counter code, linked service, status (active/inactive/paused), current token, and staff assignment with the one-counter-per-staff rule.
- **Staff management** — create staff accounts, activate/deactivate, and assign/unassign counters; assignment changes emit live events so the staff console updates without refresh.
- **Token search** — search/inspect tokens across services for support and dispute resolution.

### Announcements and settings
- **Announcements** — broadcast to all users or to customers of a specific service; each recipient receives a persistent notification and a live socket event, with recipient count recorded.
- **Enforced system settings** — app name, default average service time, queue-joining toggle, and maintenance mode. These are enforced by the backend (join returns 503), not merely stored; changes broadcast via `settings:updated`.

### Dashboard and analytics
- **Live overview** — tokens by status, waiting/serving per service, counter states, hourly joined/completed chart, and recent activity, refreshed by `admin:dashboard_updated` socket events (admins room only).
- **Analytics with date range** — daily joined/completed/cancelled/skipped series, per-service and per-counter performance, peak hours bucketed in `Asia/Kolkata`, average wait and average service duration, computed with MongoDB aggregation pipelines (`$group`, `$hour` with timezone).
- **Charts** — Recharts visualisations, lazy-loaded so customers don't download admin code.

## System features

### Queue engine
- **Token lifecycle** — `waiting → serving → completed`, with `cancelled` and `skipped` exits; every transition timestamps (`joinedAt`, `calledAt`, `completedAt`, `cancelledAt`, `skippedAt`) for analytics and duration measurement.
- **Live position calculation** — position = waiting tokens ahead + 1; people ahead = waiting ahead + currently serving; computed from indexed counts at read time, with stored snapshots refreshed after each mutation.
- **Adaptive wait estimates** — people ahead × effective average service time. With ≥3 completions today, the average is the recent actual called→completed duration (30-second cache, invalidated on completion); otherwise the configured average. The basis and sample size are exposed in API payloads.
- **Daily reset** — `queueDate` (YYYY-MM-DD, `Asia/Kolkata`) scopes sequences, tokens, and stats, so each day starts clean at `A-001` without deleting history.

### Real-time layer
- **Cookie-authenticated Socket.io** — the handshake verifies the same HttpOnly JWT cookie; unauthenticated sockets are rejected.
- **Authorized rooms** — `user:<id>` (private), `service:<id>`, `counter:<id>`, `admins`, `staff`, and `queue:public`. Rooms are auto-joined server-side from the verified session and database state; client-requested joins are checked against the DB, so a user cannot join another user's room or the admins room.
- **Emit-after-commit** — events fire only after the database operation succeeds; shared-room payloads strip private identifiers (no email, no user id). Reconnection triggers a REST refetch so missed events self-heal.

### Notifications and email
- **Persistent notifications** — 9 types (`queue_joined`, `position_updated`, `token_called`, `token_completed`, `token_cancelled`, `token_skipped`, `counter_changed`, `announcement`, `system`), unique sparse `dedupeKey`, indexed by `(user, createdAt)` and `(user, isRead)`.
- **Optional email** — Nodemailer transport, disabled by default (`EMAIL_ENABLED=false`), fire-and-forget with connection/greeting/socket timeouts; SMTP failure is logged and never breaks queue operations.

### Platform and UX
- **Responsive premium UI** — dark theme, self-hosted Inter font (no external font dependency), skeleton loaders, toasts, modals, empty/error states, and layouts verified at 390 px, 768 px, and 1440 px with zero console errors and no horizontal overflow.
- **Code-splitting** — admin, staff, analytics (Recharts), and QR scanner (html5-qrcode) code loads lazily; the customer bundle stays lean.
- **Health endpoint** — `/api/health` reports honest database status (`connected` / `disconnected` / `not_configured`) and is used as the Render health check.
- **Graceful shutdown** — SIGTERM/SIGINT close HTTP and MongoDB with a force timeout; unhandled rejections are logged.
- **Seed scripts** — demo users, services, and counters for local development and demos; Postman collections for the auth and queue APIs are in `docs/`.

## Security features

- **JWT in HttpOnly cookie** — never in localStorage, so XSS cannot read the session token. `Secure` in production (and forced with `SameSite=None` for cross-site hosting), `SameSite=Lax` by default.
- **Role from the database** — the JWT carries `sub` and `role`, but authorization re-reads the user from MongoDB; a forged role claim does not escalate privileges (verified in the security suite).
- **Privilege-escalation guards** — public registration forces `user`; profile updates reject role/email/password changes; only admins create staff/admin accounts.
- **Password protection** — bcrypt hashing, `select: false` on the password field, hashes never returned by any endpoint (leakage-scanned in tests).
- **QR security** — HMAC-SHA256 code derived from a server secret; only its SHA-256 hash is stored (`select: false`); timing-safe comparison; payload contains no JWT, email, or password; staff verification is service-scoped and rate-limited.
- **Rate limiting** — login limited per IP + email (15-minute window); QR verification limited separately (429 on excess).
- **CSRF defence in depth** — SameSite cookie + credentialed CORS restricted to the configured frontend origin + Origin/Referer check on state-changing requests.
- **Input hardening** — express-validator on inputs, Mongoose schema validation, 100 KB JSON/urlencoded body limits (413 on excess), clean 400 on malformed JSON, NoSQL-injection and XSS payloads tested as inert.
- **Security headers** — `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: no-referrer`, restrictive `Permissions-Policy`, HSTS in production, `X-Powered-By` disabled.
- **Safe errors** — centralized error handler with consistent JSON shape; no stack traces or secrets in production responses.
- **Secrets hygiene** — all secrets via environment variables / platform dashboards; only `.env.example` placeholders in Git; no secrets in frontend code.

## Testing behind these features

485 automated tests pass: 311 API (auth/queue/socket/admin/QR-notifications against a real MongoDB), 47 security, 22 lifecycle scenarios (including 10 simultaneous joins and conflicting staff calls), 14 frontend unit tests, and a 91-check route-sweep E2E across anonymous/user/staff/admin sessions. See `TESTING.md`.
