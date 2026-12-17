# QueueLess — Interview Preparation

QueueLess is a full-stack Smart Virtual Queue Management System by Aftab Alam (React 19 + Vite + Tailwind CSS v4; Node.js/Express 5 + MongoDB/Mongoose; Socket.io). Phases 1–9 complete; 485 automated tests pass. This document is written so every claim can be defended from the code.

## Project introduction — 30 seconds

> "QueueLess is a full-stack virtual queue management system I built with React, Express, MongoDB, and Socket.io. Instead of standing in a physical line, customers join a service queue remotely, get a daily token like A-001 with a secure QR code, and track their live position and estimated wait in real time. Staff call the next token from a counter console — the backend selects it, so ordering is fair — and verify customers by scanning their QR code. Admins manage services, counters, and staff, and get analytics like peak hours and average wait. The interesting engineering is concurrency-safe token allocation, authorized real-time rooms, and QR codes that stay safe even if the database leaks. It's covered by 485 automated tests."

## Project introduction — 2 minutes

> "QueueLess replaces physical waiting lines at places like college offices, clinics, or service counters. The problem is that people stand in line with no idea how long the wait is, staff call tokens manually with no records, and managers have no data for staffing decisions.
>
> There are three roles. Customers register, see live services with waiting counts and estimated waits before joining, join with one click, and receive an atomic daily token — A-001, A-002 — with a QR code. Their position, people ahead, and estimated wait update in real time over Socket.io, and they get persistent notifications when they're called. Staff see only their assigned counter; when they press 'call next', the backend picks the lowest waiting token, so nobody can jump the queue from the client. On arrival, staff scan the customer's QR code to verify the token — scanning records check-in but never completes the token. Admins manage services, counters, staff assignments, announcements, and system settings like maintenance mode, and they get analytics: peak hours, average wait, per-service and per-counter performance, computed with MongoDB aggregations.
>
> Technically, the parts I'd highlight: token numbers are allocated with a single atomic `$inc` upsert so simultaneous joins never collide, backed by unique indexes; authentication is a JWT in an HttpOnly cookie with the role re-read from the database on every request; Socket.io rooms are authorized server-side against the database, so a user can't subscribe to someone else's updates; and the QR code is an HMAC whose hash only is stored, so a database leak doesn't reveal scannable codes. Wait estimates adapt — after three completions today they use the recent actual average service time instead of the configured one.
>
> I built it in nine phases, ending with a QA phase: 485 automated tests pass, including security tests, lifecycle scenarios like ten simultaneous joins, and an end-to-end route sweep across all four session types. Deployment is prepared for Vercel, Render, and MongoDB Atlas."

## The problem

Physical queues waste time and produce no data: customers don't know the wait or whether a counter is open, crowds build up, staff manage tokens manually with no reliable record, paper tokens can be lost or forged, and managers can't see peak hours or actual service times to plan staffing.

## Why I built it

It's a problem everyone has experienced, and it exercises the full stack in a realistic way: authentication with roles, a stateful domain with strict ordering rules, real concurrency concerns (many people joining/calling at once), real-time updates, and analytics. Unlike a CRUD demo, correctness here is visible — if two customers get token A-005, or a position doesn't update, the product is broken. That forced database-level guarantees and serious testing, which is exactly the engineering I wanted to demonstrate.

## Why this stack

- **React + Vite + Tailwind v4:** three role experiences sharing components; fast dev loop; route-level code-splitting so customers don't download admin/chart/QR-scanner code.
- **Node + Express 5:** one language end-to-end; event-driven I/O suits many idle socket connections plus database work; middleware model fits auth/roles/validation/security headers cleanly.
- **MongoDB + Mongoose:** document-shaped domain; the access patterns are known, so compound/partial unique indexes enforce the invariants; single-document atomicity makes sequence allocation safe without transactions; aggregation pipelines power analytics.
- **Socket.io:** queue state is push-based — one staff action changes many customers' positions. Rooms map naturally to user/service/counter/role audiences, with reconnection built in.
- **JWT in HttpOnly cookie:** session token unreadable by JavaScript (XSS-safe), same cookie authenticates REST and the socket handshake — one auth system, not two.

