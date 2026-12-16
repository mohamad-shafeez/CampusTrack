<div align="center">

# 🎓 CampusTrack

**QR-based college asset management — know what the college owns, where it is, and who holds it.**

**[🌐 Live Demo](https://campustrack-9kyw.onrender.com)** · **[🎥 Walkthrough Video](https://drive.google.com/file/d/1vao2WsiU6HA3RUZoKcJxSq8Mgt3WYT4f/view?usp=sharing)**

<sub>The image above is a design showcase; see the <a href="https://drive.google.com/file/d/1vao2WsiU6HA3RUZoKcJxSq8Mgt3WYT4f/view?usp=sharing">walkthrough video</a> and <a href="https://campustrack-9kyw.onrender.com">live demo</a> for the running application.</sub>

</div>

CampusTrack is a single-college asset management system for **Admin**, **Department Head**, and **Staff** roles. It combines controlled account onboarding, a QR-enabled asset register, accountable assignments and transfers, reports, physical verification, shared-equipment reservations, procurement tracking, and warranty reminders in one role-scoped web application.

Implemented as an npm-workspaces monorepo:

| Folder | What it holds |
| --- | --- |
| `client/` | React 19 single-page application |
| `server/` | Express 5 API and Prisma data layer |
| `shared/` | Shared enums, Zod contracts, types, and formatting utilities |

---

## 📑 Table of contents

* [Quick start](#-quick-start)
* [Demo accounts](#-demo-accounts)
* [Current status](#-current-status)
* [Features: done and not done](#-features-done-and-not-done)
* [Why it is designed this way](#-why-it-is-designed-this-way)
* [Data model](#-data-model)
* [Stack](#-stack)
* [Main workflows](#-main-workflows)
* [Validation and tests](#-validation-and-tests)
* [Security properties](#-security-properties)
* [Production container](#-production-container)
* [Project layout](#-project-layout)
* [Known gaps and deferred scope](#-known-gaps-and-deferred-scope)
* [Assumptions and limitations](#-assumptions-and-limitations)
* [What I would do with more time](#-what-i-would-do-with-more-time)
* [Troubleshooting](#-troubleshooting)

---

## 🚀 Quick start

### Prerequisites

* Node.js 22+ and npm 10+ (`node --version`, `npm --version`)
* Docker Desktop, or PostgreSQL 16+ running locally
* Optional: Mailpit for local email capture
* Windows `cmd.exe` commands below assume the repository is at `D:\projects\CampusTrack`

### Setup steps

<table> <tr> <th>Windows (cmd.exe)</th> <th>macOS / Linux</th> </tr> <tr> <td>

```bat
cd /d D:\projects\CampusTrack
if not exist .env copy .env.example .env
npm install
docker compose up -d postgres mailpit
npm --prefix server run db:setup
npm run dev
```

</td> <td>

```bash
cd CampusTrack
cp -n .env.example .env
npm install
docker compose up -d postgres mailpit
npm --prefix server run db:setup
npm run dev
```

</td> </tr> </table>

Open:

| What | URL |
| --- | --- |
| 🖥️ Web app | http://localhost:5173 |
| ❤️ API health | http://localhost:4000/api/health |
| 📬 Mailpit inbox | http://localhost:8025 |

`package-lock.json` includes the final server, browser, Prisma, and native dependencies. Use `npm ci` for reproducible installs; run `npm install` only after dependency changes.

<details> <summary><b>⚙️ Environment variables</b></summary>

* `.env` is ignored by git and must never be committed. `.env.example` is the committed template.
* `DATABASE_URL` is the authoritative database connection string. The Docker defaults are database/user/password `campustrack` on `localhost:5432`.
* Generate a unique `SESSION_SECRET` for every environment. Production startup rejects the development fallback and the `.env.example` placeholder.
* `APP_ORIGIN`, `WEBAUTHN_ORIGIN`, and the Vite/API origins must match the URL used in the browser.
* `CLIENT_DIST_DIR` optionally points the production server at the built client directory. The default is `../client/dist` relative to the server working directory.
* `SEED_DEMO_DATA=true` optionally runs the idempotent demo seed on container startup when no users exist yet.
* In local development only, `AUTH_LINK_LOGGING=true` prints invitation links and OTP codes to the server console when SMTP/Mailpit is unavailable. Console delivery is rejected in production.
* `SMS_PROVIDER=disabled` by default. `console` prints SMS codes in development; `webhook` posts JSON to `SMS_API_URL`.
* `INITIAL_ADMIN_SETUP_CODE` enables `/setup` on a database with no Admin. The seed already creates a demo Admin, so the seeded workflow uses the demo password instead.

If `.env` was just copied and still contains the placeholder:

```bat
node -e "const fs=require('fs'),c=require('crypto');const p='.env';let s=fs.readFileSync(p,'utf8');s=s.replace(/^SESSION_SECRET=.*$/m,'SESSION_SECRET='+c.randomBytes(48).toString('base64url'));fs.writeFileSync(p,s);console.log('SESSION_SECRET updated')"
```

</details>

<details> <summary><b>🗄️ Database setup and reset</b></summary>

Create/apply the development migration, add the SQL constraints/triggers, and seed demo data:

```bat
cd /d D:\projects\CampusTrack
npm --prefix server run db:setup
```

Reset to a clean demo database (destructive):

```bat
cd /d D:\projects\CampusTrack
npm --prefix server run db:reset
```

Notes:

* The initial migration is committed at `server/prisma/migrations/20261214065030_init/migration.sql`.
* The seed is idempotent and exits cleanly when users already exist. Use `db:reset` for a clean demo dataset.
* Critical indexes, checks, exclusion constraints, and append-only triggers live in `server/prisma/sql/constraints.sql` and are applied by both setup commands and the production container entrypoint.
* PostgreSQL 16+ is required for the exclusion constraints and triggers.

</details>

---

## 🔑 Demo accounts

All seeded accounts use the password:

```text
CampusTrack@2026
```

| Role | Name | Email | Department |
| --- | --- | --- | --- |
| 👑 Admin | Ananya Rao | `admin@campustrack.local` | Administration |
| 🏛️ Department Head | Rahul Menon | `head.cse@campustrack.local` | Computer Science |
| 🏛️ Department Head | Meera Iyer | `head.ece@campustrack.local` | Electronics |
| 👤 Staff | Shafeez Ahmed | `staff@campustrack.local` | Computer Science |
| 👤 Staff | Priya Nair | `priya@campustrack.local` | Computer Science |
| 👤 Staff | Arjun Das | `arjun@campustrack.local` | Electronics |

Seeded assets include `CSE-LAP-001`, `CSE-PROJ-001`, `CSE-CAM-001`, `CSE-LAP-003`, `ECE-LAB-001`, and `LIB-LAP-001`.

> All data is fictional sample data. No real personal or biometric data is used anywhere.

---

## 📍 Current status

All core, bonus, and extra feature areas are implemented, tested, and **deployed live on Render** at **[campustrack-9kyw.onrender.com](https://campustrack-9kyw.onrender.com)** with a managed PostgreSQL 16 database.

Delivered implementation and verification:

* PostgreSQL 16 schema, critical SQL invariants, append-only history/audit triggers, and idempotent demo seeding
* Password, OTP, recovery-code, invitation, and WebAuthn passkey authentication
* Database-backed sessions, CSRF protection, rate limiting, last-Admin protection, and server-enforced RBAC
* Admin, Department Head, and Staff workspaces with server-enforced department and ownership isolation
* Asset registry, asset codes, opaque QR identities, public vs. authenticated scan pages, printable label sheets, and camera/manual QR scanning
* Transactional, row-locked assignments, returns, handover acknowledgment, transfers, and immutable history
* Reports, CSV exports, notifications, and an Admin-only audit log
* Admin-only bulk CSV import with preview, row-level validation, and atomic commit
* Physical verification with snapshot expected assets, duplicate-scan deduplication, and missing/out-of-scope tracking
* Shared-equipment reservations with checkout/return, overdue detection, and DB exclusion-constraint overlap protection
* Three-step procurement workflow (Staff → Department Head → Admin) and warranty/service reminders
* **22 unit/API/integration tests** (including concurrent assignment race, append-only trigger rejection, cross-department denial, and duplicate verification scan tests), **2 Playwright E2E role-flow specs**, and **GitHub Actions CI** with a live PostgreSQL 16 service

---

## ✅ Features: done and not done

| Area | Status | Notes |
| --- | --- | --- |
| Assets with unique code + QR | ✅ Done | Codes like `CSE-LAP-001`; opaque public token for QR |
| Printable QR label sheets | ✅ Done | 2/3/4 columns, A4/Letter |
| Public vs. authenticated asset page | ✅ Done | Public shows safe basic fields only |
| Allotment, return, transfer | ✅ Done | Transactional, row-locked |
| Immutable history | ✅ Done | Enforced by database triggers |
| Role-based access (Admin / Head / Staff) | ✅ Done | Enforced on the server |
| Reports + CSV export | ✅ Done | Scoped by role |
| **Bonus:** bulk CSV import | ✅ Done | Preview, row-level errors, explicit confirm |
| **Bonus:** physical verification | ✅ Done | Snapshot, duplicate-scan safe, not-found list |
| Extra: shared-equipment reservations | ✅ Done | Overlap prevented by a database constraint |
| Extra: procurement requests | ✅ Done | Staff → Dept Head → Admin |
| Extra: warranty and service reminders | ✅ Done | In-app notifications |
| Passkey (WebAuthn) login | ✅ Done | Works on `https://` and `localhost` |
| Public deployment (live link) | ✅ Done | Live on Render ([campustrack-9kyw.onrender.com](https://campustrack-9kyw.onrender.com)) with managed PostgreSQL |
| Core E2E & integration test suite | ✅ Done | 22 unit/API/integration tests + 2 Playwright E2E role-flow specs |
| Warranty & security-event emails | ⏸️ Deferred | In-app warranty notifications and auth invite/OTP/recovery emails are live; extra email alerts out of core scope |

---

## 🧠 Why it is designed this way

The rules that matter most are enforced **in PostgreSQL itself**, not just in application code, so a bug, a double-click, or a race cannot break them.

| Rule | How it is enforced |
| --- | --- |
| An asset has at most one current holder | Partial unique index on active assignments + row lock (`FOR UPDATE`) in the transfer transaction |
| History can never be edited or deleted | `BEFORE UPDATE OR DELETE` triggers on `asset_history` and `audit_logs` |
| Two bookings can't overlap | Exclusion constraint on `tstzrange(startAt, endAt)` per asset |
| One open transfer per asset | Partial unique index on pending transfer requests |
| No negative costs, no end-before-start dates | `CHECK` constraints |
| A Department Head can't see another department | Server-side scope checks on every route, not hidden buttons |
| Public QR pages leak nothing private | Random token + a whitelisted projection (no cost, serial number, or holder) |

---

## 🗺️ Data model

Core relationships (simplified):

```mermaid
erDiagram
    DEPARTMENT ||--o{ USER : has
    DEPARTMENT ||--o{ ASSET : owns
    ASSET_CATEGORY ||--o{ ASSET : classifies
    ASSET ||--o{ ASSET_ASSIGNMENT : "held through"
    USER ||--o{ ASSET_ASSIGNMENT : "assigned to"
    ASSET ||--o{ ASSET_HISTORY : "append-only log"
    ASSET ||--o{ ASSET_RESERVATION : "booked as"
    ASSET ||--o| WARRANTY_RECORD : covered_by
    ASSET ||--o{ VERIFICATION_SCAN : "scanned in"
    VERIFICATION_SESSION ||--o{ VERIFICATION_SCAN : contains
    PROCUREMENT_REQUEST ||--o{ ASSET : "registers on receipt"
```

---

## 🧰 Stack

* **Frontend:** React 19, TypeScript (strict), Vite, React Router, TanStack Query, Tailwind CSS
* **Backend:** Node.js 22, Express 5, Prisma 6, PostgreSQL 16+
* **Auth & Security:** Argon2id, database sessions, CSRF double-submit tokens, hashed opaque tokens, WebAuthn passkeys
* **Validation & Testing:** Zod 4 shared contracts, Vitest, React Testing Library, Supertest, Playwright
* **Infrastructure:** Docker Compose (local PostgreSQL + Mailpit), production multi-stage Dockerfile, Render Web Service + managed PostgreSQL, GitHub Actions CI

---

## 🔄 Main workflows

### Onboarding and authentication

1. A fresh database without an Admin uses `INITIAL_ADMIN_SETUP_CODE` at `/setup`.
2. Visitors request Department Head or Staff accounts at `/register`; Administrators approve or reject requests.
3. Approval creates a pending account and a hashed, single-use invitation. Administrators can resend invitations.
4. The invitation is redeemed at `/invitation?token=...` with employee-ID confirmation, contact verification, and password setup.
5. Sign-in supports password, email/phone OTP, and registered passkeys. Password reset supports email OTP, recovery codes, and verified recovery contacts.
6. Sessions are database-backed, HttpOnly, SameSite cookies with CSRF double-submit tokens. Session and CSRF cookie lifetimes are refreshed with the sliding database session.
7. Administrators can invite additional Admins. Demotion, suspension, or pending activation is rejected if it would leave no active Admin.

### Role boundaries

| Capability | Admin | Department Head | Staff |
| --- | --- | --- | --- |
| Manage departments, users, settings, approvals | Yes | No | No |
| View/edit assets | College-wide | Own department | Own allotted assets only |
| Register assets | Yes | Own department | No |
| Dispose/restore assets | Yes | No | No |
| QR labels and label sheets | Yes | Own department | No |
| Assign, return, transfer | College-wide | Own department (within-department transfers) | Request transfer of own asset; cross-department approval |
| Reports and CSV export | College-wide | Own department | No |
| Activity log | Yes | No | No |
| Bulk CSV import | Yes | No | No |
| Physical verification | College-wide | Own department | Assisted scanning only |
| Reservations | All/approve | Own department/approve | Request/cancel own |
| Procurement | Final approval/receive | Review/submit | Submit/track own |
| Warranty | All | Own department | Own allotted assets |
| System settings | Yes | Profile only | Profile only |

Server authorization is authoritative. Client route guards and hidden actions are convenience layers, not the security boundary.

### Asset lifecycle

* Asset codes use `DEPARTMENT-CATEGORY-NNN` counters and skip collisions caused by manually supplied/imported codes.
* New assets start `IN_STORE` or `UNDER_REPAIR`; the assignment action sets `IN_USE`.
* Assets can be edited with optimistic locking (`rowVersion` required on update).
* Disposal is Admin-only, requires a reason, and is blocked while an active assignment or active/upcoming reservation exists.
* Assignments and transfers reject assets with active/upcoming reservations, and assignments reject checked-out/overdue bookings.
* Transfer approval locks the asset, closes the current assignment, validates the receiving department is active, creates the receiving assignment, and appends history atomically.
* Asset history and audit logs are append-only at the database level. Audit notes are new log entries, not edits.

### QR and public pages

* Each asset has an opaque public token. Public URLs use `/a/:token`; the safe API projection is `/api/public/assets/:token`.
* Public pages expose identity, department, location, status, category, and non-sensitive service dates only.
* Authenticated QR endpoints render SVG by default and PNG with `?format=png`.
* QR Centre supports selected assets, 2/3/4-column grids, A4/Letter paper, and printable code/name/department captions.
* The scanner supports camera scanning, manual code entry, and navigation to authenticated/public asset pages.

### Imports, verification, reservations, procurement, and warranty

* **CSV import (Admin):** template download, upload, row preview, row-specific validation, explicit confirmation, transactional creation, and result CSV. Dates are validated as real calendar dates; cost is required; booleans must be valid; duplicates and oversized/malformed files are rejected.
* **Physical verification:** creates a snapshot of in-scope assets, excludes disposed/under-repair assets, locks session transitions, tracks duplicates/out-of-scope scans, and restricts CSV export to managers.
* **Reservations:** rejects disposed/under-repair/non-bookable/individually assigned assets, uses an exclusion constraint for overlapping active reservations, and supports approval, checkout, return, cancellation, and overdue detection.
* **Procurement:** Staff submit requests, Department Heads review, and Admins give final approval, record ordering/receipt, and register received assets linked to the request.
* **Warranty:** records vendor, coverage dates, service provider/contract, next service, thresholds, and active state. Alerts are role-scoped. Reminder jobs select the nearest applicable threshold once per target date, notify only Admins, the owning Department Head, and the current assignee, and deduplicate safely under concurrency.

### Scheduled jobs

`startScheduledJobs()` runs shortly after startup and every 24 hours. Overdue-reservation marking and warranty reminders run inside a PostgreSQL transaction-scoped advisory lock so only one worker executes them. Administrators can also trigger warranty reminders manually from the warranty screen.

---

## 🧪 Validation and tests

Run from the repository root:

```bat
cd /d D:\projects\CampusTrack
npm run lint
npm run typecheck
npm test
npm run build
```

All four commands pass (including in GitHub Actions CI against `postgres:16`). The client build emits non-blocking Rollup comment and large-chunk warnings.

**Test breakdown (22 unit/API/integration + 2 Playwright E2E):**

* **Shared (`10`):** Zod contracts, date/currency/code formatting, and validation rules
* **Server API & Real-Life Integration (`8`):** Auth/RBAC + `server/tests/real-life.test.ts` covering concurrent assignment race (`409`), `asset_history` PostgreSQL trigger rejecting `UPDATE`/`DELETE`, cross-department isolation, and duplicate verification scan deduplication
* **Client (`4`):** Component and UI state tests
* **Playwright E2E (`2`):** Admin sign-in → dashboard → asset search → reports/export, and Department Head sign-in → dashboard → permitted navigation groups

<details> <summary><b>🎭 Playwright E2E</b></summary>

```bat
cd /d D:\projects\CampusTrack
npm --prefix client run test:e2e
```

E2E prerequisites:

* PostgreSQL is running and the demo database is seeded.
* Ports `4000` and `5173` are free, or existing dev servers are healthy.
* The Admin demo account and seeded asset `CSE-LAP-001` exist.
* Google Chrome is installed (config uses `channel: 'chrome'`). Set `PLAYWRIGHT_CHANNEL=msedge` or `PLAYWRIGHT_CHANNEL=chromium` where appropriate.

</details>

> **Known issue:** `npm audit` reports 7 advisories (1 moderate, 4 high, 2 critical), all in development and CLI tooling (`vitest`, `tinypool`, and the Prisma CLI's config dependencies). They are not part of the runtime request path. `npm audit fix` (non-breaking) was applied; the remainder require major-version upgrades (Vitest 5, Prisma 7) that were deliberately deferred to avoid destabilising the build.

---

## 🛡️ Security properties

<details> <summary><b>Expand the full list</b></summary>

* Argon2id password hashes; opaque session, invitation, OTP, recovery, and public tokens are hashed at rest where applicable.
* Secure HttpOnly cookies, SameSite, timing-safe CSRF double-submit (`X-CSRF-Token`), login/OTP/recovery rate limits, account lockout, and session revocation.
* Login reveals locked/non-active account state only after the password is verified. OTP and password-forgot requests return dummy challenge IDs for unknown users to reduce enumeration.
* OTP, password-reset, and recovery-contact verification attempts are claimed atomically under the database attempt limit, so concurrent guesses cannot bypass the cap.
* Server-side role, department, and resource-ownership checks on every protected route. Assignment and transfer transactions lock the asset, recipient, and holder state and revalidate active users, department scope, and reservations.
* Last-active-Admin protection under advisory locks.
* PostgreSQL constraints for unique asset codes/tokens, one active assignment, one pending transfer, non-negative money, valid date ranges, and overlapping reservation prevention.
* Append-only asset history and audit logs enforced by triggers.
* Public API projections omit purchase cost, serial number, and internal identifiers. Directory/list responses omit recovery-contact fields for Heads and Staff.
* Production startup rejects weak or placeholder `SESSION_SECRET`, enabled console auth-link logging, and invalid environment configuration.
* Rate limits are pruned and capped to bound process memory. The in-memory store is suitable for a single API instance; use a shared store before horizontal scaling.

</details>

---

## 🐳 Production container

The `Dockerfile` builds the shared contracts, API, and client, then runs a single Node service that serves both `/api` and the built SPA. The container entrypoint (`server/docker-entrypoint.sh`) applies Prisma migrations, applies `sql/constraints.sql`, optionally seeds demo data when `SEED_DEMO_DATA=true`, and starts the server.

Build the image from the repository root:

```bat
cd /d D:\projects\CampusTrack
docker build -t campustrack:local .
```

Run it with a production environment file:

```text
NODE_ENV=production
PORT=4000
APP_ORIGIN=https://assets.example.edu
WEBAUTHN_ORIGIN=https://assets.example.edu
WEBAUTHN_RP_ID=assets.example.edu
DATABASE_URL=postgresql://user:password@host:5432/campustrack?schema=public
SESSION_SECRET=<at-least-32-random-characters>
AUTH_LINK_LOGGING=false
SEED_DEMO_DATA=true
```

```bat
docker run --rm --name campustrack -p 4000:4000 --env-file .env.production campustrack:local
```

Notes:

* Put the container behind a TLS-terminating reverse proxy (e.g., Render); production session cookies are marked `Secure`.
* The database role must be able to apply migrations and create the `btree_gist` extension.

---

## 🗂️ Project layout

```text
client/
  e2e/                 Authored Playwright tests
  src/
    app/               Router and providers
    components/        UI primitives and domain components
    context/           Authentication context
    layouts/           Responsive application shell
    pages/             Role-scoped feature screens
    services/          API client
server/
  prisma/
    schema.prisma      Prisma models/enums
    sql/               Critical PostgreSQL constraints and triggers
    seed.ts            Fictional demo data
  src/
    config/            Environment validation
    lib/               Auth, audit, jobs, mail, SMS, Prisma helpers
    middleware/        Errors and request context
    routes/            API routers
    utils/             Logging and errors
  tests/               API and real-life integration tests
shared/
  src/                 Enums, Zod contracts, types, formatting
docs/
  decisions.md         Scope, architecture, invariants, deviations
  ui-showcase.png      Design showcase image
```

---

## ⚠️ Known gaps and deferred scope

* **E2E & scale coverage:** Automated E2E covers 2 core role flows alongside 22 unit/API/integration tests. A full setup-through-warranty E2E suite, an accessibility audit, and a 500-asset load pass remain deferred.
* **Additional email notifications:** Auth invitation, OTP, and password-reset emails are implemented; warranty-reminder emails and account-status/security-event emails are deferred (warranty reminders work via in-app notifications and audit records).
* **Single-instance infrastructure:** Rate limiting and the job scheduler are process-local.
* **Dev-tooling audit advisories:** 7 `npm audit` advisories remain in dev/CLI packages only (`vitest`, `tinypool`, `@prisma/config`); none affect the production runtime path.
* **Passkeys:** Require a compatible authenticator and a secure origin (`https://` or `localhost`).

---

## 📝 Assumptions and limitations

* The brief specifies **Admin, Department Head, and Staff** roles; the Owner role is represented by **Admin**.
* Single college; no multi-tenancy.
* English UI, INR currency, `Asia/Kolkata` default time zone.
* Fictional sample data only; no real personal or biometric data.
* Handover acknowledgment is a lightweight accountability record, not a legal signature.
* Maintenance is represented by `UNDER_REPAIR` status and history rather than a full ticketing system.
* Procurement tracks requests and received assets without accounting/purchase-order ERP integration.
* SMS is optional and disabled unless configured.

---

## 🔭 What I would do with more time

* Configure production SMTP (e.g., Resend/SES) and add warranty-reminder and security-event transactional emails.
* Expand automated tests to a full setup-through-warranty E2E suite, broader concurrency tests, an accessibility pass, and a 500-asset performance pass.
* Replace the process-local rate limiter and job scheduler with Redis so the API can scale horizontally.
* Upgrade development tooling past the remaining advisories (Vitest 5, Prisma 7) with a full regression pass.
* Code-split the client bundle to eliminate the Rollup large-chunk warning.
* Integrate procurement with purchase orders and accounting, and add a full maintenance ticketing workflow.

---

## 🩺 Troubleshooting

* **Database connection failed:** confirm `docker compose ps` shows PostgreSQL healthy and `DATABASE_URL` matches the Docker credentials.
* **Prisma client missing/stale:** run `npm --prefix server run db:generate` after schema changes, or rerun `db:setup`.
* **OTP or invitation not received:** check Mailpit at http://localhost:8025; if SMTP is unavailable in development, set `AUTH_LINK_LOGGING=true` and read the server console.
* **E2E cannot start:** stop stale processes on ports 4000/5173, ensure Google Chrome is installed (the config uses `channel: 'chrome'`), and reseed the demo database.
* **Integration tests time out or cannot connect:** make sure PostgreSQL is running (`docker compose up -d postgres`) and the database has been set up with `db:setup`.
* **Login redirects/cookies fail:** `APP_ORIGIN`, `WEBAUTHN_ORIGIN`, the browser URL, and cookie settings must use the same host and scheme.
* **Reset required:** `npm --prefix server run db:reset` destroys and reseeds the local demo database.