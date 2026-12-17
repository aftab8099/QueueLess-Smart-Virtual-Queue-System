# QueueLess — Tech Stack

QueueLess is a full-stack Smart Virtual Queue Management System by Aftab Alam: a React single-page application talking to a Node.js/Express REST API with a Socket.io real-time layer and MongoDB persistence. Versions below are taken from `client/package.json` and `server/package.json` (caret ranges as declared; exact builds are pinned by the lockfiles).

## Stack at a glance

| Layer | Technology | Version | Role in QueueLess |
|---|---|---|---|
| Frontend framework | React + React DOM | ^19.3.1 | Component UI for customer/staff/admin experiences |
| Build tool | Vite (+ @vitejs/plugin-react) | ^8.4.4 (^6.3.1) | Dev server with HMR, production bundling and code-splitting |
| Styling | Tailwind CSS (+ @tailwindcss/vite) | ^4.3.5 | Utility-first responsive UI, dark theme |
| Routing | React Router DOM | ^7.18.8 | Client routes with role-based route guards |
| HTTP client | Axios | ^1.22.0 | Credentialed API calls (cookie session), interceptors |
| Real-time client | socket.io-client | ^4.8.4 | Live queue updates, notifications, connection state |
| Charts | Recharts | ^3.11.3 | Admin dashboard/analytics charts (lazy-loaded) |
| QR scanning | html5-qrcode | ^2.3.9 | Staff camera scanning (lazy-loaded) |
| Icons / font | lucide-react / @fontsource-variable/inter | ^1.94.0 / ^5.3.2 | Icon set; self-hosted Inter (no external font request) |
| Runtime | Node.js | 18+ (no `engines` pin) | API + Socket.io server runtime |
| Backend framework | Express | ^5.3.0 | REST API, middleware pipeline |
| Database | MongoDB + Mongoose | Mongoose ^9.13.6 | Documents, schemas, indexes, aggregation analytics |
| Real-time server | Socket.io | ^4.8.4 | Authorized rooms, emit-after-commit events |
| Auth | jsonwebtoken + bcryptjs + cookie-parser | ^9.0.3 / ^3.0.3 / ^1.4.7 | JWT session in HttpOnly cookie, password hashing |
| Validation | express-validator | ^7.3.2 | Request input validation |
| QR generation | qrcode | ^1.5.4 | Server-side QR PNG (data URL) for the token owner |
| Email | Nodemailer | ^10.6.7 | Optional notification email (off by default) |
| Config / CORS | dotenv / cors | ^18.0.10 / ^2.8.6 | Environment config; credentialed CORS for one origin |
| Dev tooling | nodemon | ^3.1.14 | Backend auto-restart in development |
| Frontend tests | Vitest + React Testing Library + jsdom | ^5.1.2 / ^16.3.3 / ^31.3.0 | Component unit tests |
| API/E2E tests | Node test scripts + Chrome-for-Testing via CDP | — | Real-API suites; route-sweep E2E without Playwright |
| Hosting (prepared) | Vercel / Render / MongoDB Atlas | — | SPA / API / managed database (see below) |

## Why each choice

### React 19 + Vite
Three distinct role experiences (customer, staff, admin) share components — token cards, tables, modals, toasts — so a component model pays off immediately. Vite gives instant HMR during development and route-level code-splitting in production: admin, staff, Recharts, and the QR scanner load lazily, keeping the customer bundle lean (Phase 9 QA cut the main chunk from ~558 kB to ~501 kB by lazy-loading admin/staff routes).

### Tailwind CSS v4
A premium SaaS-style UI with a dark theme and three breakpoints (mobile/tablet/desktop) is faster to build and keep consistent with utilities than with hand-written CSS files. The Vite plugin integration keeps the build simple — no separate PostCSS config to maintain.

### React Router DOM
Declarative nested routes with layout shells (auth, dashboard, admin, staff) and guard components per role. Guards are UX only — the backend authorizes every request — but they prevent confusing flashes of the wrong dashboard.

### Axios
A single configured instance (`services/api.js`) sends credentials (the HttpOnly cookie) with every request and centralizes error/session-expiry handling, so individual pages never hand-roll fetch options.

### Node.js + Express 5
One language across the stack, and an event-driven runtime that suits a system where most work is I/O: database reads/writes plus many idle Socket.io connections waiting for queue events. Express's middleware model maps cleanly onto the cross-cutting concerns here — security headers, CORS, origin check, body limits, auth, role authorization, validation, centralized errors.

### MongoDB + Mongoose
Queue data is document-shaped (a token with its timestamps and QR metadata; a notification; a settings singleton) and the access patterns are known up front, which lets indexes do the heavy lifting:

- Unique `(service, queueDate, sequenceNumber)` and `(service, queueDate, tokenNumber)` — duplicate tokens are impossible.
- Partial unique index on active tokens — one active token per user/service/day.
- Partial unique index on `assignedStaff` — one counter per staff member.
- Unique sparse `dedupeKey` — notification deduplication.
- Compound `(service, queueDate, status, sequenceNumber)` — position counts and next-token selection stay indexed.

Mongoose adds schema validation, `select: false` for password/QR-hash fields, and aggregation pipelines for analytics (status counts, peak hours with timezone bucketing, average wait/duration). Crucially, MongoDB's single-document atomicity makes the token sequence allocation safe with one `findOneAndUpdate` + `$inc` — no multi-document transactions needed, which also keeps local/standalone development simple.

