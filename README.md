# EduPulse

**EduPulse 4 · institutional ERP and secure campus operations** · React / Vite · Express / TypeScript · PostgreSQL / Prisma · Redis · Docker / Caddy

[![Validation](https://github.com/annantsharmaa/EduPulse/actions/workflows/ci.yml/badge.svg)](https://github.com/annantsharmaa/EduPulse/actions/workflows/ci.yml)
[![Production container smoke](https://github.com/annantsharmaa/EduPulse/actions/workflows/deployment.yml/badge.svg)](https://github.com/annantsharmaa/EduPulse/actions/workflows/deployment.yml)

EduPulse connects five institutional roles to academic and campus operations with explicit enrollment, admissions, library circulation, helpdesk, hostel and transport allocation, institutional announcements, server-side permissions, a responsive UI, audit records and a repeatable HTTPS deployment. This is an independently built portfolio prototype with fictional local demo records, not a system already deployed at a university.

## Start here

- [Production deployment guide](docs/DEPLOYMENT.md): deploy with Docker Compose and Caddy, generate secrets, bootstrap an administrator, backup and verify restore.
- [Release 4 ERP readiness and verification](docs/RELEASE-AUDIT-V4.md): module scope, security controls and reproducible load testing.
- [Release 3 audit and verification matrix](docs/RELEASE-AUDIT-V3.md): newly uncovered issues and verified changes.
- [Previous release audit](docs/RELEASE-AUDIT.md): baseline issues from EduPulse 2.

## Roles and real workflows

| Role | Features |
|---|---|
| Student | Scoped subjects/timetable, QR/code attendance by period, personal attendance/mark history, assignment submissions and grades, leave requests/cancellation, fees, notifications, course discussions, campus calendar, own support requests, library loans, hostel and transport allocation |
| Faculty | Assigned subject search and roster, atomic bulk and period attendance and time-limited QR, named assessments, assignments, feedback/grading, course discussions and descriptive attendance insights, campus calendar, own support requests |
| HOD | Department-scoped academic history/directory, leave review with notification, department discussions and attendance insights, department calendar and scoped academic helpdesk |
| Admin | Account provisioning (student, faculty, HOD, linked parent), account activation/reset and auditing, course/semester/subject/timetable setup, explicit enrollment, semester progression, multi-child guardian links, append-only fee ledger, institution reports, staged admissions and CSV import, library inventory/loans, helpdesk, campus calendar, capacity-controlled hostel rooms and transport routes |
| Parent | Academic history for explicitly linked children, timetable, assignment grades, attendance, fee records and leave status, library loans, calendar, hostel and transport records, without access to unrelated students |

QR attendance uses 120-second codes, verifies enrollment/issuer and never overwrites manually entered attendance. Camera scanning is optional where supported; a manual code works in any supported browser. Course discussions contain plain text and can be archived by in-scope staff. Fee administration records independently verified transactions; it does not take payments. Insights use transparent attendance thresholds, not claims of AI prediction.

## Campus ERP modules

- **Admissions:** validated individual applications and strict CSV preview; up to 50 records are staged atomically, then reviewed with separate account creation and a forced temporary password change.
- **Library:** physical copy accession codes, searchable catalogue, available inventory, due/overdue loans, atomic issue and return with unique active-loan constraint and notifications.
- **Helpdesk:** student/staff tickets, scoped review and status transitions, in-app notifications, explicit cancellation and audit trail.
- **Hostel and transport:** capacity controls, room/route inventory, allocation and release; serializable transactions prevent overbooking. Only linked families can view their assignment.
- **Campus calendar:** department or institution-wide events, notices, deadlines and holidays with access checks and archive. The ERP Workspace groups these with role-specific navigation.
- **Interactive preview build:** `VITE_PREVIEW_MODE=true VITE_DEMO_MODE=true npm run build` intentionally uses fictional, temporary browser-memory data for exploration. It never calls the production API and is not a security test. Neither flag is enabled in production.

## Architecture

```mermaid
flowchart LR
  Client[React / Vite browser] --> Caddy[HTTPS reverse proxy]
  Caddy --> API[Express REST API]
  API --> Auth[Role and enrollment checks]
  Auth --> Redis[(Redis session hashes, rate limits and QR expiry)]
  API --> Prisma[Prisma ORM]
  Prisma --> PG[(Private PostgreSQL)]
  Migration[Migration owner job] --> PG
  PG --> Backup[Backup and restore verification]
```

### Security

- In-memory access tokens, rotating HttpOnly / SameSite refresh cookies (Secure in production), current-role checks, cross-tab identity and stale request protection.
- Forced temporary password change; password reset, disable and sign-out-all revoke existing sessions via database session version. TOTP MFA and one-use recovery codes; encrypted authenticator secret, MFA mandatory for ADMIN/HOD in production by default. Operator recovery requires explicit confirmation.
- Absolute session lifetime (30 days by default), server-verified identity and Redis-backed throttling.
- Explicit subject enrollment and role/ownership filters on all records and mutations. Historical own records survive enrollment changes.
- Input validation, login limits, no-store API responses, scoped audit events, validation for named marks, submissions, leave dates and timetable conflicts.
- HTTPS same-origin production proxy; database/Redis private; separate migration owner and limited CRUD runtime DB credentials; no seed or demo accounts in production.
- Versioned migrations and database constraints; no silent deletion of conflicting legacy records. Historical assessment, attendance and payment references remain intact. Payment/refund references and security audit events are append-only at the runtime database role.
- Vite code splitting, searchable paginated selectors/history, lightweight dashboard summary, CSV export of visible records with spreadsheet formula protection, and retry/error states.

## Local development

Use Node.js 22.12+, npm, Docker Compose (or equivalent local PostgreSQL/Redis).

```bash
git clone https://github.com/annantsharmaa/EduPulse.git
cd EduPulse/backend
cp .env.example .env
npm ci
docker compose -f docker-compose.dev.yml up -d
npx prisma generate
npx prisma migrate deploy
npx prisma db seed      # fictional local data only
npm run dev
```

In another terminal:

```bash
cd EduPulse/frontend
npm ci
npm start
```

Open http://localhost:3000. Vite forwards `/api` to localhost:5000. Enable local quick-login buttons with `VITE_DEMO_MODE=true` before starting Vite; the production container disables them. The backend rejects demo seeding when `NODE_ENV=production`.

| Demo role | Email | Password (local fictional data only) |
|---|---|---|
| Admin | admin@edupulse.com | Admin@123 |
| Faculty | faculty@edupulse.com | Faculty@123 |
| Student | student@edupulse.com | Student@123 |
| HOD | hod@edupulse.com | HOD@123 |
| Parent | parent@edupulse.com | Parent@123 |

The previous simulated widgets in `frontend/src/components/dashboard` and older role-specific UI in `frontend/src/pages/dashboards` are design references only, disconnected from the current app. Do not advertise them as working features.

## Production deployment

Read [DEPLOYMENT.md](docs/DEPLOYMENT.md) first. On a Docker host you control, supply a domain, generate private environment secrets, build the production images and provision the first administrator with a strong password. Caddy handles TLS and same-origin routing; database and cache have no public port. Database migrations run before application health checks.

Never use the demo credentials or local Compose file for publicly accessible environments. No actual external hosting account is required to inspect or test this repository.

## API overview

All endpoints are under `/api/v1`, except `/health` (liveness) and `/ready` (database/cache readiness).

| Area | Endpoints |
|---|---|
| Auth | login, refresh-token, profile, password, logout, logout-all, authenticator setup/enable/verify/disable/recovery codes; admin-only student register |
| Scoped data | dashboard/summary, dashboard (legacy compatibility), students, catalog/subjects, records/{attendance,marks,assignments,submissions,timetable,notifications,fees,leaves}, insights |
| Attendance | attendance, attendance/batch, attendance/eligibility, attendance/code, attendance/check-in |
| Academic | academics/marks, academics/assignments, academics/assignments/:id/submit, academics/submissions/:id/grade |
| Leave | leaves, leaves/:id review, leaves/:id/cancel |
| Discussions | discussions, discussions/:id/replies, discussions/:id/archive |
| Administration | admin/users, per-user status/reset-password/reset-mfa, admin/catalog/options, departments, courses, semesters, subjects, enrollments, guardian links, student progression, semester status, timetable, fees, audit |
| Notifications | dashboard/notifications/:id/read |

Permissions and inputs are enforced by the backend; the UI never grants authority.

| Admissions | admissions, admissions/import/preview, admissions/import, admissions/:id/review |
| Library & helpdesk | services/library/books, services/library/loans, services/requests |
| Campus accommodation/transport | services/hostel/rooms, services/hostel, services/transport/routes, services/transport |
| Calendar | campus/events, campus/events/:id/archive |

## Validate and test

Set test environment to a **disposable** PostgreSQL database ending in `_test`, Redis, distinct JWT secrets and a 64-hex MFA encryption key, `NODE_ENV=test` and (browser tests) `FRONTEND_URL=http://127.0.0.1:3000`.

```bash
cd backend
npm ci
npx prisma validate
npx prisma generate
npx prisma migrate deploy
npx prisma db seed
npm run build
npm test
cd ../frontend
npm ci
npm run build
npx playwright install chromium
npm run test:e2e
```

GitHub Actions executes real database/cache integration tests and browser smoke across role workflows. Production smoke tests build images, checks TLS/SPA/API, verifies least-privilege DB access and tests backup recovery in an isolated CI environment. Audit data is time-sensitive; use `npm audit` for current results.

## Limits and next milestones

Before onboarding real students, obtain institutional approval, confirm actual course enrollments, configure HTTPS domain, backup retention, data access policies and monitoring, and conduct independent security, accessibility and load testing. Neither biometric attendance nor a payment gateway, HR/payroll, procurement/accounting, external email/SMS delivery or model-generated AI predictions are enabled. The application is designed as a single-institution deployment; do not treat it as a multi-tenant SaaS. A real pilot, accessibility review, independent penetration test and institution-specific data protection and load requirements remain before onboarding real students. Don't imply EduPulse has real institutional users, real payments, cloud adoption or zero possible vulnerabilities.

## Author

**Annant Sharma** · B.Tech CSE (2028) · Noida International University

[GitHub](https://github.com/annantsharmaa) · [LinkedIn](https://www.linkedin.com/in/annantsharmaa/)
