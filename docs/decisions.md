# CampusTrack Decisions

**Approved**: 2026-12-13  
**Approved scope**: Phases 0–15, including the core MVP and the planned bonus/enhancement phases.  
**Implementation status**: Feature code is present through Phase 14; Phase 15 hardening/submission work is partially complete. Runtime verification is pending.  
**Runtime verification**: Typecheck, lint, unit/API/UI tests, build, database migration/setup, seed, deployment, and Playwright E2E have not been executed in this workspace.

This document records the implemented architecture and the decisions that materially affect behavior. Where the implementation differs from the earlier plan, the deviation is called out explicitly.

## Product direction

CampusTrack is a single-college asset management system with three server-enforced roles:

- **Admin** — college-wide control, onboarding approvals, users, departments, settings, assets, disposal, imports, reports, activity, final procurement approval, and system configuration.
- **Department Head** — own department only: assets, staff visibility through assignment/transfer selectors, registration, assignments, within-department transfers, reports, verification, reservations, procurement review, warranty, and department-scoped notifications.
- **Staff** — own allotted assets, own requests/bookings/procurement, permitted warranty information, transfer requests for held assets, QR scanning, profile/security, and notifications.

Client-side route guards and hidden controls are convenience layers only. Every protected API route enforces authentication, role, department scope, and/or resource ownership server-side.

## Stack and architecture

- Node.js 22 LTS, strict TypeScript, npm workspaces
- Express 5 API
- PostgreSQL 16+ with Prisma 6.19.3
- React 19, Vite, React Router 7, TanStack Query 5
- Tailwind CSS with local accessible primitives, Lucide icons, Sonner
- Zod 4 shared contracts
- Vitest, React Testing Library, Supertest, Playwright
- Argon2id password hashing and WebAuthn/passkeys
- Docker Compose for local PostgreSQL and Mailpit

The monorepo has three workspaces:

- `shared/` — enums, status unions, pagination/auth/asset schemas, types, INR/date/safe-name utilities
- `server/` — API bootstrap, middleware, Prisma data layer, auth/audit/jobs/mail/SMS libraries, routes
- `client/` — SPA shell, auth context, role guards, role-aware navigation, feature screens, API client

### Plan deviations

- Forms are implemented with controlled React state rather than React Hook Form.
- Charts/stat summaries use local components rather than Recharts.
- Tables/list views use local components rather than TanStack Table.
- CSV parsing/export is implemented locally (`parseCsv`, escaping/result generation) rather than with Papa Parse or `csv-parse`.
- The server does not yet serve the built SPA; development uses Vite and the API on separate origins/during local development.

These deviations reduce dependency surface and are not user-visible.

## Role and authorization matrix

The implemented matrix is authoritative:

| Capability | Admin | Department Head | Staff |
|---|---|---|---|
| Departments, users, settings, approvals | Manage | No | No |
| User directory selectors | All | Own department | Own profile only |
| Assets | College-wide | Own department | Own allotted only |
| Register asset | Yes | Own department | No |
| Edit asset | Yes | Own department | No |
| Dispose/restore asset | Yes | No | No |
| QR labels, single-label download, label sheets | Yes | Own department | No |
| Assign/return | Yes | Own department | No |
| Transfer request | Yes | Own department only | Own held asset only |
| Cross-department transfer approval | Yes | No | No |
| Reports and CSV export | College-wide | Own department | No |
| Activity log and audit notes | Yes | No | No |
| Bulk CSV import | Yes | No | No |
| Physical verification | College-wide | Own department | Assisted scanning only |
| Reservations | All/approve | Own department/approve | Request/cancel own |
| Procurement | Final approval/receive | Review/submit | Submit/track own |
| Warranty | All | Own department | Own allotted assets |
| System settings | Yes | Profile only | Profile only |

Role deviations from the original draft are deliberate:

- Activity Log is Admin-only to match the role matrix. Department Heads no longer receive the activity nav item or dashboard log link.
- QR label generation/download/printing is restricted to Admins and Department Heads. Staff do not receive QR management endpoints or actions.
- Asset disposal/restoration is Admin-only.
- Bulk CSV import is Admin-only.
- A Department Head can register/assign/transfer only within their own department. Only an Admin can request or approve cross-department transfers.
- `/users/directory` is manager-only; Staff cannot enumerate department users.

## Authentication and account lifecycle

