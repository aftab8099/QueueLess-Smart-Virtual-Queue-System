# QueueLess — Project Overview

**QueueLess** is a full-stack **Smart Virtual Queue Management System** built by **Aftab Alam**. It replaces physical waiting lines with a virtual queue: customers join a service queue remotely, track their live position and estimated waiting time, get notified when their turn approaches, and verify their token with a QR code on arrival. Staff operate counters from a live console, and administrators manage services, counters, staff, announcements, settings, and analytics from a dedicated dashboard.

Phases 1–9 (foundation, UI, authentication, queue engine, customer experience, real-time updates, admin/staff operations, QR + notifications, and QA) are complete, with **485 automated tests passing**.

## The problem

Physical queues at service points — college offices, clinics, banks, government counters, repair centres — waste everyone's time:

- Customers must stand in line without knowing how long the wait will be, or whether the counter is even open.
- There is no visibility: people cannot plan around the wait, and crowd build-up is common.
- Staff call token numbers manually, with no reliable record of who joined, who was served, who skipped, or how long service actually takes.
- Managers have no data — no peak-hour view, no average wait, no per-service or per-counter performance — so staffing decisions are guesswork.
- Paper tokens are easy to lose, duplicate, or forge, and there is no way to verify a token at the counter.

## The solution

QueueLess digitises the entire queue lifecycle:

1. An **admin** creates services (e.g. Admission, Fee Payment, Document Verification) and counters, and assigns staff to counters.
2. A **customer** registers, browses live services, sees how many people are waiting and the estimated wait *before* joining, and joins with one click.
3. The system atomically issues a daily token (e.g. `A-001`) with a secure QR code. The customer watches position, people ahead, and estimated wait update **in real time** — no page refresh, no standing in line.
4. **Staff** call the next token from their console; the backend picks the next waiting token for that counter's service, so ordering is fair and cannot be manipulated from the client.
5. On arrival, staff scan the customer's QR code to verify the token. Scanning only records check-in proof — it never completes or alters the token's queue status.
6. Staff complete or skip tokens; every state change pushes live updates to the affected customer, the counter, and the admin dashboard, and creates a persistent in-app notification.
7. **Admins** monitor live operations and review analytics: tokens by status, hourly joins/completions, peak hours, average wait and service duration, and per-service/per-counter breakdowns over a date range.

## Users and roles

| Role | Who they are | What they can do |
|---|---|---|
| **Customer (`user`)** | Anyone waiting for a service | Register publicly (role is always forced to `user`), browse services with live queue counts, join/cancel a queue, view a digital token card with QR code, track live position/wait, view history and personal stats, receive notifications |
| **Staff (`staff`)** | Counter operators | See only their assigned counter and its queue, call next (backend-selected), complete/skip tokens, pause/resume their counter, scan/verify QR codes for their counter's service, view today's stats |
| **Admin (`admin`)** | Operations manager | Full control: services, counters, staff accounts and assignments, announcements, system settings, token search, live dashboard, and analytics |

Role enforcement is server-side on every request. Frontend route guards are only a UX layer; the backend authorizes each API call and each Socket.io room join against the database.

## Key workflows

### Customer joins a queue
- Services list shows live waiting/serving counts, active counters, whether the queue is open, and the estimated wait for a new joiner.
- Joining requires an active counter for the service and is blocked with HTTP 503 when maintenance mode is on or queue joining is disabled in system settings.
- A partial unique index guarantees **one active (waiting/serving) token per user per service per day** — duplicate joins are rejected even under race conditions.
- Token numbers are allocated atomically (see below) and reset daily in the `Asia/Kolkata` timezone: `A-001`, `A-002`, …

### Live tracking
- Position = waiting tokens with a lower sequence number + 1. People ahead = waiting tokens ahead + tokens currently being served.
- Estimated wait = people ahead × effective average service time. Once at least 3 tokens of that service have completed today, the estimate uses the **recent actual average** (called → completed duration); otherwise it uses the configured average. The estimate basis is exposed in the API so it is never presented as an exact time.
- Updates arrive over Socket.io the moment a database operation commits; on reconnect the client refetches state over REST, so a dropped connection self-heals.

