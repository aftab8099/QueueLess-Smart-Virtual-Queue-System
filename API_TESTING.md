# QueueLess API Testing (Phase 9)

Base URL (local): `http://localhost:5000/api`
Auth: HttpOnly JWT cookie (`queueless_token`), set by login/register.
Response shape: `{ success, message, data }` (auth endpoints return
`{ success, message, user }`); errors `{ success: false, message, errors }`.
Postman collections: `docs/QueueLess-Auth.postman_collection.json`,
`docs/QueueLess-Queue.postman_collection.json` (login first; the
cookie jar carries the session).

Every endpoint below is exercised by the automated suites listed in
TESTING.md (380 backend tests). "Verified" = status codes, auth,
authorization, validation and DB consistency asserted in tests.

## Health & settings (public)

| Method | Endpoint | Auth | Verified |
|---|---|---|---|
| GET | `/health` | public | ✅ |
| GET | `/settings/public` | public | ✅ |

## Auth & users

| Method | Endpoint | Auth | Verified |
|---|---|---|---|
| POST | `/auth/register` | public (role forced `user`) | ✅ |
| POST | `/auth/login` | public, rate-limited | ✅ |
| POST | `/auth/logout` | cookie | ✅ |
| GET | `/auth/me` | any role | ✅ |
| GET | `/users/profile` | any role | ✅ |
| PATCH | `/users/profile` | own profile, role/email/password rejected | ✅ |
| GET | `/users/admin-test` | admin | ✅ |
| GET | `/users/staff-test` | staff | ✅ |

## Services & counters

| Method | Endpoint | Auth | Verified |
|---|---|---|---|
| GET | `/services` | public (active only; admin `?includeInactive=true`) | ✅ |
| GET | `/services/:id` | public | ✅ |
| POST | `/services` | admin | ✅ |
| PATCH | `/services/:id` | admin | ✅ |
| DELETE | `/services/:id` | admin (deactivates if history) | ✅ |
| GET | `/counters` | signed-in (staff email admin-only) | ✅ |
| GET | `/counters/:id` | signed-in | ✅ |
| POST | `/counters` | admin | ✅ |
| PATCH | `/counters/:id` | admin | ✅ |
| PATCH | `/counters/:id/assign-staff` | admin | ✅ |
| PATCH | `/counters/:id/status` | admin / assigned staff | ✅ |
| DELETE | `/counters/:id` | admin | ✅ |

## Queue

| Method | Endpoint | Auth | Verified |
|---|---|---|---|
| POST | `/queue/join` | user | ✅ |
| GET | `/queue/my-token` | user (own) | ✅ |
| GET | `/queue/my-stats` | user | ✅ |
| GET | `/queue/my-history` | user (own, filter+pagination) | ✅ |
| GET | `/queue/status/:serviceId` | signed-in, no private data | ✅ |
| GET | `/queue/admin-stats` | admin | ✅ |
| GET | `/queue/counter-queue` | staff own / admin `?counterId=` | ✅ |
| PATCH | `/queue/counters/:counterId/pause` | assigned staff / admin | ✅ |
| PATCH | `/queue/counters/:counterId/resume` | assigned staff / admin | ✅ |
| POST | `/queue/verify-qr` | staff assigned service / admin, rate-limited | ✅ |
| GET | `/queue/:tokenId` | owner / staff / admin | ✅ |
| PATCH | `/queue/:tokenId/cancel` | owner (waiting) / admin | ✅ |
| POST | `/queue/:tokenId/call` | assigned staff / admin | ✅ |
| POST | `/queue/:tokenId/complete` | assigned staff / admin | ✅ |
| POST | `/queue/:tokenId/skip` | assigned staff / admin | ✅ |

## Staff

| Method | Endpoint | Auth | Verified |
|---|---|---|---|
| GET | `/staff/my-counter` | staff (server-resolved) | ✅ |
| GET | `/staff/my-queue` | staff | ✅ |
| POST | `/staff/call-next` | staff (backend selects token) | ✅ |

## Notifications

| Method | Endpoint | Auth | Verified |
|---|---|---|---|
| GET | `/notifications` | own only, pagination | ✅ |
| GET | `/notifications/unread-count` | own | ✅ |
| PATCH | `/notifications/read-all` | own | ✅ |
| PATCH | `/notifications/:id/read` | own (foreign id → 404) | ✅ |
| DELETE | `/notifications/:id` | own (foreign id → 404) | ✅ |

## Admin

| Method | Endpoint | Auth | Verified |
|---|---|---|---|
| GET | `/admin/dashboard/stats` | admin | ✅ |
| GET | `/admin/analytics` | admin (range + service filter) | ✅ |
| GET | `/admin/analytics/daily` | admin | ✅ |
| GET | `/admin/analytics/services` | admin | ✅ |
| GET | `/admin/tokens` | admin (search/filter/pagination) | ✅ |
| GET | `/admin/staff` | admin | ✅ |
| POST | `/admin/staff` | admin | ✅ |
| PATCH | `/admin/staff/:id` | admin | ✅ |
| PATCH | `/admin/staff/:id/status` | admin (serving staff → 409) | ✅ |
| GET | `/admin/announcements` | admin | ✅ |
| POST | `/admin/announcements` | admin | ✅ |
| PATCH | `/admin/announcements/:id` | admin | ✅ |
| GET | `/admin/settings` | admin | ✅ |
| PATCH | `/admin/settings` | admin (enforced: joining/maintenance) | ✅ |

**Total: 59 endpoints**, all covered by automated tests.

## Security checks applied across endpoints (Phase 9)

Missing auth → 401 matrix; wrong role → 403; cross-user resource
access blocked; NoSQL-injection-shaped input → 400; malformed JSON →
400; body >100kb → 413; evil-Origin state-changing request → 403;
expired/tampered JWT → 401; forged JWT role claim ignored (DB role
wins); no password hash / `password` field / stack trace / secret in
any response; login + QR rate limits → 429.