- Passwords use Argon2id with a shared policy and safe verification.
- Initial Admin setup consumes a single-use hash derived from `INITIAL_ADMIN_SETUP_CODE`.
- Public registration creates a pending request; approval creates an employee record, a `PENDING_ACTIVATION` user, and a hashed single-use invitation.
- Invitations have expiry, resend, single-use redemption, employee-ID confirmation, contact verification, password setup, and activation.
- Sessions are database-backed. Cookies are HttpOnly, Secure in production, SameSite, and paired with a double-submit CSRF token (`X-CSRF-Token`).
- Session lifetimes slide on activity. `attachSession` refreshes both the session and CSRF cookie expiry while extending the database session, and clears stale cookies.
- Login supports email/employee ID plus password, email/phone OTP, and passkeys. OTPs are hashed, expiring, attempt-limited, and single-use.
- Public OTP requests are restricted to `purpose === 'LOGIN'`; internal purposes cannot be triggered anonymously.
- Password reset supports verified email OTP, one-time recovery codes, and verified recovery contacts. Recovery-contact changes require the current password and verification of the new contact.
- Admins can invite additional Admins. Last-active-Admin protection uses advisory locks and rejects demotion, suspension, or pending activation that would leave no active Admin.
- Session revocation writes an audit record and clears the current session cookies.
- Passkey registration and sign-in require user verification. Credential removal is advisory-locked and transactional. Passkeys are optional; password/OTP remain fallbacks.

### Email, SMS, and local fallback

- SMTP is optional in local development.
- When SMTP/Mailpit is unavailable and `NODE_ENV !== 'production'` and `AUTH_LINK_LOGGING=true`, invitation links, OTP codes, reset codes, and recovery-contact codes are printed to the server console.
- The fallback is rejected in production.
- SMS is disabled by default. The abstraction supports `console` (development) and a JSON `webhook` provider.
- Implemented transactional messages cover invitations, OTP, password/recovery-code reset, and recovery-contact verification.
- Account-status and security-event emails are not implemented; those events remain in-app/audit records.

## Database and invariants

The Prisma schema covers identity, onboarding, authentication, assets, assignments, transfers, history, verification, reservations, procurement, warranty, notifications, audit logs, and settings.

`server/prisma/sql/constraints.sql` adds invariants Prisma cannot express:

- Unique asset codes and opaque public tokens
- One active assignment per asset (partial unique index)
- One pending transfer per asset (partial unique index)
- Non-negative purchase cost and quantity checks
- Valid warranty/service date ordering
- Reservation time-range checks
- PostgreSQL exclusion constraint preventing overlapping active reservations
- Append-only triggers for asset history and audit logs
- Required foreign keys/indexes for scoped queries

### Migrations and seed

- No initial migration directory is checked in.
- `db:setup` runs `prisma migrate dev --name init --skip-seed`, applies `constraints.sql`, then runs the seed.
- `db:reset` first ensures a development migration exists, resets the database, reapplies constraints, and reseeds.
- This is a development workflow. Production requires generated migrations to be reviewed and committed, then applied with `prisma migrate deploy`.
- The seed exits if users already exist. It creates fictional departments, users, categories, assets, assignments, a pending transfer, reservations, procurement, warranty records, a completed verification session, notifications, and audit/history data.
- Demo password: `CampusTrack@2026`.
- The seed avoids creating an approved/upcoming reservation for an asset with a current individual assignment.

## Asset registry and codes

- Asset codes use `DEPARTMENT-CATEGORY-NNN` prefix/counter rows.
- Counter allocation is transactional. The allocator probes for existing codes and advances past collisions, so manually supplied/imported codes cannot permanently block future automatic allocation.
- New assets start `IN_STORE` or `UNDER_REPAIR`. `IN_USE` is reached through assignment.
- Asset updates require `rowVersion`; the API locks the row, compares the version, increments it, writes history, and commits.
- Department/category/status changes are blocked while an active assignment exists.
- Department/category changes are also blocked by active/upcoming/checked-out reservations, and replacement department/category references must still be active.
- Disposal is Admin-only, requires a reason, and is blocked by active assignments and active/upcoming/checked-out reservations.
- Restoring a disposed asset is Admin-only.
- Departments and categories with dependent records are deactivated rather than destructively deleted; deletion is guarded.

## QR, public pages, and scanning

- Each asset gets an opaque public token; public links use `/a/:token`.
- The public API (`/api/public/assets/:token`) projects identity, department, location, status, category, and non-sensitive service dates only. Purchase cost, serial number, internal IDs, and user/assignment data are not exposed.
- Authenticated QR rendering supports SVG and PNG (`?format=png`).
- QR Centre supports selected assets, A4/Letter paper, 2/3/4-column grids, and code/name/department captions. Admin and Department Head only.
- The scanner supports ZXing camera scanning, manual entry, and routing to authenticated asset pages or public pages with permission checks.

## Assignments, transfers, and history