## Architecture explanation

```text
React SPA (Vercel) ──REST (Axios, credentialed)──▶ Express API (Render) ──Mongoose──▶ MongoDB Atlas
                   ◀─Socket.io (cookie auth)─────  routes → controllers → services → models
```

- **Frontend:** React Router with layout shells per role; context providers for auth, socket, notifications, settings, theme, toasts; service modules per API area; lazy-loaded admin/staff/analytics/QR routes.
- **Backend layers:** routes declare auth/role/validation; controllers translate HTTP; services hold business logic (queue engine, sequence allocation, QR, notifications, analytics, settings); models own schemas and indexes. Socket modules handle handshake auth, room authorization, and event emission.
- **Request flow example (join):** auth middleware verifies cookie JWT and loads the user from DB → role check → validator → queue service checks settings (maintenance/joining → 503), service active, active counter exists → atomic sequence allocation → token created (unique indexes as final guard) → QR hash issued → positions refreshed → notification created (deduped) → socket events emitted to user/service/admins/public rooms → response with token + QR.
- **Key principle — emit after commit:** socket events fire only after the database write succeeds; REST is the source of truth, sockets provide liveness, and reconnect triggers a REST refetch.

## JWT authentication

- On register/login, the server signs a JWT `{ sub: userId, role }` with `JWT_SECRET`, expiring in 1 day (7 days with "remember me"), and sets it as an **HttpOnly cookie** — never localStorage, so XSS can't read it. `Secure` in production; `SameSite=Lax` by default, `None`+`Secure` for cross-site hosting (Vercel ↔ Render).
- Passwords are bcrypt-hashed and `select: false`; hashes are never returned.
- The auth middleware reads only the cookie, verifies the signature/expiry, then **loads the user from MongoDB and uses the database role** — so a forged `role: "admin"` claim, a deactivated account, or a role change takes effect immediately. (This is explicitly tested.)
- Public registration forces `role: "user"` and ignores any role in the body; profile updates reject role/email/password changes; only admins create staff accounts.
- CSRF defence in depth: SameSite cookie + credentialed CORS restricted to the frontend origin + Origin/Referer check on state-changing requests. Login is rate-limited per IP + email.
- Socket.io handshake runs the same cookie verification; unauthenticated sockets are rejected.

## MongoDB schema

Eight collections (Mongoose models), all with timestamps; indexes synced at startup.

| Collection | Key fields | Important indexes |
|---|---|---|
| **User** | `fullName`, `email` (unique, lowercase), `password` (bcrypt, `select:false`), `role` (`user`/`admin`/`staff`), `avatar`, `isActive` | Unique `email` |
| **Service** | `name`, `description`, `serviceCode` (unique, e.g. ADM), `tokenPrefix` (1–3 letters), `averageServiceTime` (configured minutes), `isActive`, `createdBy` | Unique `serviceCode` |
| **Counter** | `name`, `counterCode` (unique), `service` (ref), `assignedStaff` (ref, nullable), `status` (`active`/`inactive`/`paused`), `currentToken` (ref) | Unique `counterCode`; index on `service`; **partial unique** on `assignedStaff` (one counter per staff) |
| **Token** | `tokenNumber` (A-001), `tokenPrefix`, `sequenceNumber`, `user`, `service`, `counter`, `queueDate` (YYYY-MM-DD), `status` (`waiting`/`serving`/`completed`/`cancelled`/`skipped`), `position`, `estimatedWaitingTime`, `initialPeopleAhead/Position`, `qrTokenHash` (`select:false`), `qrIssuedAt/VerifiedAt/VerificationCount`, `joinedAt/calledAt/completedAt/cancelledAt/skippedAt` | Unique `(service, queueDate, sequenceNumber)`; unique `(service, queueDate, tokenNumber)`; **partial unique** one active token per `(user, service, queueDate)`; `(service, queueDate, status, sequenceNumber)`; `(user, joinedAt)` |
| **QueueSequence** | `service`, `queueDate`, `lastSequence` | Unique `(service, queueDate)` — one sequence doc per service per day |
| **Notification** | `user`, `title`, `message`, `type` (9 types), `isRead`, `relatedToken`, `relatedAnnouncement`, `dedupeKey` | `(user, createdAt)`, `(user, isRead)`; **unique sparse** `dedupeKey` |
| **Announcement** | `title`, `message`, `audience` (`all`/`service`), `service`, `isActive`, `createdBy`, `recipientCount` | `createdAt` |
| **SystemSettings** | singleton `key`, `appName`, `defaultAverageServiceTime`, `queueJoiningEnabled`, `maintenanceMode`, `notificationPreferences` | Unique `key` |