### Socket.io
Queue state is inherently push-based: when staff call the next token, dozens of customers' positions change at once. Polling would be wasteful and laggy. Socket.io provides rooms (the natural fit for per-user/per-service/per-counter/per-role audiences), automatic reconnection, and a fallback transport. The same HttpOnly cookie authenticates the handshake, so there is no second token system to secure.

### JWT in HttpOnly cookie + bcryptjs
Storing the JWT in an HttpOnly cookie keeps it unreadable by JavaScript (XSS cannot exfiltrate the session), unlike localStorage. bcrypt hashes passwords with a per-password salt. Authorization re-reads the role from the database on each request, so deactivating an account or changing a role takes effect immediately and a tampered role claim is worthless.

### qrcode + html5-qrcode
QR generation happens on the server (`qrcode`) so the HMAC secret never reaches the browser; the owner receives a ready-to-display PNG data URL. Scanning (`html5-qrcode`) runs on the staff device camera, lazy-loaded so customers never download it, with manual paste as a fallback.

### Nodemailer (optional, off by default)
Email is a nice-to-have channel, not a dependency: in-app notifications are the reliable path. Nodemailer keeps SMTP provider-agnostic, and the feature ships disabled (`EMAIL_ENABLED=false`) with timeouts and fire-and-forget semantics so a bad SMTP config can never hang or break queue operations.

### Vitest + React Testing Library; Node API suites; CDP route sweep
Frontend unit tests cover component behaviour (buttons, inputs, queue progress, XSS escaping). Backend suites run against the real API and a real MongoDB — no mocks — because the riskiest behaviour (atomic sequences, unique indexes, socket room authorization, race conditions) only exists against a real database. The E2E route sweep drives Chrome-for-Testing over the DevTools Protocol across anonymous/user/staff/admin sessions at three viewport widths. Total: **485 automated tests passing** (311 API + 47 security + 22 lifecycle + 14 unit + 91 route sweep).

## Architecture decisions

### Layered backend: routes → controllers → services → models
Routes declare access (auth/role middleware, validators); controllers translate HTTP to service calls; services hold business logic (queue engine, sequence allocation, QR, notifications, analytics, settings enforcement); Mongoose models own schemas and indexes. This keeps the queue rules testable and prevents controllers from growing into business logic.

### Database-enforced invariants
Wherever a rule must hold under concurrency, it is enforced by an index, not just application checks: unique token sequence/number per service-day, one active token per user/service/day, one counter per staff member, unique notification dedupe key, unique service/counter codes and user email. Application code handles the friendly error; the database guarantees correctness. All 8 models sync indexes at startup.

### Atomic sequence instead of transactions or locks
Token numbers come from `QueueSequence.findOneAndUpdate({ service, queueDate }, { $inc: { lastSequence: 1 } }, { upsert: true, returnDocument: "after" })`. Single-document updates are atomic in MongoDB, so simultaneous joins each get a distinct number. The one race — two upserts inserting the sequence document simultaneously — surfaces as a duplicate-key error and is retried (up to 3 attempts). Verified with 10 simultaneous joins producing unique, contiguous sequences.

### Computed live numbers, refreshed snapshots
Position/people-ahead/wait are computed from indexed counts at read time (always correct), while stored `position`/`estimatedWaitingTime` snapshots are refreshed after mutations for list views. Wait estimates use people ahead × effective average: recent actual average when ≥3 tokens completed today, else the configured average, with a 30-second cache invalidated on completion and the basis disclosed in the payload.

### Emit-after-commit real-time
Socket events are emitted only after the database operation succeeds, so clients never see state that failed to persist. Rooms are joined server-side from the verified session; client-requested joins are authorized against the database. Shared-room payloads strip private identifiers. On reconnect, clients refetch over REST — sockets provide liveness, REST provides truth.

### Daily scoping with `queueDate`
Every token, sequence, and daily stat is scoped by `queueDate` (YYYY-MM-DD in `Asia/Kolkata`, configurable via `QUEUE_TIMEZONE`). Token numbers reset daily, yesterday's QR codes expire naturally, and history is preserved for analytics — no nightly cleanup job required.

### QR codes that survive a database leak
The QR code value is `HMAC-SHA256(secret, "queueless-qr:<tokenId>:<queueDate>")`; only the SHA-256 hash of that value is stored (`select: false`). The owner payload is regenerated on demand, verification uses a timing-safe comparison, and scanning records check-in proof without mutating queue status.

### Security in depth, honest states
SameSite cookie + single-origin credentialed CORS + Origin/Referer check for CSRF; login and QR rate limits; security headers; 100 KB body limits; centralized safe errors. The health endpoint reports the real database state, estimates disclose their basis, and unimplemented features (password reset) say so honestly instead of faking success.

### Deployment shape
Prepared configuration (Phase 10): **Vercel** serves the static SPA with a rewrite rule; **Render** runs the Express/Socket.io API with `/api/health` health checks (`render.yaml` blueprint, secrets entered in the dashboard with `sync: false`); **MongoDB Atlas** hosts the database. Cross-site cookies (`COOKIE_SAMESITE=none` + `Secure`) and single-origin CORS match the split hosting. Known scaling step: multi-instance deployment needs Redis for rate-limit storage and the Socket.io adapter with sticky sessions.
