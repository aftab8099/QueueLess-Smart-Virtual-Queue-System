# QueueLess API Documentation

Complete reference for the QueueLess REST API — **59 endpoints**, all
implemented and covered by the automated test suites (see
[TESTING.md](TESTING.md) and the verification inventory in
[API_TESTING.md](API_TESTING.md)).

## Conventions

- **Base URL:** `/api` — locally `http://localhost:5000/api`.
- **Authentication:** HttpOnly JWT cookie (`queueless_token` by default),
  set by `POST /auth/register` and `POST /auth/login`. Send cookies with
  every request (`credentials: "include"` / Axios `withCredentials`).
  There is no `Authorization` header.
- **Roles:** `user` (customer), `staff`, `admin`. "Any role" means any
  signed-in account. Authorization is enforced on the server; ownership
  and counter-assignment rules are checked against the database.
- **Success shape:** `{ "success": true, "message": "…", "data": { … } }`.
  Auth/profile endpoints return `{ "success": true, "message": "…",
  "user": { … } }` instead (`GET /auth/me` and `GET /users/profile` omit
  `message`; `POST /auth/logout` returns only `success` + `message`).
  `GET /health` returns `success`, `message`, `timestamp`, `database`.
- **Error shape:** `{ "success": false, "message": "…", "errors": [ … ] }`
  (`errors` lists field-level validation details when applicable; some
  errors also carry a `data` field, e.g. duplicate join returns the
  existing token).