Design notes: references (not embedding) because tokens/counters/users are queried independently and updated concurrently; lifecycle timestamps on Token make duration/wait analytics a simple aggregation; `queueDate` scoping gives daily reset without deleting history.

## Socket.io design

- **Authentication:** handshake verifies the HttpOnly JWT cookie and loads the user; no cookie → connection rejected.
- **Rooms:** `user:<id>` (private), `service:<id>`, `counter:<id>`, `admins`, `staff`, `queue:public` (counts/token numbers only). Rooms are auto-joined server-side from session + DB state (e.g. a customer joins the service rooms of their active tokens; staff join their counter + service). Client-requested joins via `room:join` are authorized against the database — you cannot join another user's room, the admins room, or a counter you're not assigned to, whatever ids you send.
- **Events:** `queue:joined/position_updated/token_called/token_completed/token_cancelled/token_skipped/status_updated/wait_time_updated`, `counter:*`, `admin:dashboard_updated/queue_updated/counter_updated/service_updated`, `service:status_updated`, `staff:assignment_changed`, `settings:updated`, `notification:new`, `socket:ready`. Payloads carry the serialized token/queue summary; shared-room payloads strip private identifiers.
- **Consistency:** events emit only after DB commit; on reconnect the client refetches via REST, so missed events self-heal. A Live indicator reflects connection state honestly.

## Queue position calculation

For a waiting token in a service on a given `queueDate`:

- `waitingAhead` = count of tokens with same service + date, status `waiting`, and `sequenceNumber` lower than mine (indexed count).
- `servingCount` = count of tokens currently `serving` in that service today.
- **Position** = `waitingAhead + 1` (1 means next to be called).
- **People ahead** = `waitingAhead + servingCount`.
- **Estimated wait** = `peopleAhead × effectiveAverageServiceTime`, rounded to whole minutes; 0 when nobody is ahead or when serving.
- **Effective average:** if ≥3 tokens of the service completed today, use the recent actual average of `completedAt − calledAt` (aggregation, 30-second cache invalidated on completion); otherwise the service's configured `averageServiceTime`. The API returns the basis (`recent actual` vs `configured average`) and sample size so the UI never presents an estimate as exact.
- Numbers are computed live at read time; stored snapshots are refreshed after each mutation for list views. Progress percent is derived from initial vs current people-ahead, clamped so waiting never shows 100%.

## Concurrent token generation

The naive approach — read max sequence, add 1, save — races: two simultaneous joins read the same max and both create A-005. QueueLess instead keeps a `QueueSequence` document per service per day and allocates with one atomic operation:

```js
QueueSequence.findOneAndUpdate(
  { service: serviceId, queueDate },
  { $inc: { lastSequence: 1 } },
  { upsert: true, returnDocument: "after", setDefaultsOnInsert: true }
);
```