### Staff serving flow
- Staff see their counter, the currently serving token, and the waiting list in order.
- **Call next** is backend-selected (lowest waiting sequence for the counter's service), with confirmation modals for complete/skip. Concurrent conflicting staff actions are resolved so exactly one wins.
- A counter can serve one token at a time; staff can be assigned to only one counter (partial unique index), and pausing a counter blocks new joins to that service when no active counter remains.

### QR verification
- Each token's QR code contains only `{ app, v, tokenId, code }`, where `code` is an HMAC-SHA256 derived on the server from a secret. Only the SHA-256 hash of the code is stored, so a database leak does not reveal scannable codes.
- Staff verify by camera scan (html5-qrcode) or manual paste. Verification is rate-limited, restricted to the staff member's counter service (admins may verify any), rejects expired (previous-day) and cancelled/skipped/completed tokens, and records `qrVerifiedAt`/count without changing queue status.

### Notifications and announcements
- Queue events (joined, position updated, called, completed, cancelled, skipped, counter changed) create persistent notifications with a unique `dedupeKey`, so retries or duplicate emissions never create duplicate notifications.
- Admins broadcast announcements to all users or to customers of one service; each recipient gets a persistent notification plus a live socket event.
- Optional email via Nodemailer is **off by default**; when enabled it is fire-and-forget with SMTP timeouts, and email failure never breaks the queue flow — the in-app notification is the reliable channel.

### Admin operations
- CRUD for services and counters, staff account management and counter assignment, token search, and system settings (app name, default average service time, queue joining on/off, maintenance mode) that are actually enforced by the backend, not just stored.
- Analytics with date range: daily joined/completed/cancelled/skipped, per-service and per-counter performance, peak hours (bucketed in `Asia/Kolkata`), average wait and service duration — computed with MongoDB aggregation pipelines.

## Engineering highlights

- **Concurrency-safe token allocation:** a single atomic `findOneAndUpdate` with `$inc` and `upsert` on a per-service-per-day sequence document, with duplicate-key retry for the insert race, backed by unique indexes on `(service, queueDate, sequenceNumber)` and `(service, queueDate, tokenNumber)`. Verified by a test with 10 simultaneous joins producing unique, contiguous sequences.
- **Secure auth:** JWT in an HttpOnly cookie (never localStorage), bcrypt password hashing, role always re-read from the database (a forged role claim in the JWT does not work), public registration forced to `user`, login rate limiting, credentialed CORS restricted to the frontend origin, Origin/Referer CSRF check, security headers, and 100 KB body limits.
- **Authorized real-time rooms:** Socket.io connections are authenticated from the same cookie; rooms (`user:<id>`, `service:<id>`, `counter:<id>`, `admins`, `staff`, `queue:public`) are joined server-side and every client-requested join is checked against the database. Events are emitted only after the database operation succeeds, and shared-room payloads strip private identifiers.
- **Honest states:** the health endpoint reports the real database status (`connected` / `disconnected` / `not_configured`), estimates disclose their basis, and the forgot-password page is an honest notice rather than a fake reset flow.

## Outcomes

- A complete, end-to-end queue product across three role-specific experiences — customer, staff, and admin — with zero preview/mock data in the live flows.
- Fair, race-safe queue ordering and one-active-token guarantees enforced by the database, not just application code.
- Real-time visibility for everyone: customers see their turn approaching, staff see their queue, admins see the whole operation.
- Operational data (peak hours, actual service durations, wait times) that feeds back into better wait estimates and staffing decisions.
- A hardened, QA-verified codebase: Phase 9 found and fixed 10 bugs (security headers, body limits, index sync, graceful shutdown, SMTP timeouts, self-hosted fonts, responsive header, bundle code-splitting, and more), documented in `BUG_REPORT.md`.

## Testing summary

All backend suites run against the **real API and a real MongoDB** (no mocks for backend behaviour) and clean up their throwaway data.

| Suite | Tests | Result |
|---|---:|---|
| API suites (auth 33 + queue 78 + socket 54 + admin 75 + QR/notifications 71) | 311 | ✅ Pass |
| Security suite | 47 | ✅ Pass |
| Lifecycle scenarios A–G | 22 | ✅ Pass |
| Frontend unit tests (Vitest + React Testing Library) | 14 | ✅ Pass |
| Route-sweep E2E (Chrome via CDP, 4 sessions, responsive checks) | 91 | ✅ Pass |
| **Total** | **485** | **485 passed, 0 failed** |

Coverage highlights: auth and role escalation, NoSQL injection and XSS payloads, expired/tampered JWTs, CORS/CSRF blocking, cross-user access, QR rate limiting, simultaneous joins and conflicting staff calls, socket room authorization, and every route at desktop/tablet/mobile widths with zero console errors. Details in `TESTING.md` and `API_TESTING.md`.

Known honest limitations: camera QR scanning still needs a physical-device test over HTTPS; `npm audit` could not run in the build environment and should be run before deployment; rate limiters and Socket.io are single-instance (Redis needed for multi-instance scaling); password reset is not yet implemented.

## Deployment architecture

Deployment configuration is prepared (`render.yaml`, `client/vercel.json`); secrets are supplied through each platform's dashboard, never committed to Git.

```text
┌────────────────────────┐        HTTPS / WSS        ┌────────────────────────┐
│  Vercel                │  ───────────────────────▶ │  Render                │
│  React + Vite SPA      │   REST API + Socket.io    │  Node.js + Express API │
│  (static build,        │   HttpOnly cookie auth    │  (health check:        │
│   SPA rewrite rule)    │ ◀───────────────────────  │   /api/health)         │
└────────────────────────┘                           └───────────┬────────────┘
                                                                 │ Mongoose
                                                                 ▼
                                                     ┌────────────────────────┐
                                                     │  MongoDB Atlas         │
                                                     │  (managed cluster,     │
                                                     │   indexes synced at    │
                                                     │   server startup)      │
                                                     └────────────────────────┘
```

- **Frontend — Vercel:** static Vite build with an SPA rewrite so client-side routes resolve to `index.html`. `VITE_API_URL` points at the Render API.
- **Backend — Render:** Node web service from `server/` (`npm install` / `npm start`), health-checked at `/api/health`. Cross-site cookie settings (`COOKIE_SAMESITE=none`, which forces `Secure`) are configured for the Vercel ↔ Render split; `CLIENT_URL` restricts credentialed CORS to the frontend origin.
- **Database — MongoDB Atlas:** connection string, JWT secret, and QR secret are set as platform environment variables (`sync: false` in the blueprint, entered in the dashboard). All 8 models sync their indexes at startup, and the server shuts down gracefully on SIGTERM/SIGINT.
- **Email (optional):** SMTP variables only take effect when `EMAIL_ENABLED=true`; it ships disabled.