- Assignment creation locks the asset, rechecks availability/status, verifies the assignee is active and role/department-eligible, blocks assigned/booked assets, ends any impossible state, and writes history in one transaction.
- Reservations block individual assignment when they are approved/upcoming, checked out, or overdue. The check does not rely on `endAt` for checked-out/overdue bookings.
- Return closes the active assignment and writes history/audit records.
- Handover acknowledgment is recorded by the receiver or an authorized recorder, with checklist/notes.
- Transfer requests require one active current holder and one pending request per asset. Request creation locks the asset, rechecks the holder and department scope, and blocks active/upcoming/checked-out/overdue reservations.
- Transfer approval locks the asset, revalidates the holder, recipient, recipient department, and Head scope, blocks active/upcoming/checked-out/overdue reservations, validates that the receiving department is still active, closes the old assignment, creates the new assignment, writes history, and notifies participants.
- Staff and Department Heads can transfer only within their scope; cross-department transfer approval is Admin-only.
- Asset history and audit logs are append-only. Audit “notes” are new child entries, never mutations of prior entries.

## Reports, notifications, and activity

- Reports provide role-scoped counts by department/status/category, repairs, costs, allocations, available assets, warranty counts, and filtered CSV exports.
- Staff cannot access report endpoints.
- Notifications are per-user, with unread counts, mark-read/read-all, deep links, and dedupe keys.
- Notification creation uses `createMany(..., skipDuplicates: true)` for dedupe, which is race-safe without aborting a PostgreSQL transaction.
- Audit logging covers authentication, approvals, assets, transfers, verifications, reservations, procurement, warranty, imports, settings, and session/security actions.
- The activity log API and UI are Admin-only. The dashboard still gives Department Heads a department-scoped recent-activity summary without granting log access.
- CSV exports set safe filenames and use authorization scoping.

## Bulk CSV import

- Admin-only.
- Provides a downloadable template with required headers and examples.
- Validates size/type, parses quoted CSV, previews every row, and reports row-specific errors.
- Authoritative validation covers required fields, real calendar dates, required non-negative cost, boolean values, category/department codes, duplicates, optional supplied asset codes, and inactive references.
- Confirmation is explicit; the import is transactional. Result CSV and audit/history records are produced.
- No silent skipping.

## Physical verification

- Admin/Department Head create sessions; Staff can assist with scanning.
- College-wide verification sessions are Admin-only. Department Heads and Staff see and scan only their own department’s sessions; list, detail, scan, and completion checks enforce the same scope.
- The expected asset snapshot excludes disposed and under-repair assets.
- Session start, scan, and complete transitions lock the session row and validate current state.
- Scans are recorded with scope checks, duplicate tracking, and distinct verified counts. Duplicate/out-of-scope scans are preserved for review.
- Completion recomputes the summary inside the lock and writes an audit record.
- CSV export is manager-only and uses the newest in-scope scan per asset.

## Reservations

- Only active, bookable, non-disposed, non-under-repair assets can be requested.
- Assets with active individual assignments or checked-out/overdue bookings are rejected.
- Creation and approval lock the asset and recheck status/availability inside the transaction.
- PostgreSQL exclusion constraints reject overlapping approved reservations.
- Lifecycle: request → approve/reject → checkout → return, plus cancellation and overdue marking.
- The scheduled overdue job is advisory-locked.

## Procurement

- Staff submit requests with department, category, quantity, urgency/priority, reason, estimated cost, and optional replacement asset.
- Department Heads review submitted requests within their own department; only the owning Head can perform the department-stage review. Admins give final approval only after `DEPARTMENT_APPROVED`/`ADMIN_REVIEW`.
- Protected status transitions prevent self-approval and invalid jumps. In a single-Admin demo, a request submitted by that Admin needs a second Admin for final approval rather than self-approval.
- Ordered/received flows record events. Received assets can be registered and linked to the request with normal codes/QR identities.
- Role-scoped lists/details/filters and audit records are implemented.

## Warranty and reminders

- Warranty records store vendor, start/end dates, service provider/contract, next service date, thresholds, and active state.
- Dates are validated as real calendar dates. A combined update that would make the end date earlier than the start date is rejected using the resulting dates, not only the submitted fields.
- Alert counts use database counts, while sample lists are capped for display.
- Reminders select the nearest applicable threshold once per asset/date, then dedupe by record/field/date/threshold/recipient.
- Recipients are active Admins, the owning Department Head, and the current assignee only. Department-wide staff blasts are not used.
- Reminder creation is concurrency-safe and counts only newly created notifications.
- The daily job uses a transaction-scoped advisory lock. A manual Admin trigger exists.
- Optional email delivery is not implemented.

## Scheduled jobs

- Overdue reservation marking runs on startup (after 15 seconds) and every 24 hours.
- Warranty reminders run on the same schedule.
- `runScheduledJobs()` wraps both jobs in a PostgreSQL transaction-scoped advisory lock so only one process runs them.
- The scheduler is process-local; production should run one scheduler or move jobs to a dedicated worker/cron process.

