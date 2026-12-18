# QueueLess Testing (Phase 9 QA)

All suites run against the **real API + real local MongoDB** (no mocks
for backend behaviour) and clean up their throwaway entities, preserving
the three demo accounts and seeded services/counters.

## Prerequisites

```bash
# MongoDB (local dev binary) if not already running:
~/.cache/mongodb-binaries/mongod-x64-ubuntu-7.0.24 \
  --dbpath ~/workspace/queueless/.local-mongo --port 27017 \
  --bind_ip 127.0.0.1 --fork \
  --logpath ~/workspace/queueless/.local-mongo/mongod.log

cd server && npm start          # http://localhost:5000
cd client && npm run dev        # http://localhost:5173 (E2E only)
```

## Suites and results (Phase 9 final quality gate, 18 Dec 2026)

| Suite | Command | Tests | Result |
|---|---|---:|---|
| Auth API | `cd server && npm run test:auth` | 33 | ✅ 33 passed |
| Queue API | `npm run test:queue` | 78 | ✅ 78 passed |
| Socket.io | `npm run test:socket` | 54 | ✅ 54 passed |
| Admin API | `npm run test:admin` | 75 | ✅ 75 passed |
| Phase 8 (QR/notifications) | `npm run test:phase8` | 71 | ✅ 71 passed |
| **Security (new)** | `npm run test:security` | 47 | ✅ 47 passed |
| **Lifecycle A–G (new)** | `npm run test:lifecycle` | 22 | ✅ 22 passed |
| **Polish (change-password/prefs/queue consistency)** | `npm run test:polish` | 47 | ✅ 47 passed |
| All backend | `npm run test:all` | **427** | ✅ 427 passed |
| Frontend unit (Vitest + RTL) | `cd client && npm run test:unit` | 14 | ✅ 14 passed |
| Route sweep E2E (CDP) | `cd server && node tests/e2e-phase9.mjs` | 91 | ✅ 91 passed |
| **Total** | | **532** | **532 passed, 0 failed** |

Earlier phase E2E scripts (`e2e-phase6/7/8.mjs`) remain in
`server/tests/` for regression reference.

## What each new Phase 9 suite covers

### `server/tests/security.test.mjs` (47)
Cookie flags (HttpOnly, SameSite, Path), security headers, expired JWT,
tampered signature, forged role claim (DB role wins), garbage cookie,
missing-auth 401 matrix across 14 protected GETs, NoSQL injection in
login/join/service-id, XSS payload stored as inert text, malformed JSON
(400), oversized body (413), CORS disallowed origin + evil-origin
state-changing block (403), role escalation via profile/register/
staff-create/announcement/settings, cross-user token + notification
access, QR-verify rate limit (429 after 30), invalid-SMTP email failure
isolation (graceful, fast), and a leakage scan of every response
(no bcrypt hash, no `password` field, no stack trace, no JWT secret).

### `server/tests/lifecycle.test.mjs` (22)
Scenario A sequential tokens/positions/waits + duplicate-active 409;
B call-next + counter assignment + position/wait recalculation +
one-serving-per-counter; C complete + recalculation; D cancel +
cancelled-cannot-be-called; E skip + consistent empty queue;
F 10 simultaneous joins → unique contiguous sequences;
G simultaneous conflicting staff calls → exactly one wins;
paused counters block joining.

### `client/src/components/components.test.jsx` (14)
Button (click/link/disabled), Input (label/error, password toggle,
XSS value escaping), Badge/TokenStatusBadge, QueueProgress
(now-serving, people-ahead, next, progress clamping), EmptyState,
router rendering. Vitest + React Testing Library + jsdom.

### `server/tests/e2e-phase9.mjs` (91)
Chrome-for-Testing via CDP (Playwright intentionally not used — a
browser download was declined earlier; CDP drives the same checks).
Four sessions (anon/user/staff/admin) sweep every route:
`/`, `/login`, `/register`, `/forgot-password`,
`/dashboard` (+services/my-token/tokens/history/notifications/settings),
`/admin` (+services/counters/staff/analytics/announcements/
notifications/settings), `/staff` (+notifications).
Each route: expected heading, **zero console errors**, no horizontal
overflow at 1440px. Plus anon/wrong-role redirects, login/register
validation, wrong-password error, NotFound route, bell dropdown,
dashboard duplicate-API-call count, dark-mode toggle persistence,
admin search filter + create modal, and responsive checks at
390px (landing/dashboard/my-token/staff + mobile drawer) and
768px (admin overview). Screenshots: `screenshots/phase9-*.png`.

## Notes / honest limitations

- `npm audit` could not run: the package registry in this environment
  blocks the audit endpoint (403 policy). Dependencies are pinned in
  lockfiles; run `npm audit` in an unrestricted environment before
  deployment.
- Camera QR scanning needs a real device + HTTPS/localhost; headless
  tests verify the manual-paste path and library integration.
- Dashboard API calls appear ×2 in dev because React StrictMode
  double-invokes effects; production build calls each endpoint once.
- Tests use the local dev database, never production data. Suites
  create uniquely-named throwaway entities and delete them; if a run
  is interrupted mid-suite, leftovers may remain (see BUG_REPORT B-08).
