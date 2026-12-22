# EduPulse

**Role-scoped student information system · React · Express · TypeScript · PostgreSQL · Prisma · Redis**

[![Validation](https://github.com/annantsharmaa/EduPulse/actions/workflows/ci.yml/badge.svg)](https://github.com/annantsharmaa/EduPulse/actions/workflows/ci.yml)

EduPulse is a full-stack portfolio project for an educational institution. Its live workspace connects five roles to real database records instead of simulated dashboards. The project uses fictional demo accounts and is not deployed to an institution.

## Live capabilities

| Role | Working capabilities |
|---|---|
| Student | Personal attendance, assigned subjects and timetable, marks, text assignment submissions and grades, leave requests, fee records, notifications |
| Faculty | Assigned classes, scoped directory, manual attendance, expiring QR/code, marks, publishing assignments and grading submissions |
| HOD | Department-scoped roster, attendance and academics, leave review |
| Admin | Institution-wide directory and academic overview, student account provisioning, fee records and leave review |
| Parent | Linked student's attendance, marks, assignment grades, timetable, leave status and fees; no access to unrelated students |

Attendance QR codes expire after 120 seconds. The QR contains an opaque code which can be scanned using an external QR reader or entered manually. The backend verifies the student is in the assigned subject's department and semester. A repeat check-in never creates a duplicate row or overwrites faculty-marked attendance.

Previous UI proof-of-concept components for AI insights, discussions, module switching, payment actions and other simulated tools remain in source for design reference but are not connected to the live workspace. They are **not** represented as working backend features.

## Architecture

```mermaid
flowchart LR
    Browser[React workspace] --> API[Express /api/v1]
    API --> Auth[JWT + session authorization]
    Auth --> Redis[(Redis session hashes and attendance TTL)]
    API --> Scope[Role and ownership queries]
    Scope --> Prisma[Prisma ORM]
    Prisma --> Postgres[(PostgreSQL)]
```

### Security and data integrity

- Access JWT stays in memory; a rotating refresh JWT is stored in an HttpOnly, SameSite=Strict cookie, Secure in production. Session records are stored as token hashes in Redis.
- Refresh is atomic and single-use. Logout deletes the active session, revoking existing access tokens. Each authenticated request checks the current enabled user and role.
- Admin-only student provisioning, strict Zod validation, bounded queries, login rate limits and sanitized errors.
- Students and parents are scoped by ownership/link, faculty and HOD by department, with faculty mutation restricted to assigned subjects. The system uses department/semester membership, not a full course enrollment model.
- Dedicated HOD role, parent linkage, canonical UTC calendar-day attendance, unique assignment submission and indexed common queries.
- Fees are read-only; no payment gateway, biometric collection, live LLM or external mail integration is provided.
- Legacy attendance rows created with non-midnight timestamps should be reconciled separately before migrating real data. Submission uniqueness migration intentionally fails on pre-existing duplicates instead of deleting or silently combining records.

## Run locally

Requirements: Node.js 22, npm, Docker Compose for local PostgreSQL/Redis (or equivalent local services).

```bash
git clone https://github.com/annantsharmaa/EduPulse.git
cd EduPulse/backend
cp .env.example .env  # on Windows: copy .env.example .env
npm ci
docker compose -f docker-compose.dev.yml up -d
npx prisma generate
npx prisma migrate deploy
npx prisma db seed  # local fictional demo data only
npm run dev
```

In a second terminal:

```bash
cd EduPulse/frontend
npm ci
npm start
```

Open http://localhost:3000. The development proxy forwards `/api/v1` to localhost:5000. For local one-click demo buttons, set `REACT_APP_DEMO_MODE=true` before starting the frontend. Demo seeding is blocked when `NODE_ENV=production`.

| Demo role | Email | Local demo password |
|---|---|---|
| Admin | admin@edupulse.com | Admin@123 |
| Faculty | faculty@edupulse.com | Faculty@123 |
| Student | student@edupulse.com | Student@123 |
| HOD | hod@edupulse.com | HOD@123 |
| Parent | parent@edupulse.com | Parent@123 |

All seed records and credentials are examples for a disposable local database. Do not deploy them to a publicly accessible service. Set strong unique JWT secrets for a non-demo environment.

## API

| Method | Endpoint relative to /api/v1 | Access |
|---|---|---|
| POST | /auth/login | Public, rate limited |
| POST | /auth/refresh-token | Refresh cookie, rotating |
| POST | /auth/logout | Authenticated |
| GET | /auth/profile | Authenticated |
| POST | /auth/register | Admin (student provisioning) |
| GET | /dashboard | Authenticated, scoped |
| GET | /students?search=&page=&limit= | Authenticated, scoped |
| GET | /students/:id | Authenticated, scoped |
| POST | /attendance, /attendance/code | Assigned faculty |
| POST | /attendance/check-in | Enrolled student |
| POST | /academics/marks, /academics/assignments | Assigned faculty |
| POST | /academics/assignments/:id/submit | Scoped student |
| PATCH | /academics/submissions/:id/grade | Assigned faculty |
| POST | /leaves | Student |
| PATCH | /leaves/:id | Admin or scoped HOD |
| PATCH | /dashboard/notifications/:id/read | Notification owner |

`GET /health` is process liveness. `GET /ready` checks PostgreSQL and Redis connectivity.

## Verification

GitHub Actions checks production dependency advisories, validates the frontend production build, runs browser smoke tests and the backend integration suite against actual isolated PostgreSQL 16 and Redis 7 services. Tests cover role-based access, cross-department denial, bad inputs, security boundaries, session replay and logout, scoped academic/leave/attendance writes, provisioning, and notification ownership.

For backend tests, create a **disposable database whose name ends in `_test`**, set `NODE_ENV=test`, and configure `DATABASE_URL`, `REDIS_URL` and distinct test secrets. Run:

```bash
cd backend
npm ci
npx prisma generate
npx prisma migrate deploy
npx prisma db seed
npm run build
npm test
```

Frontend:

```bash
cd frontend
npm ci
npm run build
```

With the disposable backend services configured (including FRONTEND_URL=http://127.0.0.1:3000), run `npx playwright install chromium` and `npm run test:e2e` from the frontend directory. The smoke test exercises all five login routes, attendance-code workflow, refresh and logout.

## Deployment considerations

Serve the production frontend and reverse-proxy `/api/v1` to the backend under the same HTTPS origin. Configure `FRONTEND_URL` to the exact browser origin; if a different origin is needed, confirm same-site cookie behavior and CORS. The Compose file is local development only and binds database ports to loopback. No public deployment, real users, production security assessment, monitoring or payment service has been claimed. Before onboarding real students, add institutional enrollment mapping, automated backups and restore drills, retention and access policies, password-reset workflows, monitoring and independent security review.

## Author

**Annant Sharma** · B.Tech CSE (2028) · Noida International University

[GitHub](https://github.com/annantsharmaa) · [LinkedIn](https://www.linkedin.com/in/annantsharmaa/)