## Security decisions

- Argon2id passwords; no reversible password storage.
- Opaque tokens for sessions, invitations, OTP, recovery, and public links; stored hashed where they are credentials.
- HttpOnly/Secure/SameSite cookies, CSRF double-submit header, CORS locked to `APP_ORIGIN`.
- Helmet headers, request IDs, structured logs, JSON body limits, centralized safe error responses.
- Login verifies the password before disclosing locked/non-active account state. OTP and password-forgot responses use dummy challenge IDs for unknown/inactive users.
- Login lockout, IP/account rate limits, OTP attempt limits, and coarse recovery/admin-action limits.
- OTP/password-reset/recovery-contact verification attempts are claimed with atomic conditional updates, preventing concurrent guesses from exceeding the attempt cap.
- CSRF token and initial setup-code comparisons are timing-safe. Setup and registration endpoints are rate-limited.
- `trust proxy` is enabled only in production; development uses the direct socket address for rate-limit keys.
- Directory/list user projections omit recovery-contact fields for Heads and Staff. Admins and the user’s own profile retain them.
- Staff may view the full asset profile for assets actively allotted to them; the public projection remains cost-, serial-, holder-, and history-free.
- Malformed JSON returns a safe `INVALID_JSON` error. Rate-limit state is pruned and capped to bound memory.
- In-memory rate limiting is intentionally simple for a single API instance. A shared store is required before horizontal scaling.
- Last active Admin protected with advisory locks.
- Production environment validation rejects development/default/placeholder `SESSION_SECRET` and enabled auth-link logging.
- Public projections omit sensitive financial/identity fields.
- Server-side authorization is mandatory; UI hiding is not treated as security.
- Demo data is fictional.

## Dependency security

- Zod 4.6.7+ includes the fix for GHSA-mrhx-c7xc-m3w5.
- Remaining audit findings are dev-only Vitest 3 dependencies (`tinypool`, `@vitest/mocker`) and are not part of the production API/client bundle.
- Do not use `npm audit fix --force` for these findings. A coordinated Vitest/Vite/plugin upgrade must be tested separately.

## Local development rules

- `.env` is ignored; only `.env.example` is committed.
- `.specify/` and `specs/` are intentionally ignored/out of git, per the user’s instruction.
- SMTP/Mailpit may be unavailable locally; the development console fallback keeps invitation/OTP/recovery flows testable when `AUTH_LINK_LOGGING=true`.
- Console delivery must never be enabled in production.
- Use PostgreSQL 16+ locally; Docker Compose provides PostgreSQL and Mailpit.
- The demo reset command destroys local demo data and reseeds.

## Verification status

Not executed in this workspace:

- `npm run typecheck`
- `npm run lint`
- `npm test`
- `npm run build`
- database migration/setup/reset
- seed
- Playwright E2E
- deployment and live smoke tests
- responsive/accessibility/performance passes
- walkthrough recording

Existing automated tests are minimal:

- `shared/src/foundation.test.ts`
- `server/tests/app.test.ts` with `server/tests/helpers/database.ts`
- `client/src/components/ui/ui.test.tsx`
- `client/e2e/foundation.spec.ts` (authored, not run)

The E2E suite covers only the Admin sign-in → dashboard → asset search → reports path, not setup-through-warranty.

A final static security/authorization review was performed over authentication, session/CSRF handling, onboarding, user/directory projections, asset updates and lookup, assignments, transfers, reservations, verification, procurement, warranty, notifications, reports/CSV, imports, and public projections. It produced the hardening fixes recorded above. No dynamic security test, concurrency test, browser permission-denied pass, or runtime smoke test has been executed.

## Deferred and not implemented

- Production Dockerfile/reverse proxy/HTTPS/single-origin SPA serving
- Production migration commit/deployment, backup procedure, monitoring
- Account-status and security-event transactional emails
- Warranty reminder emails
- Full automated acceptance/security/concurrency/performance suites
- Screenshots, demo recording, and walkthrough script
- Distributed rate limiting
- Multi-tenancy, accounting/purchase-order integration, full maintenance ticketing
- `4ARKS_Task_FS-D_Guidelines.pdf` is absent from the workspace

## Assumptions

- One college; no multi-tenancy.
- English UI, INR currency, Asia/Kolkata default time zone.
- Fictional sample data only; no real personal or biometric data.
- Email is primary; SMS is optional.
- Password/OTP remain fallbacks for passkeys.
- Handover acknowledgment is not a legal signature.
- Full maintenance ticketing is excluded; `UNDER_REPAIR` and history are used.
- Procurement is request/receipt tracking, not accounting.
- Seed demo data is not a production migration.
