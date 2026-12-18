# QueueLess — Smart Virtual Queue Management System

![React](https://img.shields.io/badge/React-19-61DAFB?logo=react&logoColor=black)
![Vite](https://img.shields.io/badge/Vite-646CFF?logo=vite&logoColor=white)
![Tailwind CSS](https://img.shields.io/badge/Tailwind_CSS-v4-06B6D4?logo=tailwindcss&logoColor=white)
![Node.js](https://img.shields.io/badge/Node.js-339933?logo=nodedotjs&logoColor=white)
![Express](https://img.shields.io/badge/Express-5-000000?logo=express&logoColor=white)
![MongoDB](https://img.shields.io/badge/MongoDB-Mongoose-47A248?logo=mongodb&logoColor=white)
![Socket.io](https://img.shields.io/badge/Socket.io-Realtime-010101?logo=socketdotio&logoColor=white)
![Tests](https://img.shields.io/badge/Automated_Tests-485_passing-brightgreen)

**Live demo:** https://queueless-aftabalam809014-9863.vercel.app
**API:** https://queueless-api-3mmy.onrender.com/api/health
**Repository:** https://github.com/aftab8099/QueueLess-Smart-Virtual-Queue-System

> The API runs on Render's free tier, so the first request after a period
> of inactivity can take about 50 seconds while the service wakes up.

QueueLess is a full-stack web application that replaces physical waiting
lines with smart virtual queues. Customers join a service queue remotely,
receive a sequential token (for example `A-001`), track their live position
and estimated waiting time, get persistent notifications as their turn
approaches, and verify their token with a QR code on arrival. Staff operate
their assigned counter from a dedicated console, and administrators manage
services, counters, staff, announcements, system settings, and analytics
from a live dashboard.

It is built for places where people wait in line — college admission and
fee counters, document-verification desks, student-support offices, clinics,
banks, and government service centres. The seeded demo dataset models a
campus service centre (Admission Office, Fee Counter, Document
Verification, Student Support).

> **Project status:** Phases 1–9 complete (foundation, UI, authentication,
> queue engine, user dashboard, realtime, admin/staff management,
> QR + notifications + analytics, and QA hardening). **485 automated tests
> pass** (380 backend + 14 frontend unit + 91 route-sweep E2E). Deployment
> configuration for MongoDB Atlas → Render (API) → Vercel (client) is
> included in this repository, and the application is deployed live
> (Phase 10): frontend on Vercel, API on Render, database on MongoDB
> Atlas, with demo accounts seeded for evaluation.

## Table of Contents

- [Problem Statement](#problem-statement)
- [Objectives](#objectives)
- [Key Features](#key-features)
- [Tech Stack](#tech-stack)
- [Architecture](#architecture)
- [Folder Structure](#folder-structure)
- [Installation](#installation)
- [Environment Setup](#environment-setup)
- [Local Development](#local-development)
- [Database Setup](#database-setup)
- [API Overview](#api-overview)
- [Authentication & Authorization](#authentication--authorization)
- [Realtime (Socket.io)](#realtime-socketio)
- [QR Verification Workflow](#qr-verification-workflow)
- [Notifications](#notifications)
- [Testing](#testing)
- [Deployment](#deployment)
- [Screenshots](#screenshots)
- [Future Enhancements](#future-enhancements)
- [Author](#author)

## Problem Statement

Physical queues waste time and create a poor experience for everyone:

- **Customers** must stand in line without knowing how many people are
  ahead of them or how long they will wait. Leaving usually means losing
  their place.
- **Staff** manage tokens manually, with no reliable view of who is next,
  who has arrived, or how long each person has been waiting.
- **Administrators** have no live picture of queue load per service or
  counter, and no historical data (peak hours, average wait, completion
  rate) to plan staffing.
- Paper token slips are easy to lose, duplicate, or forge, so verifying a
  customer's turn at the counter is unreliable.

QueueLess digitises the whole flow: remote joining, atomic sequential
tokens, live position/wait estimates, realtime updates for every role,
QR-based check-in verification, persistent notifications, and analytics —
while keeping authorization strict so customers only ever see their own data.

## Objectives

1. Let customers join a queue from anywhere and wait wherever they like,
   with a live position and an honest waiting-time estimate.
2. Guarantee fair, race-free token ordering — simultaneous joins must never
   produce duplicate or skipped sequence numbers.
3. Give staff a focused console for exactly one assigned counter
   (call next, complete, skip, pause/resume, QR scan) with no way to act
   on another counter.
4. Give administrators full control of services, counters, staff,
   announcements, and system settings, plus real analytics computed from
   actual token records (never invented numbers).
5. Notify users reliably — notifications are stored in MongoDB so they
   survive logout/refresh, and pushed live over Socket.io.
6. Keep the system secure by default: HttpOnly-cookie JWT sessions, bcrypt
   password hashing, server-enforced role-based access control, rate
   limiting, and no secrets or password hashes in any response.

## Key Features

### Authentication & RBAC

- Email/password registration and login; public registration always creates
  a `user` account (a `role` field in the request body is ignored).
- JWT session in an **HttpOnly cookie** (`queueless_token`) — never in
  `localStorage`, never exposed to frontend JavaScript.
- Passwords hashed with **bcryptjs** (salt rounds 10); hashes are
  `select: false` in Mongoose and never returned by the API.
- Three roles — `user`, `staff`, `admin` — enforced by server middleware on
  every request; frontend route guards are UX only.
- "Remember me" extends the session to 7 days (default `JWT_EXPIRES_IN`,
  1 day). Login is rate-limited (10 attempts per IP + email per 15 minutes).
- Deactivated accounts cannot log in or keep using an existing session; the
  role is always read fresh from the database, so a forged JWT role claim
  has no effect.
- Profile updates accept only `fullName`/`avatar`; attempts to change
  `role`, `email`, `password`, or `isActive` are rejected with `400`.

### Queue engine (atomic tokens)

- Services (e.g. Admission Office, code `ADM`, token prefix `A`) and
  counters (e.g. `C1`) are first-class entities; each counter serves one
  service and has at most one assigned staff member, and each staff member
  is assigned to at most one counter.
- Token numbers are sequential per service per day (`A-001`, `A-002`, …)
  and reset at midnight in `QUEUE_TIMEZONE` (default `Asia/Kolkata`).
  Sequence allocation is atomic (a `QueueSequence` document incremented
  with `findOneAndUpdate`/`$inc`), so simultaneous joins produce unique,
  contiguous tokens — verified by the lifecycle test suite.
- One active token per user per service per day; a duplicate join returns
  `409` together with the existing token.
- Joining requires an active service **and** at least one active counter;
  paused/inactive counters block joining with a clear error.
- Live position, people-ahead count, progress percentage, now-serving token
  numbers, and an estimated waiting time are computed from real queue
  state. The estimate uses the service's configured average service time,
  refined by recent actual service durations when enough completed tokens
  exist; responses label it as an estimate (`isEstimate`, `estimateBasis`).
- Token lifecycle: `waiting → serving → completed`, with `cancelled`
  (by owner while waiting, or admin) and `skipped` (by staff) paths.
  Transitions use conditional atomic updates, so two staff members calling
  the same token concurrently result in exactly one winner.
- Customers see their active token, personal statistics, and paginated,
  filterable token history. Queue status per service exposes token numbers
  and counts only — never other customers' names or emails.

### Realtime updates (Socket.io)

- Every queue change (join, call, complete, skip, cancel, counter
  pause/resume, service/settings/assignment changes) is pushed live after
  the database operation succeeds.
- Sockets authenticate from the same HttpOnly cookie; rooms are joined
  server-side from the verified session and any client-requested room is
  authorized against the database (see [Realtime](#realtime-socketio)).
- The client shows a live-connection indicator, reconnects automatically,
  and refetches REST state after reconnecting so the UI cannot drift from
  the database. An optional sound alert can play when your token is called.

### QR verification

- Each active token carries a QR code shown only to its owner. The code is
  derived server-side with HMAC-SHA256 (`QR_SECRET`, falling back to
  `JWT_SECRET`); only the SHA-256 hash of the code is stored in MongoDB, so
  a database leak does not reveal scannable codes.
- Staff scan the QR with the device camera (`html5-qrcode`) or paste the
  payload manually. Verification is server-side with a timing-safe hash
  comparison, restricted to staff assigned to a counter of that token's
  service (admins may verify any service), and rate-limited.
- Scanning records check-in proof (`qrVerifiedAt`, verification count) and
  **never changes the token's queue status**. Expired (previous-day) codes
  return `410`; cancelled/skipped/completed tokens return `409`.

### Persistent notifications & announcements

- Notifications are MongoDB documents (one per recipient per event,
  deduplicated by a unique `dedupeKey`), so they survive logout and page
  refresh; Socket.io only delivers them live. A bell with unread count,
  dropdown, full history page, mark-read / mark-all-read, and delete are
  included for every role.
- Notification types: `queue_joined`, `position_updated` (milestones such
  as "you are next"), `token_called`, `token_completed`,
  `token_cancelled`, `token_skipped`, `counter_changed`, `announcement`,
  and `system`.
- Admins broadcast **announcements** to all customers or only to customers
  holding an active token in a chosen service today. Delivery creates one
  persistent notification per recipient; reactivating an announcement
  delivers only to people who have not received it yet.
- **Optional email notifications** via Nodemailer/SMTP
  (`EMAIL_ENABLED=false` by default). Queue operations never fail because
  of email — delivery errors are isolated and logged.

### Admin dashboard, analytics & settings

- Live overview: registered users/staff/admins, active services and
  counters, waiting/serving/completed/cancelled/skipped today, day-over-day
  trends from real records, service-wise load, counter status, recent
  activity, and hourly activity charts (Recharts).
- Analytics over a selectable date range (default last 7 days, max 90)
  with optional service filter: daily joined/completed/cancelled/skipped,
  service distribution, status breakdown, peak hours (bucketed in
  `QUEUE_TIMEZONE`), weekly trend, average waiting time (joined → called),
  average service duration (called → completed), per-service average wait,
  and completion/utilization rates. Averages are `null` when there is no
  data — never invented.
- Full management: services (create/edit/deactivate; delete deactivates
  when history exists), counters (create/edit/assign staff/status/delete),
  staff accounts (create with temporary password, edit, reset password,
  activate/deactivate — deactivating staff who are mid-service returns
  `409`; otherwise they are unassigned safely), and a system-wide token
  search with filters and pagination.
- **Enforced system settings:** app name, default average service time
  (applied when a service is created without one), queue joining on/off,
  maintenance mode (joining returns `503` while existing tokens are
  unaffected), and admin/staff toast preferences. A public subset
  (`GET /api/settings/public`) powers the landing page.

### Staff console

- The assigned counter is resolved server-side from the staff account —
  staff can never address another counter by sending an id.
- Currently serving token, next token, waiting list with customer names and
  waiting minutes, and today's counter stats.
- **Call next** lets the backend select the earliest waiting token;
  call/complete/skip individual tokens with confirmation dialogs;
  pause/resume the counter (existing waiting tokens are preserved);
  scan QR codes to verify arrivals.

### Interface

- Premium dark SaaS UI (React 19 + Tailwind CSS v4), fully responsive
  (desktop, tablet, mobile with drawer navigation), self-hosted Inter
  font, skeleton loaders, toasts, empty states, and honest loading/error
  states. No preview or placeholder data anywhere — every figure comes
  from the API.

## Tech Stack

| Layer | Technology | Purpose |
|---|---|---|
| Frontend | React 19 | Component-based UI |
| | Vite | Dev server and production build |
| | Tailwind CSS v4 | Utility-first styling (via `@tailwindcss/vite`) |
| | React Router | Client routing with role-based route guards |
| | Axios | HTTP client (credentialed requests, session-expiry handling) |
| | Lucide React | Icons |
| | Recharts | Admin analytics charts |
| | socket.io-client | Realtime queue/notification updates |
| | html5-qrcode | Camera QR scanning in the staff console |
| Backend | Node.js | Runtime |
| | Express 5 | REST API (59 endpoints under `/api`) |
| | MongoDB + Mongoose | Database and ODM (models, indexes, aggregations) |
| | jsonwebtoken | JWT sessions in HttpOnly cookies |
| | bcryptjs | Password hashing |
| | cookie-parser, cors, dotenv | Cookies, credentialed CORS, env config |
| | express-validator | Request validation |
| | Socket.io | Authenticated realtime rooms/events |
| | qrcode | Server-side QR image generation |
| | Nodemailer | Optional SMTP email notifications |
| Tooling | Vitest + React Testing Library | Frontend unit tests |
| | Node test scripts (real API + DB) | Backend integration/security/lifecycle suites |
| | Chrome DevTools Protocol | Route-sweep E2E checks |
| | Postman collections (`docs/`) | Manual API testing |
| Deployment | MongoDB Atlas | Hosted database |
| | Render (`render.yaml`) | API hosting with health check |
| | Vercel (`client/vercel.json`) | Frontend hosting with SPA rewrites |

## Architecture

QueueLess is a two-tier application with a realtime channel on the same
HTTP server as the REST API:

- **Client** (`client/`): React SPA. Axios calls the REST API with
  credentials; socket.io-client maintains one authenticated socket.
  Context providers hold auth, settings, socket, notifications, theme, and
  toast state.
- **Server** (`server/`): Express app with a strict layering —
  routes (validation + role middleware) → controllers (thin HTTP layer) →
  services (business rules, authorization against the database) →
  Mongoose models. Socket.io is attached to the same HTTP server, so REST
  and WebSockets share one port and one cookie session.
- **Database**: MongoDB via Mongoose. Collections: `users`, `services`,
  `counters`, `tokens`, `queuesequences` (atomic daily counters),
  `notifications`, `announcements`, `systemsettings` (singleton).

### System architecture

```mermaid
flowchart LR
    subgraph Client["Client (React 19 + Vite, Vercel)"]
        UI["Pages: Landing / Dashboard / Admin / Staff"]
        AX["Axios (withCredentials)"]
        SC["socket.io-client"]
        UI --> AX
        UI --> SC
    end

    subgraph Server["Server (Node.js + Express 5 + Socket.io, Render)"]
        MW["Middleware: security headers, CORS,<br/>origin check, auth, RBAC, validation,<br/>rate limits, error handler"]
        RT["Routes (59 endpoints under /api)"]
        CT["Controllers"]
        SV["Services: queue, token, counter,<br/>admin, analytics, QR, notifications,<br/>announcements, settings, email"]
        RT2["Realtime service + authorized rooms"]
        MW --> RT --> CT --> SV
        SV --> RT2
    end

    DB[("MongoDB (Atlas / local)<br/>users, services, counters, tokens,<br/>sequences, notifications,<br/>announcements, settings")]
    SMTP["SMTP server (optional email)"]

    AX -- "REST + HttpOnly JWT cookie" --> MW
    SC -- "WebSocket handshake + cookie" --> RT2
    RT2 -- "live events to rooms" --> SC
    SV --> DB
    SV -. "optional, failure-isolated" .-> SMTP
```

### User queue workflow

```mermaid
flowchart TD
    A["Customer registers / logs in"] --> B["Browse active services<br/>(live waiting counts)"]
    B --> C{"Joining enabled and<br/>an active counter exists?"}
    C -- No --> D["Clear error (409 / 503);<br/>no token created"]
    C -- Yes --> E["POST /api/queue/join"]
    E --> F["Atomic sequence allocation<br/>per service + queue date"]
    F --> G["Token created: A-001, waiting<br/>+ owner-only QR code"]
    G --> H["Live position, people ahead,<br/>estimated wait (Socket.io)"]
    H --> I{"What happens next?"}
    I -- "Position milestone" --> J["Persistent notification<br/>(+ optional email)"]
    J --> H
    I -- "Staff calls token" --> K["Status: serving<br/>notification + sound alert"]
    I -- "Customer cancels" --> L["Status: cancelled<br/>queue recalculates"]
    K --> M["Arrive at counter,<br/>staff scans QR to verify"]
    M --> N["Staff completes token"]
    N --> O["Status: completed;<br/>history + analytics updated"]
```

### Admin / staff workflow

```mermaid
flowchart TD
    subgraph Admin
        A1["Create services and counters"]
        A2["Create staff accounts,<br/>assign one staff per counter"]
        A3["Monitor live dashboard,<br/>analytics, token search"]
        A4["Announcements + system settings<br/>(joining / maintenance)"]
        A1 --> A2 --> A3
        A3 --> A4
    end
    subgraph Staff
        S1["Open staff console<br/>(assigned counter resolved server-side)"]
        S2["Call next / call token"]
        S3["Verify customer QR on arrival"]
        S4["Complete or skip token"]
        S5["Pause / resume counter"]
        S1 --> S2 --> S3 --> S4 --> S2
        S1 --> S5
    end
    A2 -. "assignment changes pushed live" .-> S1
    S4 -. "queue + dashboard events" .-> A3
```

### Authentication flow

```mermaid
sequenceDiagram
    actor U as User (browser)
    participant C as React client
    participant A as Express API
    participant DB as MongoDB

    U->>C: Submit email + password
    C->>A: POST /api/auth/login (rate-limited)
    A->>DB: Find user, compare bcrypt hash
    alt Invalid credentials
        A-->>C: 401 "Invalid email or password."
    else Account deactivated
        A-->>C: 403 "account deactivated"
    else Success
        A-->>C: 200 { success, message, user }<br/>+ Set-Cookie: queueless_token (HttpOnly JWT)
        C->>A: GET /api/auth/me (cookie sent automatically)
        A->>DB: Verify JWT, load fresh user + role
        A-->>C: 200 { success, user }
    end
    Note over C,A: Every later request carries the cookie;<br/>auth middleware re-checks the DB user and role.<br/>Logout clears the cookie.
```

### Socket.io realtime flow

```mermaid
sequenceDiagram
    actor U as Signed-in user
    participant C as React client
    participant S as Socket.io server
    participant DB as MongoDB

    C->>S: Handshake (HttpOnly cookie, allowed origin)
    S->>DB: Verify JWT, load user + role + assignment
    alt Unauthorized / deactivated / wrong origin
        S-->>C: Connection rejected
    else Authorized
        S->>S: Auto-join rooms: user:id, queue:public,<br/>+ admins / staff / counter:id / service:id
        S-->>C: socket:ready { user, rooms }
    end
    Note over C,S: Client may request room:join — always<br/>authorized against the DB before joining.
    U->>C: Action (e.g. staff calls next token)
    C->>S: REST call first (database updated)
    S->>DB: Persist token status change
    S-->>C: queue:token_called to user room,<br/>counter:queue_updated to counter room,<br/>admin:dashboard_updated to admins room,<br/>notification:new to recipient
    Note over C: On reconnect, client refetches REST<br/>state so UI matches the database.
```

## Folder Structure

```text
queueless/
├── client/                        # React frontend (Vite)
│   ├── public/                    # Static assets (favicon)
│   ├── src/
│   │   ├── components/            # Reusable UI (cards, modal, QR scanner,
│   │   │                          #   notification bell, queue progress, …)
│   │   ├── context/               # Auth, Socket, Notification, Settings,
│   │   │                          #   Theme, Toast providers
│   │   ├── hooks/                 # useSocket, useQueueRealtime, health check
│   │   ├── layouts/               # App / Auth / Dashboard shells
│   │   ├── pages/                 # Landing, auth, dashboard/, admin/, staff
│   │   ├── routes/                # React Router + role guards
│   │   ├── services/              # Axios instance + per-resource API clients
│   │   ├── utils/                 # Formatting and validation helpers
│   │   ├── App.jsx / main.jsx     # App entry
│   │   └── index.css              # Tailwind v4 + global styles
│   ├── .env.example
│   ├── vercel.json                # SPA rewrite for Vercel
│   └── package.json
├── server/                        # Express + Socket.io backend
│   ├── src/
│   │   ├── config/                # MongoDB connection
│   │   ├── controllers/           # Thin HTTP handlers
│   │   ├── middleware/            # Auth, RBAC, validation, origin check,
│   │   │                          #   rate limits, security headers, errors
│   │   ├── models/                # User, Service, Counter, Token,
│   │   │                          #   QueueSequence, Notification,
│   │   │                          #   Announcement, SystemSettings
│   │   ├── routes/                # 59 endpoints grouped by resource
│   │   ├── scripts/               # seedUsers, seedQueue, seedDemo
│   │   ├── services/              # Queue/token/counter/admin/analytics/
│   │   │                          #   QR/notification/email business logic
│   │   ├── socket/                # Socket auth, rooms, event names
│   │   ├── utils/                 # ApiError, JWT cookie, queue date, events
│   │   ├── app.js                 # Express app configuration
│   │   └── server.js              # HTTP server + Socket.io entry point
│   ├── tests/                     # Backend + E2E test suites
│   ├── .env.example
│   └── package.json
├── docs/
│   ├── screenshots/               # README screenshots
│   └── QueueLess-*.postman_collection.json
├── render.yaml                    # Render blueprint for the API
├── API_DOCUMENTATION.md           # Full API reference (59 endpoints)
├── API_TESTING.md                 # Endpoint verification inventory
├── TESTING.md                     # Test suites and results
├── BUG_REPORT.md                  # Phase 9 QA findings and fixes
└── README.md
```

## Installation

### Prerequisites

- Node.js 18 or newer and npm
- MongoDB — either a local instance or a free
  [MongoDB Atlas](https://www.mongodb.com/atlas) cluster

### Install dependencies

```bash
git clone <your-repository-url>
cd queueless

# Backend
cd server
npm install

# Frontend (second terminal)
cd ../client
npm install
```

## Environment Setup

Copy the example files and fill in your own values. **Never commit real
`.env` files or secrets** — only the `.env.example` placeholders belong in
Git.

### Server — `server/.env` (from `server/.env.example`)

| Variable | Required | Description |
|---|---|---|
| `PORT` | No (default `5000`) | API port. Hosts such as Render inject this. |
| `NODE_ENV` | No | `development` or `production`. Production forces `Secure` cookies. |
| `MONGODB_URI` | Yes | MongoDB connection string (local or Atlas). Without it the API still starts and `/api/health` honestly reports `database: "not_configured"`. |
| `JWT_SECRET` | Yes | Long random secret used to sign session JWTs. Generate one with `node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"`. |
| `JWT_EXPIRES_IN` | No (default `1d`) | Session length (`30m`, `12h`, `1d`, `7d`, …). "Remember me" always uses 7 days. |
| `COOKIE_NAME` | No (default `queueless_token`) | Auth cookie name. |
| `COOKIE_SAMESITE` | No (default `lax`) | `lax`, `strict`, or `none`. Cross-site production hosting (separate frontend/API domains) needs `none`, which also forces `Secure`/HTTPS. |
| `CLIENT_URL` | Yes in production | Exact frontend origin allowed by CORS, the origin check, and Socket.io (e.g. `http://localhost:5173` locally). |
| `QUEUE_TIMEZONE` | No (default `Asia/Kolkata`) | Timezone in which the queue day (token numbering, "today" stats, peak hours) is calculated. |
| `QR_SECRET` | Recommended | Dedicated secret for QR code HMAC derivation. Falls back to `JWT_SECRET` if unset; set a separate long random value in production. |
| `EMAIL_ENABLED` | No (default `false`) | Enables optional email notifications. |
| `EMAIL_TRANSPORT` | No (default `smtp`) | `smtp`, or `json` for dev/test (no network). |
| `SMTP_HOST` / `SMTP_PORT` / `SMTP_SECURE` | If email enabled | SMTP server settings (`SMTP_SECURE=true` only for port 465). |
| `SMTP_USER` / `SMTP_PASS` | If email enabled | SMTP credentials. For Gmail use an App Password, never your normal password. |
| `EMAIL_FROM` | If email enabled | From header, e.g. `QueueLess <you@example.com>`. |
| `SEED_ADMIN_NAME` / `SEED_ADMIN_EMAIL` / `SEED_ADMIN_PASSWORD` | For `npm run seed` | Admin account created/updated by the seed script. |
| `SEED_STAFF_NAME` / `SEED_STAFF_EMAIL` / `SEED_STAFF_PASSWORD` | For `npm run seed` | Staff account created/updated by the seed script. |
| `SEED_DEMO_ADMIN_EMAIL` / `SEED_DEMO_ADMIN_PASSWORD` | Password required for `npm run seed:demo` | Demo admin (email has a demo default). |
| `SEED_DEMO_STAFF1_EMAIL` / `SEED_DEMO_STAFF1_PASSWORD` | Password required for `seed:demo` | Demo staff member 1 (assigned to counter `C1`). |
| `SEED_DEMO_STAFF2_EMAIL` / `SEED_DEMO_STAFF2_PASSWORD` | Password required for `seed:demo` | Demo staff member 2 (assigned to counter `C2`). |
| `SEED_DEMO_USER_PASSWORD` | Required for `seed:demo` | Shared password for the three demo customer accounts. |
| `SEED_DEMO_USER1_EMAIL` … `SEED_DEMO_USER3_EMAIL` | No | Optional demo customer emails (demo defaults exist). |

Example (placeholders only — replace every value):

```env
PORT=5000
NODE_ENV=development
MONGODB_URI=mongodb://127.0.0.1:27017/queueless
CLIENT_URL=http://localhost:5173
JWT_SECRET=<long-random-secret>
JWT_EXPIRES_IN=1d
COOKIE_NAME=queueless_token
QUEUE_TIMEZONE=Asia/Kolkata
EMAIL_ENABLED=false
```

### Client — `client/.env` (from `client/.env.example`)

| Variable | Required | Description |
|---|---|---|
| `VITE_API_URL` | Yes | API base URL including `/api`, e.g. `http://localhost:5000/api` locally or your deployed API URL + `/api`. |
| `VITE_SOCKET_URL` | No | Socket.io origin. Defaults to the origin of `VITE_API_URL`; set it only if the socket server lives elsewhere. |

```env
VITE_API_URL=http://localhost:5000/api
# VITE_SOCKET_URL=http://localhost:5000
```

> Vite variables are baked in at build time and visible in the browser —
> never put secrets in `client/.env`.

## Local Development

### 1. Start MongoDB

Use a local MongoDB instance, for example:

```bash
mongod --dbpath <your-data-directory> --port 27017 --bind_ip 127.0.0.1
```

…or point `MONGODB_URI` at a MongoDB Atlas cluster (see
[Database Setup](#database-setup)).

### 2. Seed accounts and queue data (first run)

```bash
cd server

# Admin + staff accounts from SEED_ADMIN_* / SEED_STAFF_* in server/.env
npm run seed

# Sample services (Admission/Fee/Document Verification/Student Support)
# and counters C1–C4
npm run seed:queue
```

Alternatively, create the complete demo dataset (1 admin, 2 staff,
3 customers, 4 services, 4 counters with staff assigned to `C1`/`C2`).
Demo passwords come **only** from environment variables — the script
refuses to run if any `SEED_DEMO_*` password is missing, so a public
deployment can never end up with guessable default credentials. It is
idempotent and safe to re-run:

```bash
# Set SEED_DEMO_ADMIN_PASSWORD, SEED_DEMO_STAFF1_PASSWORD,
# SEED_DEMO_STAFF2_PASSWORD and SEED_DEMO_USER_PASSWORD in server/.env
npm run seed:demo
```

### 3. Run the backend

```bash
cd server
npm run dev     # development with nodemon auto-restart
# or
npm start       # production-style start
```

The API runs at `http://localhost:5000`; check
`GET http://localhost:5000/api/health`.

### 4. Run the frontend

```bash
cd client
npm run dev
```

The web app runs at `http://localhost:5173`. The landing page shows the
live API/database connection status. Register a customer account, or log in
with a seeded admin/staff account.

### Production build (frontend)

```bash
cd client
npm run build
npm run preview
```

## Database Setup

### Local MongoDB

Install MongoDB locally (or run the standalone `mongod` binary) and set:

```env
MONGODB_URI=mongodb://127.0.0.1:27017/queueless
```

### MongoDB Atlas (production)

1. Create a free cluster at [MongoDB Atlas](https://www.mongodb.com/atlas).
2. Create a database user with a strong password.
3. In **Network Access**, allow your API host's IP addresses. For hosts
   with dynamic egress IPs (such as Render's free tier) this usually means
   `0.0.0.0/0`, protected by the database user's credentials — use a
   dedicated, least-privilege user for this app.
4. Copy the connection string, for example
   `mongodb+srv://<username>:<password>@<cluster>.mongodb.net/queueless`,
   and set it as `MONGODB_URI` in the API host's environment settings
   (never in Git).
5. Restart the API and confirm `GET /api/health` reports
   `"database": "connected"`.

No code changes are needed to switch between local and Atlas — only
`MONGODB_URI` changes. Indexes are created/synced by Mongoose and the seed
scripts.

## API Overview

The REST API exposes **59 endpoints** under `/api`, grouped as:

| Group | Endpoints | Highlights |
|---|---:|---|
| Health & settings | 2 | `GET /health`, `GET /settings/public` |
| Auth & users | 8 | Register, login, logout, `me`, profile, role probes |
| Services | 5 | Public catalogue; admin create/edit/delete |
| Counters | 7 | List/get; admin CRUD, assign staff, status |
| Queue | 15 | Join, my token/stats/history, status, cancel/call/complete/skip, pause/resume, QR verify |
| Staff | 3 | My counter, my queue, call next |
| Notifications | 5 | List, unread count, mark read/all, delete |
| Admin | 14 | Dashboard stats, analytics (3), token search, staff management, announcements, settings |

Conventions:

- Success: `{ success: true, message, data }` — auth/profile endpoints
  return `{ success: true, message, user }` instead.
- Errors: `{ success: false, message, errors }` with proper HTTP status
  codes (`400` validation, `401` unauthenticated, `403` forbidden,
  `404` not found, `409` conflict, `410` expired QR, `413` body too large,
  `429` rate limited, `503` joining disabled/maintenance).
- Authentication is the HttpOnly cookie set by login/register — there is
  no `Authorization` header to manage.

📖 **Full reference: [API_DOCUMENTATION.md](API_DOCUMENTATION.md)** —
every endpoint with method, URL, required role, request body, example
response, and common errors. See also [API_TESTING.md](API_TESTING.md) for
the verification inventory and the Postman collections in `docs/`
(login first; Postman's cookie jar carries the session).

## Authentication & Authorization

- **Sessions:** JWT signed with `JWT_SECRET`, stored only in an HttpOnly
  cookie. Cookie flags: `HttpOnly`, `Path=/`, `SameSite` from
  `COOKIE_SAMESITE` (default `Lax`), `Secure` in production or whenever
  `SameSite=None`.
- **Passwords:** bcrypt-hashed (bcryptjs, 10 salt rounds), minimum
  8 characters with at least one letter and one number. Hashes are never
  selected or returned.
- **RBAC:** `user` (join queues, own tokens/notifications), `staff`
  (operate only their assigned counter), `admin` (full management).
  Middleware checks the role; the service layer additionally checks
  ownership/assignment against the database on every operation.
- **CSRF defence (layered):** SameSite cookie + credentialed CORS limited
  to `CLIENT_URL` + an Origin/Referer check on state-changing browser
  requests (requests without an Origin header, e.g. Postman/curl, are
  allowed).
- **Hardening:** security headers, `x-powered-by` disabled, 100 KB JSON
  body limit (`413` beyond), malformed JSON → `400`, NoSQL-injection-shaped
  input → `400`, login and QR-verify rate limits (`429`), generic login
  error messages (no account enumeration), and a leakage scan in tests
  proving no password hash, secret, or stack trace appears in responses.

## Realtime (Socket.io)

Socket.io shares the API's HTTP server and cookie session. The handshake
is rejected for missing/expired cookies, deactivated accounts, or a
disallowed origin. Identity and role come from the verified token plus a
fresh database lookup — anything the client sends about itself is ignored.

### Rooms

Rooms are joined **server-side** from the verified session:

| Room | Who joins automatically | Contents |
|---|---|---|
| `user:<id>` | Every signed-in user (own room only) | Own token + notification events |
| `queue:public` | Every authenticated socket | Non-private queue status (token numbers/counts only) |
| `admins` | Admins | Dashboard/queue/counter/service updates |
| `staff` | Staff | Staff-wide updates |
| `counter:<id>` | Staff assigned to that counter | Counter queue + token events |
| `service:<id>` | Assigned staff; customers with an active token in that service | Service queue status |

Clients may request additional rooms with `room:join`, but every request is
authorized against the database — a user can never join another user's
room, the `admins` room, or a counter they are not assigned to.
`room:leave` is allowed only for `service:`/`counter:` rooms.

### Events

All payloads share the shape
`{ event, action, timestamp, serviceId, counterId, token, queue, counter, stats }`
(fields present as relevant). Shared-room token payloads never contain
email, password, QR code, or the owner's user id.

| Event | Audience | Meaning |
|---|---|---|
| `socket:ready` | Connecting socket | Authenticated; lists joined rooms |
| `queue:joined` | Owner + service/public | Token created |
| `queue:position_updated` / `queue:wait_time_updated` | Owner | Position / estimate changed |
| `queue:token_called` / `queue:token_completed` / `queue:token_cancelled` / `queue:token_skipped` | Owner | Own token lifecycle |
| `queue:status_updated` | Service / public | Queue counts and now-serving changed |
| `counter:queue_updated` | Counter room | Waiting list changed |
| `counter:token_called` / `counter:token_completed` / `counter:token_skipped` | Counter room | Counter token lifecycle |
| `counter:status_updated` | Counter / admins | Counter paused/resumed/etc. |
| `admin:dashboard_updated` / `admin:queue_updated` / `admin:counter_updated` / `admin:service_updated` | Admins | Live dashboard aggregates |
| `service:status_updated` | Staff/admins/public as relevant | Service activated/deactivated/edited |
| `staff:assignment_changed` | Affected staff + admins | Counter assignment changed (sockets re-roomed) |
| `settings:updated` | Signed-in clients | System settings changed |
| `notification:new` | Recipient's user room | New persistent notification |

## QR Verification Workflow

1. When a customer joins, the server derives a QR code value as
   `HMAC-SHA256(QR_SECRET, "queueless-qr:<tokenId>:<queueDate>")`
   (base64url) and stores only its SHA-256 hash on the token document.
2. The owner's token response includes `qr: { payload, imageDataUrl,
   issuedAt }`, where the payload is
   `{ "app": "QueueLess", "v": 1, "tokenId": "…", "code": "…" }` — no JWT,
   password, or email. The QR is never included in shared, socket, or
   admin payloads.
3. At the counter, staff open **Scan QR** in the staff console and scan
   with the camera (`html5-qrcode`, needs HTTPS or localhost) or paste the
   payload manually.
4. The client sends `POST /api/queue/verify-qr` with `{ payload }` (or
   `{ tokenId, code }`). The server verifies the hash with a timing-safe
   comparison, checks the staff member's assigned counter serves that
   token's service (admins may verify any service), and rate-limits
   attempts.
5. On success it records `qrVerifiedAt` and increments the verification
   count, returning a minimal token summary (token number, status,
   service, counter, customer name, position). **Queue status is never
   changed by scanning** — staff still call/complete the token explicitly.
6. Errors: invalid/forged code `400`, unknown token `404`, wrong-service
   staff `403`, previous-day (expired) code `410`, cancelled/skipped/
   completed token `409`, too many attempts `429`.

## Notifications

- Created server-side for queue events (joined, position milestones,
  called, completed, cancelled, skipped), counter assignment/status
  changes, announcements, and system messages.
- Stored in MongoDB with a unique deduplication key, so the same event
  processed twice never creates duplicates, and history survives
  logout/refresh.
- Delivered live via `notification:new` to the recipient's `user:<id>`
  room; the bell badge, dropdown, and notifications page read from
  `GET /api/notifications` (paginated, `unreadOnly` filter),
  `GET /api/notifications/unread-count`, and mark-read/delete endpoints.
  Another user's notification id behaves as `404`.
- Optional email copies are sent through Nodemailer when
  `EMAIL_ENABLED=true` and SMTP is configured; failures are isolated and
  never block queue operations.

## Testing

All backend suites run against the **real API and a real MongoDB**
(no mocks for backend behaviour), create uniquely named throwaway
entities, and clean up after themselves, preserving seeded/demo data.
Start MongoDB and the API first (`cd server && npm start`), plus the
client for the E2E route sweep (`cd client && npm run dev`).

| Suite | Command | Tests |
|---|---|---:|
| Auth API | `cd server && npm run test:auth` | 33 |
| Queue API | `npm run test:queue` | 78 |
| Socket.io | `npm run test:socket` | 54 |
| Admin API | `npm run test:admin` | 75 |
| QR / notifications / announcements / analytics | `npm run test:phase8` | 71 |
| Security | `npm run test:security` | 47 |
| Lifecycle scenarios A–G | `npm run test:lifecycle` | 22 |
| Polish (change-password/prefs/queue consistency) | `npm run test:polish` | 47 |
| **All backend** | `npm run test:all` | **427** |
| Frontend unit (Vitest + React Testing Library) | `cd client && npm run test:unit` | 14 |
| Route-sweep E2E (Chrome via CDP) | `cd server && node tests/e2e-phase9.mjs` | 91 |
| **Total** | | **485 passed, 0 failed** |

Coverage highlights:

- **Security (47):** cookie flags, security headers, expired/tampered JWT,
  forged role claim (DB role wins), missing-auth `401` matrix, wrong-role
  `403`, NoSQL injection, XSS payload stored as inert text, malformed JSON,
  oversized body (`413`), evil-origin block, role-escalation attempts,
  cross-user access, QR rate limit, email-failure isolation, and a
  response leakage scan (no hash/secret/stack trace).
- **Lifecycle (22):** sequential tokens/positions/waits, duplicate-active
  `409`, call-next + recalculation, one-serving-per-counter, cancel/skip
  consistency, 10 simultaneous joins → unique contiguous sequences,
  simultaneous conflicting staff calls → exactly one wins, paused counters
  block joining.
- **E2E (91):** four sessions (anonymous/user/staff/admin) sweep every
  route at desktop, tablet, and mobile widths — expected heading, zero
  console errors, no horizontal overflow — plus redirects, form
  validation, dark-mode persistence, and admin search/create flows.

See [TESTING.md](TESTING.md) for suite details and honest limitations
(e.g. camera QR scanning needs a real device + HTTPS; run `npm audit` in
an unrestricted network before deployment), and
[BUG_REPORT.md](BUG_REPORT.md) for the Phase 9 QA findings.

## Deployment

Target topology: **MongoDB Atlas** (database) → **Render** (API +
Socket.io, via the included `render.yaml` blueprint) → **Vercel**
(frontend, via `client/vercel.json` SPA rewrites). Deploy in this order so
each layer knows the previous layer's URL.

### 1. MongoDB Atlas

Create the cluster, database user, and network access as described in
[Database Setup](#database-setup). Keep the connection string ready for
the API host's environment settings.

### 2. API on Render

1. Create a new Render **Blueprint** (or Web Service) from this repository;
   `render.yaml` defines the `queueless-api` service: root directory
   `server`, build `npm install`, start `npm start`, health check
   `/api/health`.
2. The blueprint presets `NODE_ENV=production`, `COOKIE_SAMESITE=none`,
   `QUEUE_TIMEZONE=Asia/Kolkata`, `EMAIL_ENABLED=false`,
   `JWT_EXPIRES_IN=1d`, and `COOKIE_NAME=queueless_token`.
3. Enter the secret values in the Render dashboard (they are marked
   `sync: false` and never stored in Git):
   - `MONGODB_URI` — Atlas connection string
   - `JWT_SECRET` — long random secret
   - `QR_SECRET` — separate long random secret
   - `CLIENT_URL` — your Vercel frontend origin (fill in after step 3,
     then redeploy/restart the API)
   - Optional email: `EMAIL_ENABLED=true` plus `SMTP_HOST`, `SMTP_PORT`,
     `SMTP_SECURE`, `SMTP_USER`, `SMTP_PASS`, `EMAIL_FROM`
4. Deploy and verify `GET https://<your-api>.onrender.com/api/health`
   returns `"database": "connected"`.

> **Cross-site cookies:** because the frontend and API live on different
> domains, the session cookie must use `SameSite=None` **and** `Secure`
> (HTTPS) — the blueprint sets `COOKIE_SAMESITE=none`, and the server
> forces `Secure` in that mode. `CLIENT_URL` must be the exact frontend
> origin or CORS, the origin check, and Socket.io will reject requests.

### 3. Frontend on Vercel

1. Import this repository into Vercel with **Root Directory** set to
   `client`. The included `client/vercel.json` rewrites all routes to
   `index.html` so React Router deep links work.
2. Set the build-time environment variable:
   - `VITE_API_URL=https://<your-api>.onrender.com/api`
   - `VITE_SOCKET_URL` is optional (defaults to the API origin).
3. Deploy, then go back to Render and set `CLIENT_URL` to the exact
   Vercel origin (e.g. `https://<your-app>.vercel.app`) and restart the
   API. If you later add a custom domain, update `CLIENT_URL` to match.

### 4. Seed production/demo data

Run the demo seed once against the production database with strong,
unique passwords supplied through the environment (locally with
`MONGODB_URI` pointing at Atlas, or via your host's shell):

```bash
cd server
# SEED_DEMO_ADMIN_PASSWORD, SEED_DEMO_STAFF1_PASSWORD,
# SEED_DEMO_STAFF2_PASSWORD, SEED_DEMO_USER_PASSWORD must be set
npm run seed:demo
```

The seed is idempotent, never runs on server startup, and refuses to run
without the password variables. Change demo credentials before sharing a
public demo, and remove seed variables from the environment afterwards.

### 5. Post-deployment checks

- `GET /api/health` on the API reports the database as connected.
- Register, log in, join a queue, and confirm live updates arrive
  (Socket.io) and the session survives a page refresh (cookie).
- Log in as staff/admin and verify the console/dashboard, QR scan
  (camera requires HTTPS), and notifications.
- Confirm joining can be toggled from Admin → Settings.

## Screenshots

| Landing page | My token + QR |
|---|---|
| ![Landing page](docs/screenshots/landing.png) | ![My token with QR code](docs/screenshots/my-token-qr.png) |

| Admin overview | Staff console |
|---|---|
| ![Admin overview](docs/screenshots/admin-overview.png) | ![Staff console](docs/screenshots/staff-console.png) |

| Analytics | Notifications |
|---|---|
| ![Admin analytics](docs/screenshots/analytics.png) | ![Notifications](docs/screenshots/notifications.png) |

| Mobile dashboard |
|---|
| ![Mobile dashboard](docs/screenshots/mobile-dashboard.png) |

## Future Enhancements

- **Forgot/reset password** flow with emailed, expiring reset tokens
  (the UI route exists; the backend flow is not yet implemented).
- **Web push notifications** (service worker + VAPID) so customers are
  alerted even when the tab is closed, complementing in-app and email
  notifications.
- **Redis adapter for Socket.io** (and a shared rate-limit store) to run
  multiple API instances behind a load balancer.
- **Appointments + payments:** book a time slot in advance and pay service
  fees online before joining the queue.
- Multi-branch/organization support with per-branch services, counters,
  and admin scoping.
- SMS/WhatsApp notifications for customers without the web app open.
- Estimated-wait improvements using per-counter historical service times
  and time-of-day patterns.

## Author

**Aftab Alam** — B.Tech CSE, AKGEC (2023–2027).

QueueLess was designed and built end to end (database design, REST API,
realtime layer, React UI, security hardening, automated testing, and
deployment configuration) as a full-stack portfolio project.