Single-document updates are atomic in MongoDB, so each caller gets a distinct `lastSequence` with no locks or multi-document transactions (which also keeps standalone local MongoDB working). The one remaining race — two upserts inserting the sequence document at the same instant — makes the loser throw duplicate-key (11000); allocation retries up to 3 times, by which time the document exists. Unique indexes on `(service, queueDate, sequenceNumber)` and `(service, queueDate, tokenNumber)` are the final safeguard, and the partial unique index stops one user holding two active tokens. Verified by a lifecycle test: 10 simultaneous joins → unique, contiguous sequences; simultaneous conflicting staff calls → exactly one wins.

## QR security

- **Code derivation:** `code = HMAC-SHA256(QR_SECRET || JWT_SECRET, "queueless-qr:<tokenId>:<queueDate>")` (base64url), computed only on the server. The QR payload is just `{ app, v, tokenId, code }` — no JWT, email, or password.
- **Hash-only storage:** only `SHA-256(code)` is stored on the token (`qrTokenHash`, `select: false`). A database leak reveals hashes that cannot be turned back into scannable codes; the owner payload is regenerated on demand instead of storing the raw code anywhere.
- **Verification:** staff/admin only, rate-limited, timing-safe hash comparison (`crypto.timingSafeEqual`). Staff may verify only their assigned counter's service; admins any service. Previous-day codes → 410 expired; cancelled/skipped/completed → 409.
- **Scan ≠ serve:** verification records `qrVerifiedAt` and increments a count as check-in proof; it never changes queue status, so a scanned-but-not-served customer keeps their place, and re-scanning is harmless and visible (`alreadyVerified`).

## Major challenges and solutions

1. **Duplicate tokens under simultaneous joins.** Solved with atomic `$inc` upsert + duplicate-key retry + unique indexes (above), proven by concurrency tests rather than assumed.
2. **Real-time updates without leaking private data.** Rooms authorized server-side against the DB; shared payloads strip user identifiers; `queue:public` carries only counts/token numbers. Socket tests attempt cross-user/admin room joins and assert rejection.
3. **Stale UI after disconnects.** Emit-after-commit plus REST refetch on reconnect; the client treats REST as truth and sockets as liveness, with an honest Live indicator.
4. **Wait estimates that lie.** Configured averages drift from reality, so estimates switch to the recent actual average after 3 completions, disclose their basis, and never show as exact times.
5. **Privilege escalation paths.** Registration role injection, profile role change, forged JWT role claim, cross-user token/notification access — each is blocked server-side and covered by the 47-test security suite (plus NoSQL injection, XSS-as-inert-text, CORS/CSRF, oversized/malformed bodies, response leakage scan).
6. **Duplicate notifications from retries/duplicate emissions.** Unique sparse `dedupeKey` per recipient per event makes notification creation idempotent.
7. **Settings that exist but do nothing.** Maintenance mode and joining toggle are enforced in the join path (503), default average feeds new services, and changes broadcast live — verified in admin tests.
8. **QA findings (Phase 9, 10 bugs fixed):** missing security headers, unbounded request bodies, indexes not synced for 3 of 8 models on fresh databases, no graceful shutdown, SMTP without timeouts, external Google Fonts breaking offline use (now self-hosted Inter), tablet header overlap, and admin/staff code bloating the customer bundle (now lazy-loaded).

## Future improvements

- **Password reset / change password** — token-based reset flow (currently an honest notice page, no fake email).
- **Redis for scale-out** — shared rate-limit store and Socket.io adapter + sticky sessions for multi-instance deployment.
- **Email reliability** — retry queue instead of fire-and-forget if email becomes a critical channel; SMS/WhatsApp notifications for customers without the app open.
- **Appointments + walk-ins** — scheduled slots merged fairly with the live queue; multi-branch/organization support with per-branch admins.
- **Smarter estimates** — per-counter/per-hour actual averages, confidence ranges instead of a single number.
- **PWA / push notifications**, offline token view, and a public display-board mode for waiting areas.
- **Hardening before public launch** — `npm audit` in an unrestricted environment, physical-device camera QR test over HTTPS, refresh-token rotation, audit log for admin actions.