- **Common status codes:** `200` OK, `201` created, `400` validation /
  invalid input, `401` unauthenticated or expired session, `403`
  forbidden (wrong role, not owner, not assigned counter, disallowed
  origin), `404` not found (including another user's notification),
  `409` conflict (duplicate, wrong token/counter state, race loser),
  `410` expired QR code, `413` body over 100 KB, `429` rate limited
  (login, QR verify), `503` queue joining disabled / maintenance mode.
- **Pagination:** list endpoints accept `page` (default 1) and `limit`
  (default 20, max 100) and return
  `pagination: { page, limit, total, totalPages }`.
- **IDs** are MongoDB ObjectId strings. Invalid id formats return `400`
  (or `404` where noted); unknown ids return `404`.
- Passwords must be 8–128 characters with at least one letter and one
  number. Password hashes, secrets, and stack traces never appear in
  responses.

### Shared object shapes (abbreviated in examples below)

```jsonc
// user
{ "id": "…", "fullName": "Aftab Alam", "email": "user@example.com",
  "role": "user", "avatar": "", "isActive": true,
  "createdAt": "…", "updatedAt": "…" }

// service
{ "id": "…", "name": "Admission Office", "description": "…",
  "serviceCode": "ADM", "tokenPrefix": "A", "averageServiceTime": 10,
  "isActive": true, "createdBy": "…", "createdAt": "…", "updatedAt": "…" }
// In GET /services each service also carries a live "queue" summary
// (waiting/serving counts, now-serving token numbers, isOpen, estimate).

// counter
{ "id": "…", "name": "Counter 1", "counterCode": "C1", "status": "active",
  "service": { "id": "…", "name": "Admission Office", "serviceCode": "ADM" },
  "assignedStaff": null,           // staff summary for staff/admin viewers;
                                   // email included for admins only;
                                   // always null for role "user"
  "waitingCount": 3, "isMine": false, "currentTokenNumber": "A-001",
  "createdAt": "…", "updatedAt": "…" }

// token
{ "id": "…", "tokenNumber": "A-001", "tokenPrefix": "A", "sequenceNumber": 1,
  "status": "waiting",             // waiting|serving|completed|cancelled|skipped
  "queueDate": "2026-12-18", "position": 1, "peopleAhead": 0,
  "estimatedWaitingTime": 0, "isEstimate": true,
  "estimateBasis": "configured average", "effectiveAverageServiceTime": 10,
  "initialPeopleAhead": 0, "initialPosition": 1, "progressPercent": 100,
  "nowServing": ["A-000"],
  "service": { "id": "…", "name": "Admission Office", "serviceCode": "ADM",
               "averageServiceTime": 10 },
  "counter": null,                 // or { id, name, counterCode, status }
  "userId": "…", "joinedAt": "…", "calledAt": null, "completedAt": null,
  "cancelledAt": null, "skippedAt": null, "createdAt": "…", "updatedAt": "…" }
// Owner-only responses (join, my-token, own token) also include:
// "qr": { "payload": "{\"app\":\"QueueLess\",\"v\":1,\"tokenId\":\"…\",\"code\":\"…\"}",
//         "imageDataUrl": "data:image/png;base64,…", "issuedAt": "…" }

// notification
{ "id": "…", "title": "…", "message": "…", "type": "token_called",
  "isRead": false, "relatedToken": "…", "relatedAnnouncement": null,
  "createdAt": "…", "updatedAt": "…" }
```

---

## 1. Health & Settings (2)

| Method & URL | Role | Body / Query | Success response example | Common errors |
|---|---|---|---|---|
| `GET /api/health` | Public | — | `200 { "success": true, "message": "QueueLess API is running", "timestamp": "…", "database": "connected" }` (`database`: `connected` / `disconnected` / `not_configured`) | — |
| `GET /api/settings/public` | Public | — | `200 { "success": true, "message": "Public settings fetched successfully", "data": { "settings": { "appName": "QueueLess", "queueJoiningEnabled": true, "maintenanceMode": false } } }` | — |

## 2. Auth & Users (8)

| Method & URL | Role | Body / Query | Success response example | Common errors |
|---|---|---|---|---|
| `POST /api/auth/register` | Public (role forced to `user`; any `role` in body ignored) | `{ "fullName": "…", "email": "…", "password": "…" }` — name 3–80 chars | `201 { "success": true, "message": "Account created successfully.", "user": { …user } }` + sets auth cookie | `400` validation, `409` email already registered |
| `POST /api/auth/login` | Public, rate-limited (10 / IP+email / 15 min) | `{ "email": "…", "password": "…", "rememberMe": false }` (`rememberMe` optional; `true` = 7-day session) | `200 { "success": true, "message": "Logged in successfully.", "user": { …user } }` + sets auth cookie | `400` validation, `401` invalid email or password (generic), `403` account deactivated, `429` too many attempts |
| `POST /api/auth/logout` | Public (clears cookie if present) | — | `200 { "success": true, "message": "Logged out successfully." }` | — |
| `GET /api/auth/me` | Any role | — | `200 { "success": true, "user": { …user } }` | `401` missing/expired session or deactivated account |
| `GET /api/users/profile` | Any role (own profile) | — | `200 { "success": true, "user": { …user } }` | `401` |
| `PATCH /api/users/profile` | Any role (own profile) | `{ "fullName": "…", "avatar": "https://…", "notificationPreferences": { "emailNotifications": true, "positionUpdateNotifications": true, "announcementNotifications": true } }` — all optional; preference toggles must be booleans (defaults on, honoured by email/position-milestone/announcement delivery); `role`, `isActive`, `email`, `password` are rejected | `200 { "success": true, "message": "Profile updated successfully.", "user": { …user } }` | `400` forbidden field or validation, `401` |
| `PATCH /api/users/change-password` | Any role (own account), rate-limited (10 / account+IP / 15 min) | `{ "currentPassword": "…", "newPassword": "…", "confirmPassword": "…" }` — confirm optional (checked when sent); new password uses registration rules (8–128 chars, letter + number) and must differ from current | `200 { "success": true, "message": "Password changed successfully.", "user": { …user } }` — hash never returned; current session stays valid | `400` validation / same password / confirm mismatch, `401` current password incorrect (generic) or no session, `429` too many attempts |
| `GET /api/users/admin-test` | `admin` | — | `200 { "success": true, "message": "Admin access verified.", "user": { …user } }` | `401`, `403` non-admin |
| `GET /api/users/staff-test` | `staff` (admins do not pass) | — | `200 { "success": true, "message": "Staff access verified.", "user": { …user } }` | `401`, `403` non-staff |

## 3. Services (5)

| Method & URL | Role | Body / Query | Success response example | Common errors |
|---|---|---|---|---|
| `GET /api/services` | Public (active only). `?includeInactive=true` requires admin | Query: `includeInactive` (optional) | `200 { "success": true, "message": "Services fetched successfully", "data": { "services": [ { …service, "queue": { …live summary } } ] } }` | `401` inactive requested without login, `403` inactive requested by non-admin |
| `GET /api/services/:id` | Public (inactive service visible to admin only) | — | `200 { "success": true, "message": "Service fetched successfully", "data": { "service": { …service } } }` | `400` invalid id, `404` not found / inactive for non-admin |
| `POST /api/services` | `admin` | `{ "name": "…", "serviceCode": "ADM", "description": "…", "tokenPrefix": "A", "averageServiceTime": 10, "isActive": true }` — `name` + `serviceCode` (2–10 alphanumerics) required; `tokenPrefix` 1–3 letters; `averageServiceTime` 1–240 (defaults to system setting); rest optional | `201 { "success": true, "message": "Service created successfully", "data": { "service": { …service } } }` | `400` validation, `401`, `403`, `409` duplicate `serviceCode` |
| `PATCH /api/services/:id` | `admin` | Any subset of the create fields | `200 { "success": true, "message": "Service updated successfully", "data": { "service": { …service } } }` | `400`, `401`, `403`, `404`, `409` duplicate `serviceCode` |
| `DELETE /api/services/:id` | `admin` | — | `200 { "success": true, "message": "Service deleted successfully", "data": { "service": { …service }, "deactivated": false } }` — if counters/tokens exist it deactivates instead (`"deactivated": true`, explanatory message) | `400` invalid id, `401`, `403`, `404` |

## 4. Counters (7)

All counter endpoints require login. Role `user` receives a summary with
`assignedStaff: null`; staff see staff names; only admins see staff email.

| Method & URL | Role | Body / Query | Success response example | Common errors |
|---|---|---|---|---|
| `GET /api/counters` | Any role | Query: `serviceId`, `search`, `status` (`active`/`inactive`/`paused`), `page`, `limit` | `200 { "success": true, "message": "Counters fetched successfully", "data": { "counters": [ { …counter } ], "pagination": { … } } }` | `400` invalid filter/id, `401` |
| `GET /api/counters/:id` | Any role | — | `200 { "success": true, "message": "Counter fetched successfully", "data": { "counter": { …counter } } }` | `400` invalid id, `401`, `404` |
| `POST /api/counters` | `admin` | `{ "name": "Counter 1", "counterCode": "C1", "serviceId": "…", "assignedStaffId": "…" }` — first three required (`counterCode` 1–10 alphanumerics); `assignedStaffId` optional/nullable | `201 { "success": true, "message": "Counter created successfully", "data": { "counter": { …counter } } }` | `400` validation / assignee not staff, `401`, `403`, `404` service or staff not found, `409` duplicate code, inactive staff, or staff already assigned elsewhere |
| `PATCH /api/counters/:id` | `admin` | Any subset of `{ "name", "counterCode", "serviceId", "assignedStaffId" }` | `200 { "success": true, "message": "Counter updated successfully", "data": { "counter": { …counter } } }` | `400`, `401`, `403`, `404`, `409` duplicate code / assignment conflict |
| `PATCH /api/counters/:id/assign-staff` | `admin` | `{ "staffId": "…" }` — `null`/omitted unassigns | `200 { "success": true, "message": "Staff member assigned to counter successfully", "data": { "counter": { …counter } } }` (message reflects assign vs unassign) | `400` assignee not staff, `401`, `403`, `404` counter/staff, `409` inactive or already-assigned staff |
| `PATCH /api/counters/:id/status` | `admin` or assigned `staff` | `{ "status": "active" }` — `active` / `inactive` / `paused` | `200 { "success": true, "message": "Counter is now active", "data": { "counter": { …counter } } }` | `400` invalid status/transition, `401`, `403` not assigned staff, `404`, `409` already in that status / changed concurrently |
| `DELETE /api/counters/:id` | `admin` | — | `200 { "success": true, "message": "Counter deleted successfully", "data": { "counter": { …counter }, "deactivated": false } }` — with token history it deactivates + unassigns instead (`"deactivated": true`) | `400` invalid id, `401`, `403`, `404` |

## 5. Queue (15)

All queue endpoints require login. Token numbers reset daily per service
in `QUEUE_TIMEZONE`.

| Method & URL | Role | Body / Query | Success response example | Common errors |
|---|---|---|---|---|
| `POST /api/queue/join` | `user` | `{ "serviceId": "…" }` | `201 { "success": true, "message": "Token generated successfully", "data": { "token": { …token, "qr": { … } } } }` | `400` missing/invalid `serviceId`, `401`, `403` non-user role, `404` service, `409` already have an active token today (existing token in `data`), service inactive, or no active counter, `503` joining disabled / maintenance mode |
| `GET /api/queue/my-token` | Any role (own tokens) | Query: `serviceId` (optional filter) | `200 { "success": true, "message": "Active token fetched successfully", "data": { "token": { …token, "qr": { … } }, "activeCount": 1, "activeTokens": [ … ] } }` — no active token: `"token": null, "activeCount": 0` and message `"You have no active token today"` | `400` invalid `serviceId`, `401` |
| `GET /api/queue/my-stats` | `user` | — | `200 { "success": true, "message": "Your queue statistics fetched successfully", "data": { "activeTokens": 1, "waitingTokens": 1, "servingTokens": 0, "completedVisits": 4, "cancelledTokens": 1, "skippedTokens": 0, "totalVisits": 6 } }` | `401`, `403` |
| `GET /api/queue/my-history` | Any role (own tokens) | Query: `status` (`all`/`waiting`/`serving`/`completed`/`cancelled`/`skipped`), `page`, `limit` | `200 { "success": true, "message": "Token history fetched successfully", "data": { "tokens": [ { …token } ], "pagination": { … } } }` | `400` invalid status filter, `401` |
| `GET /api/queue/status/:serviceId` | Any role (no private data) | — | `200 { "success": true, "message": "Queue status fetched successfully", "data": { "queue": { "service": { … }, "queueDate": "…", "isOpen": true, "nowServing": [ { "tokenNumber": "A-001", "counterId": "…" } ], "waitingCount": 3, "nextToken": "A-002", "estimatedWaitingTimeForNewToken": 40, "isEstimate": true, "estimateBasis": "…", "effectiveAverageServiceTime": 10, "pausedCounters": 0, "counters": [ { "id": "…", "name": "Counter 1", "counterCode": "C1", "status": "active", "currentTokenNumber": "A-001" } ] } } }` | `400` invalid id, `401`, `404` service |
| `GET /api/queue/admin-stats` | `admin` | — | `200 { "success": true, "message": "Admin dashboard statistics fetched successfully", "data": { "stats": { …same stats object as GET /admin/dashboard/stats } } }` | `401`, `403` |
| `GET /api/queue/counter-queue` | `staff` (own counter) or `admin` with `?counterId=` | Query: `counterId` (required for admin; staff must not send another counter's id) | `200 { "success": true, "message": "Counter queue fetched successfully", "data": { "counter": { …counter }, "service": { … }, "queueDate": "…", "currentlyServing": { …token, "customerName": "…", "waitingMinutes": 5 }, "nextToken": { … }, "waitingList": [ { …token, "customerName": "…", "waitingMinutes": 2, "position": 1 } ], "waitingCount": 3, "stats": { "waitingCount": 3, "servingCount": 1, "completedToday": 10, "skippedToday": 1 } } }` | `400` admin without `counterId`, `401`, `403` other counter / wrong role, `404` counter, `409` staff not assigned to any counter |
| `PATCH /api/queue/counters/:counterId/pause` | Assigned `staff` or `admin` | — | `200 { "success": true, "message": "Counter paused. Existing waiting tokens are preserved.", "data": { "counter": { …counter } } }` | `400` invalid id/transition, `401`, `403`, `404`, `409` already paused |
| `PATCH /api/queue/counters/:counterId/resume` | Assigned `staff` or `admin` | — | `200 { "success": true, "message": "Counter resumed successfully", "data": { "counter": { …counter } } }` | `400`, `401`, `403`, `404`, `409` already active |
| `POST /api/queue/verify-qr` | `staff` (assigned counter's service) or `admin`; rate-limited | `{ "payload": "{\"app\":\"QueueLess\",\"v\":1,\"tokenId\":\"…\",\"code\":\"…\"}" }` or `{ "tokenId": "…", "code": "…" }` | `200 { "success": true, "message": "QR code verified successfully", "data": { "valid": true, "alreadyVerified": false, "verifiedAt": "…", "verificationCount": 1, "token": { "id": "…", "tokenNumber": "A-001", "status": "waiting", "queueDate": "…", "service": { "id": "…", "name": "…", "serviceCode": "ADM" }, "counter": { … } , "customerName": "…", "position": 1, "peopleAhead": 0, "joinedAt": "…", "calledAt": null } } }` — never changes token status | `400` invalid/forged QR, `401`, `403` unassigned or wrong-service staff, `404` unknown token, `409` token cancelled/skipped/completed, `410` QR from a previous day, `429` too many attempts |
| `GET /api/queue/:tokenId` | Owner (includes `qr`), `admin`, or `staff` assigned to that service | — | `200 { "success": true, "message": "Token fetched successfully", "data": { "token": { …token } } }` | `400` invalid id, `401`, `403` not owner/authorized staff, `404` |
| `PATCH /api/queue/:tokenId/cancel` | Owner (while `waiting`) or `admin` | — | `200 { "success": true, "message": "Token cancelled successfully", "data": { "token": { …token, "status": "cancelled" }, "queue": { …queue status } } }` | `400` invalid id, `401`, `403` not owner, `404`, `409` token not cancellable in its current status / changed concurrently |
| `POST /api/queue/:tokenId/call` | Assigned `staff` or `admin` | `{ "counterId": "…" }` — optional; staff always use their assigned counter, admin may specify (otherwise a free active counter is chosen) | `200 { "success": true, "message": "Token called successfully", "data": { "token": { …token, "status": "serving" }, "queue": { …queue status } } }` | `400` counter serves another service, `401`, `403` not assigned counter, `404` token/counter, `409` token not waiting, counter paused/inactive/already serving, no free counter, or lost a concurrent call race |
| `POST /api/queue/:tokenId/complete` | Assigned `staff` (serving counter) or `admin` | — | `200 { "success": true, "message": "Token completed successfully", "data": { "token": { …token, "status": "completed" }, "queue": { …queue status } } }` | `400` invalid id, `401`, `403`, `404`, `409` token not serving / changed concurrently |
| `POST /api/queue/:tokenId/skip` | Assigned `staff` or `admin` | — | `200 { "success": true, "message": "Token skipped successfully", "data": { "token": { …token, "status": "skipped" }, "queue": { …queue status } } }` | `400` invalid id, `401`, `403`, `404`, `409` token not waiting/serving as applicable / changed concurrently |

## 6. Staff (3)

Staff-only. The assigned counter is always resolved server-side from the
staff account — clients never send a counter id.

| Method & URL | Role | Body / Query | Success response example | Common errors |
|---|---|---|---|---|
| `GET /api/staff/my-counter` | `staff` | — | `200 { "success": true, "message": "Your assigned counter fetched successfully", "data": { "counter": { …counter }, "service": { … }, "queueDate": "…", "currentlyServing": { … } , "nextToken": { … }, "waitingCount": 3, "stats": { "waitingCount": 3, "servingCount": 1, "completedToday": 10, "skippedToday": 1 } } }` | `401`, `403` non-staff, `409` not assigned to any counter |
| `GET /api/staff/my-queue` | `staff` | — | `200 { "success": true, "message": "Your counter queue fetched successfully", "data": { …same data object as GET /queue/counter-queue, including waitingList } }` | `401`, `403`, `409` not assigned |
| `POST /api/staff/call-next` | `staff` | — (backend selects the earliest waiting token) | `200 { "success": true, "message": "Token A-002 called successfully", "data": { "token": { …token, "status": "serving" }, "queue": { …queue status } } }` | `401`, `403`, `409` not assigned, counter paused/inactive, already serving a token, or nobody waiting |

## 7. Notifications (5)

Any signed-in role; only your own notifications are ever visible. Another
user's notification id returns `404`.

| Method & URL | Role | Body / Query | Success response example | Common errors |
|---|---|---|---|---|
| `GET /api/notifications` | Any role (own) | Query: `page`, `limit`, `unreadOnly=true` | `200 { "success": true, "message": "Notifications fetched successfully", "data": { "notifications": [ { …notification } ], "unreadCount": 2, "pagination": { … } } }` | `401` |
| `GET /api/notifications/unread-count` | Any role (own) | — | `200 { "success": true, "message": "Unread count fetched successfully", "data": { "unreadCount": 2 } }` | `401` |
| `PATCH /api/notifications/read-all` | Any role (own) | — | `200 { "success": true, "message": "All notifications marked as read", "data": { "unreadCount": 0 } }` | `401` |
| `PATCH /api/notifications/:id/read` | Any role (own) | — | `200 { "success": true, "message": "Notification marked as read", "data": { "notification": { …notification, "isRead": true }, "unreadCount": 1 } }` | `401`, `404` not found / not yours / invalid id |
| `DELETE /api/notifications/:id` | Any role (own) | — | `200 { "success": true, "message": "Notification deleted successfully", "data": { "unreadCount": 1 } }` | `401`, `404` not found / not yours / invalid id |

Notification `type` values: `queue_joined`, `position_updated`,
`token_called`, `token_completed`, `token_cancelled`, `token_skipped`,
`counter_changed`, `announcement`, `system`. New notifications are also
pushed live over Socket.io as `notification:new`.

## 8. Admin (14)

Admin-only (`401` unauthenticated, `403` wrong role on every endpoint
below, in addition to the errors listed).

Analytics endpoints share query parameters: `from` and `to`
(`YYYY-MM-DD`, default last 7 days including today, maximum range 90 days)
and optional `serviceId` filter. Invalid dates, `from` after `to`, ranges
over 90 days, or an invalid `serviceId` return `400`. All figures are
computed from real token records; averages are `null` when there is no
data.

| Method & URL | Role | Body / Query | Success response example | Common errors |
|---|---|---|---|---|
| `GET /api/admin/dashboard/stats` | `admin` | — | `200 { "success": true, "message": "Admin dashboard statistics fetched successfully", "data": { "stats": { "queueDate": "…", "totalRegisteredUsers": 120, "totalUsers": 130, "totalStaffMembers": 8, "totalAdmins": 2, "activeServices": 4, "totalServices": 4, "waitingTokens": 5, "tokensToday": 42, "trends": { "completedYesterday": 30, "tokensYesterday": 38, "completedChange": 5, "tokensChange": 4 }, "totalWaiting": 5, "currentlyServing": 2, "completedToday": 35, "cancelledToday": 3, "skippedToday": 2, "totalTokensToday": 42, "activeCounters": 4, "totalCounters": 4, "serviceWise": [ { "service": { … }, "isOpen": true, "waiting": 2, "serving": 1, "completedToday": 12, "activeCounters": 1, "totalCounters": 1, "nowServing": [ "A-001" ], "estimatedWaitForNewJoiner": 20 } ], "counters": [ { "id": "…", "name": "Counter 1", "counterCode": "C1", "status": "active", "service": { … }, "assignedStaff": { "id": "…", "fullName": "…" }, "currentTokenNumber": "A-001" } ], "recentActivity": [ { "id": "…", "tokenNumber": "A-001", "service": "Admission Office", "status": "serving", "joinedAt": "…", "completedAt": null, "updatedAt": "…" } ], "hourlyActivity": [ { "hour": 10, "time": "10 AM", "joined": 12, "completed": 9 } ], "serviceDistribution": [ { "name": "Admission Office", "value": 42 } ] } } }` | `401`, `403` |
| `GET /api/admin/analytics` | `admin` | Query: `from`, `to`, `serviceId` | `200 { "success": true, "message": "Analytics fetched successfully", "data": { "analytics": { "from": "…", "to": "…", "daily": [ … ], "serviceDistribution": [ … ], "statusBreakdown": { "waiting": 0, "serving": 0, "completed": 0, "cancelled": 0, "skipped": 0 }, "peakHours": [ { "hour": 10, "label": "10 AM", "joined": 12 } ], "hourlyDistribution": [ … ], "weeklyTrend": [ { "weekStart": "…", "weekEnd": "…", "joined": 0, "completed": 0 } ], "avgWaitByService": [ { "service": { … }, "avgWaitingMinutes": 6.5, "sampleSize": 20 } ], "serviceUtilization": [ { "service": { … }, "tokens": 42, "completed": 35, "cancelled": 3, "skipped": 2, "counters": 1, "utilizationPercent": 87.5 } ], "summary": { "totalTokens": 42, "waiting": 0, "serving": 0, "completed": 35, "cancelled": 3, "skipped": 2, "completionRate": 83.3, "averageWaitMinutes": 6.5, "completedSampleSize": 35, "avgWaitingMinutes": 6.5, "waitingSampleSize": 35, "avgServiceDurationMinutes": 8.2, "serviceDurationSampleSize": 35 } } } }` | `400` invalid range/service, `401`, `403` |
| `GET /api/admin/analytics/daily` | `admin` | Query: `from`, `to`, `serviceId` | `200 { "success": true, "message": "Daily analytics fetched successfully", "data": { "from": "…", "to": "…", "daily": [ { "date": "…", "joined": 42, "completed": 35, "cancelled": 3, "skipped": 2, "waiting": 0, "serving": 0 } ] } }` | `400`, `401`, `403` |
| `GET /api/admin/analytics/services` | `admin` | Query: `from`, `to`, `serviceId` | `200 { "success": true, "message": "Service analytics fetched successfully", "data": { "from": "…", "to": "…", "serviceDistribution": [ { "service": { "id": "…", "name": "…", "serviceCode": "ADM", "isActive": true }, "total": 42, "completed": 35, "cancelled": 3, "skipped": 2, "waiting": 0, "serving": 0 } ] } }` | `400`, `401`, `403` |
| `GET /api/admin/tokens` | `admin` | Query: `search` (token-number substring), `serviceId`, `status` (`all` or a token status), `queueDate` (`YYYY-MM-DD`), `page`, `limit` | `200 { "success": true, "message": "Tokens fetched successfully", "data": { "tokens": [ { …token, "customer": { "id": "…", "fullName": "…", "email": "…" } } ], "pagination": { … } } }` | `400` invalid status/service id, `401`, `403` |
| `GET /api/admin/staff` | `admin` | Query: `search` (name/email), `status` (`active`/`inactive`), `page`, `limit` | `200 { "success": true, "message": "Staff members fetched successfully", "data": { "staff": [ { "id": "…", "fullName": "…", "email": "…", "role": "staff", "isActive": true, "createdAt": "…", "updatedAt": "…", "assignedCounter": { "id": "…", "name": "Counter 1", "counterCode": "C1", "status": "active", "service": { "id": "…", "name": "…", "serviceCode": "ADM" } } } ], "pagination": { … } } }` (`assignedCounter` is `null` when unassigned) | `401`, `403` |
| `POST /api/admin/staff` | `admin` | `{ "fullName": "…", "email": "…", "temporaryPassword": "…" }` — role is forced to `staff` | `201 { "success": true, "message": "Staff account created successfully", "data": { "staff": { …staff member as above } } }` | `400` validation, `401`, `403`, `409` email already exists |
| `PATCH /api/admin/staff/:id` | `admin` | `{ "fullName": "…", "newPassword": "…" }` — both optional; email is the login identity and cannot be changed here | `200 { "success": true, "message": "Staff member updated successfully", "data": { "staff": { …staff member } } }` | `400` validation/invalid id, `401`, `403`, `404` staff member |
| `PATCH /api/admin/staff/:id/status` | `admin` | `{ "isActive": false }` | `200 { "success": true, "message": "Staff member deactivated and unassigned from Counter 1", "data": { "staff": { …staff member }, "unassignedFromCounter": { "id": "…", "name": "Counter 1", "counterCode": "C1" } } }` (`unassignedFromCounter: null` when not applicable; message reflects activate/deactivate) | `400` validation/invalid id, `401`, `403`, `404`, `409` already in that state, or staff is currently serving a token (complete/skip it first) |
| `GET /api/admin/announcements` | `admin` | Query: `page`, `limit` | `200 { "success": true, "message": "Announcements fetched successfully", "data": { "announcements": [ { "id": "…", "title": "…", "message": "…", "audience": "all", "service": null, "isActive": true, "recipientCount": 120, "createdAt": "…", "updatedAt": "…" } ], "pagination": { … } } }` (`service` is `{ id, name }` for service audience) | `401`, `403` |
| `POST /api/admin/announcements` | `admin` | `{ "title": "…", "message": "…", "audience": "all", "serviceId": "…", "isActive": true }` — title 3–120 chars, message 3–600; `audience` `all` (default, every customer) or `service` (customers with an active token in `serviceId` today; `serviceId` then required); `isActive: false` saves without sending | `201 { "success": true, "message": "Announcement sent to 120 recipients", "data": { "announcement": { …announcement }, "delivered": 120 } }` (inactive: message `"Announcement saved as inactive"`, `"delivered": 0`) | `400` validation/audience, `401`, `403`, `404` service |
| `PATCH /api/admin/announcements/:id` | `admin` | `{ "title": "…", "message": "…", "isActive": true }` — all optional; reactivating delivers to recipients who have not received it yet (deduplicated) | `200 { "success": true, "message": "Announcement updated successfully", "data": { "announcement": { …announcement }, "delivered": 0 } }` (on reactivation the message reports newly delivered count) | `400` validation/invalid id, `401`, `403`, `404` announcement |
| `GET /api/admin/settings` | `admin` | — | `200 { "success": true, "message": "System settings fetched successfully", "data": { "settings": { "appName": "QueueLess", "defaultAverageServiceTime": 10, "queueJoiningEnabled": true, "maintenanceMode": false, "notificationPreferences": { "adminToasts": true, "staffToasts": true }, "updatedAt": "…" } } }` | `401`, `403` |
| `PATCH /api/admin/settings` | `admin` | Any subset of `{ "appName": "…", "defaultAverageServiceTime": 10, "queueJoiningEnabled": true, "maintenanceMode": false, "notificationPreferences": { "adminToasts": true, "staffToasts": true } }` — `appName` 2–60 chars, `defaultAverageServiceTime` 1–240. Enforced immediately: joining off or maintenance on makes `POST /queue/join` return `503` | `200 { "success": true, "message": "System settings updated successfully", "data": { "settings": { …settings as above } } }` | `400` validation, `401`, `403` |

---

## Endpoint Count

| Group | Endpoints |
|---|---:|
| Health & settings | 2 |
| Auth & users | 8 |
| Services | 5 |
| Counters | 7 |
| Queue | 15 |
| Staff | 3 |
| Notifications | 5 |
| Admin | 14 |
| **Total** | **59** |

## Realtime Events (summary)

Socket.io shares the API server and cookie session; see the
[README](README.md#realtime-socketio) for rooms and the full event list
(`queue:joined`, `queue:token_called`, `counter:queue_updated`,
`admin:dashboard_updated`, `notification:new`, `settings:updated`, …).
Events are emitted only after the underlying database operation succeeds,
and clients refetch REST state after reconnecting.
