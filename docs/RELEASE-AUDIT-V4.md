# EduPulse 4: institutional ERP release

This release expands the five role foundation into a full campus operations platform, with deliberately scoped modules rather than mocked controls. It is a portfolio application intended for a single institution per deployment, not yet an institution-approved system or a hosted multi-tenant product.

## Product research and decisions

- [Frappe Education student admission](https://docs.frappe.io/education/student_admission) and [program enrollment](https://docs.frappe.io/education/program-enrollment): separate application review from enrollment, with an auditable transition instead of an unrestricted applicant-to-account path.
- [Frappe course schedule](https://docs.frappe.io/education/course-schedule): operational calendar and scoped course scheduling complement attendance.
- [OWASP ASVS](https://owasp.org/projects/asvs) and [OWASP security program guidance](https://top10.owasp.org/2025/0x03_2025-Establishing_a_Modern_Application_Security_Program/): select and verify application controls; independent review is still necessary.

## Modules

| Module | Real workflow | Guardrails |
|---|---|---|
| Admissions | Stage individual application, CSV preview/import, review, account creation | Admin-only, exact CSV schema, max 50 rows/100 KB, duplicate detection, atomic approval, temporary password never returned |
| Library | Create title & accession-coded copies, issue, return, overdue view | Transaction isolation and unique active-copy loan, read scope for student/guardian |
| Campus helpdesk | Create service ticket, review, notify and cancel | Department HOD sees academic tickets only, owner cancellation pending-only, admin review, no self-resolution |
| Hostel | Rooms, capacity, allocation & release | Scoped records, atomic capacity management, migrate legacy allocations preserving occupancy |
| Transport | Routes, capacity, pickup point, assign/release | Scoped driver contact, no overbooking, no audit of driver phone |
| Campus calendar | Create and archive dated notices/events | Institution-wide or department scope, HOD cannot create for another department |
| UI | Responsive grouped sidebar, compact mobile menu, quick access, dark mode, paginated tables, retries | Keyboard controls, scope enforced at server, no legacy mock dashboard mounted |

## Security review

- Existing MFA, encrypted authenticator secrets, recovery codes, session expiry and server-side RBAC preserved.
- Cross-origin unsafe requests rejected centrally; JSON-only request bodies; no compressed body decoding; pre-parse throttling and no-store/standard response headers on errors.
- Atomic Redis pre-hash login attempts across per-account and per-IP/account budgets and separate public vs authenticated request quotas. Expensive bcrypt operations capped per process and an overload returns retryable 503. Tune quotas for campus NAT and proxy topology.
- Issuing faculty session is checked on QR check-in; single-session logout revokes the QR code.
- Role/IDOR, forged-JWT, cross-origin, invalid-body, injection-like search, resource limit and concurrent request regression cases execute only against isolated fixtures. Stored markup is rendered as text by React and checked in a real Chromium test.
- Read indexes support paginated attendance and dashboard traffic. See guarded `backend/scripts/load-smoke.js` for a reproducible synthetic scale test; use a separate loopback disposable `*_load_test` database and Redis. It is not a real production SLA.

## Deployment and boundaries

Production uses the existing TLS reverse proxy, private database/cache, migration owner and runtime roles, least-privilege permissions, bootstrapped administrator, backups and tested restore. The preview build uses the same UI with a temporary fictional client-side dataset; it is not the Express/PostgreSQL/Redis backend. Do not enter real credentials or records. Its adapter is dynamically gated and excluded from production builds.

Real-school rollout requires an institution-approved privacy and retention policy, accessibility validation, domain/server, backups and monitoring, independently evaluated security and target-specific concurrency tests. HR/payroll, accounting, procurement, payment gateway, external messaging, and multi-tenant segregation are separate future projects; do not advertise them as implemented.

### Measured synthetic read workload

On local PostgreSQL 16.16 and Redis 7.4.2, 5,000 fictional students and 100,000 attendance rows, 20 concurrent clients, 100 requests per endpoint (300 total): all returned HTTP 200. Recorded post-index p95: dashboard summary 170 ms, student roster 58 ms, attendance page 100 86 ms (prior attendance p95 428 ms). This is one environment-specific read benchmark, not a production capacity guarantee or an end-to-end workload with real student traffic.