## 25 technical interview Q&A

**1. How do you prevent two customers getting the same token number?**
Atomic allocation: `findOneAndUpdate` with `$inc` and `upsert` on a per-service-per-day `QueueSequence` document. Single-document updates are atomic in MongoDB, so concurrent joins get distinct numbers. Duplicate-key on the insert race is retried, and unique indexes on `(service, queueDate, sequenceNumber/tokenNumber)` are the final guarantee. Tested with 10 simultaneous joins.

**2. Why JWT in a cookie instead of localStorage?**
localStorage is readable by any JavaScript on the page, so one XSS bug steals the session. An HttpOnly cookie is invisible to JS. The trade-off is CSRF, which I mitigate with SameSite, single-origin credentialed CORS, and an Origin/Referer check on state-changing requests.

**3. The JWT contains the role — what if a user tampers with it?**
Tampering breaks the signature, so verification fails. Even a validly signed token with a wrong role claim doesn't help: authorization re-reads the user and role from MongoDB on every request. Both cases are in the security test suite.

**4. How does role-based access control work?**
Three roles — `user`, `staff`, `admin`. Middleware chain: authenticate (cookie → DB user) → `authorizeRoles(...)` per route → service-level ownership checks (e.g. staff only their counter's service, users only their own tokens/notifications). Frontend guards are UX only. Public registration forces `user`; only admins create staff.

**5. How are Socket.io rooms secured?**
The handshake authenticates the same cookie. Rooms are auto-joined server-side from session + DB state, and any client-requested `room:join` is checked against the database — own user room only, admins room for admins only, counter room only for assigned staff, service room only with an active token (or assigned counter). Sending someone else's id gets rejected.

**6. What happens if a customer's connection drops when they're called?**
The notification is persisted in MongoDB (dedupe-keyed), so it survives disconnects. On reconnect the client refetches token state over REST and shows the current status; sockets are for liveness, REST is the source of truth.

**7. How is queue position calculated?**
Position = waiting tokens in the same service/day with a lower sequence number, + 1. People ahead adds currently-serving tokens. Both are indexed `countDocuments` queries, computed live at read time.

**8. How is the estimated waiting time calculated, and how accurate is it?**
People ahead × effective average service time. After ≥3 completions today, the average is the recent actual called→completed duration from an aggregation (30s cache, invalidated on completion); before that, the configured average. The API discloses the basis so the UI presents it as an estimate, not a promise.

**9. Why MongoDB over SQL for this?**
The domain is document-shaped, access patterns are known so indexes enforce the invariants (including partial unique indexes SQL would need filtered indexes for), single-document atomicity solves sequence allocation without transactions, and aggregations handle analytics. A relational design would also work; the deciding factors were atomic `$inc`, partial unique indexes, and aggregation ergonomics.

**10. What indexes did you create and why?**
Unique email/serviceCode/counterCode for identity; unique `(service, queueDate, sequenceNumber)` and `(service, queueDate, tokenNumber)` against duplicates; partial unique one-active-token and one-counter-per-staff; unique sparse notification `dedupeKey`; compound `(service, queueDate, status, sequenceNumber)` for position/next-token queries; `(user, createdAt)` for notification/history lists. All synced at startup.

**11. How does the QR code work securely?**
The code is an HMAC-SHA256 of token id + queue date under a server secret; only its SHA-256 hash is stored (`select:false`). Verification is staff/admin-only, service-scoped, rate-limited, and timing-safe. Scanning records check-in proof without changing status; old-day codes expire (410), finished tokens are rejected (409). A DB leak yields only hashes.

**12. Why doesn't scanning complete the token?**
Verification and service are different events: a customer may check in while still waiting. Completing on scan would let a scan remove someone from the queue before service and would make re-scans destructive. Staff explicitly complete after serving.

**13. How do you stop a user joining the same queue twice?**
A partial unique index on `(user, service, queueDate)` where status is `waiting`/`serving`. Application checks give a friendly 409, but the index guarantees it even under races. After completing/cancelling, joining again the same day is allowed.

**14. How does "call next" stay fair?**
The client sends no token choice; the backend selects the lowest waiting sequence for the counter's service and transitions it to `serving` with the counter assigned. Concurrent conflicting calls resolve to exactly one winner (lifecycle-tested), and one counter serves one token at a time.

**15. What if no counter is open for a service?**
Joining requires an active counter; otherwise the service shows as closed and join is rejected. Pausing the last active counter blocks new joins while existing tokens keep their places. Maintenance mode / joining-disabled in settings return 503.

**16. How do token numbers reset daily?**
Everything is scoped by `queueDate` (YYYY-MM-DD in `Asia/Kolkata`). A new day means a new `QueueSequence` document starting at 0, so numbering restarts at A-001 while history remains for analytics. No cleanup job needed.

**17. How do notifications avoid duplicates?**
Each notification carries a `dedupeKey` (recipient + event identity) with a unique sparse index; creating the same notification twice violates the index and is treated as already-sent. Announcements create one deduped notification per recipient.

**18. How is analytics computed?**
MongoDB aggregation pipelines over Token: `$group` by status/date/service/counter, `$hour` with `Asia/Kolkata` timezone for peak hours, averages of `calledAt−joinedAt` (wait) and `completedAt−calledAt` (service duration), over a validated date range. Charts are Recharts, lazy-loaded.

**19. What security testing did you do?**
A 47-test security suite against the real API: cookie flags, security headers, expired/tampered/forged-role JWTs, 401 matrix on protected routes, NoSQL injection, XSS stored as inert text, malformed JSON (400), oversized body (413), CORS/CSRF origin blocking, role escalation via register/profile/staff-create/settings, cross-user access, QR rate limit, and a leakage scan (no password hash, stack trace, or secret in any response).

**20. How did you test concurrency and real-time behaviour?**
Lifecycle scenarios: sequential joins/positions, call/complete/cancel/skip recalculation, 10 simultaneous joins → unique contiguous sequences, simultaneous conflicting staff calls → one winner. Socket suite (54 tests) covers handshake auth, room authorization, and event delivery per role. Backend suites use a real MongoDB, no mocks.

**21. How does the frontend stay in sync without polling?**
Socket events update token/queue/notification state in context; pages also refetch on reconnect and on mount. A Live indicator shows connection state. (An earlier 15-second polling approach was replaced by sockets in Phase 6.)

**22. What happens when email fails?**
Nothing breaks: email is off by default, and when enabled it's fire-and-forget with SMTP connection/greeting/socket timeouts. Failures are logged; the persistent in-app notification is the reliable channel. Tested with an invalid SMTP config failing gracefully.

**23. How would you scale this to multiple server instances?**
Move rate limiters to a Redis store, add the Socket.io Redis adapter with sticky sessions so rooms work across instances, and keep MongoDB as the shared truth (indexes/atomic ops already instance-safe). Atlas scaling and read replicas come after that.

**24. What were the hardest bugs?**
Phase 9 QA found 10: indexes for 3 models weren't synced on fresh DBs (dedupe guarantee missing), no security headers/body limits, SMTP could hang forever, external fonts broke offline rendering, and admin code bloated the customer bundle. Each fix is documented with verification in `BUG_REPORT.md`.

**25. What are the honest limitations today?**
Password reset isn't implemented (honest notice, no fake flow); camera QR scanning needs a physical-device HTTPS test (manual paste is fully tested); rate limiting/Socket.io are single-instance pending Redis; `npm audit` still needs an unrestricted-network run before deployment; deployment config (Vercel/Render/Atlas) is prepared but the production launch checklist — secrets, demo-account rotation, audit — comes first.
