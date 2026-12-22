# EduPulse 3 · deeper release hardening

This is a second independent scan of the merged release 2, with a real-browser workflow audit. The previous production smoke pipeline was already green; this pass targets uncovered product, security, scalability and operational gaps.

## Findings and changes

| Finding | Fix |
|---|---|
| Password-only administrator access and account recovery gaps | TOTP authenticator enrollment and password-verified challenge, encrypted secrets, one-use recovery codes, cross-challenge failure/replay controls, mandatory administrator/HOD enrollment by default in production, explicit operator recovery |
| Indefinite sliding refresh and cross-tab cookie races | Absolute session lifetime (30 days by default), Redis session expiry, same-origin Web Locks for cookie-mutating operations where supported, identity and epoch checks even without Web Locks |
| Per-IP login quota exhausted by successful sign-ins at shared network | Redis-backed global budgets keyed to verified user or public IP; separate failed-sign-in account and account/IP throttles |
| Runtime could modify or delete audit events | Append-only permissions for audit and fee ledger events, restricted user and fee record updates/deletion, isolated migration credentials |
| Same student linked to one guardian account only | Explicit many-to-many guardian links, scoped addition/deactivation and backward-compatible backfill |
| One attendance row per student/subject/day | Numbered periods (1–12) with a unique per-period row; atomic batch attendance and expiring period-specific QR |
| Approved leave could not be marked as excused | Faculty can read eligibility without leave reason; medical/duty status requires a matching approved leave; no automatic policy inference |
| Roster validation and academic writes could race enrollment changes | Recheck assignment, eligibility, enrollment and active term within serializable mutations; handle safe retry conflicts |
| Rooms/faculty checked but student timetable conflicts ignored | Validate shared enrolled learners and overlapping semester dates; validate schedule and enrollment mutation orders |
| Past terms remained mutable; no progression | Admin term close/open, current term checks, audited student semester progression and retained history |
| Reused fee transaction references, overwritten original paid reference | Unique new payment/refund events, reference reuse rejected, original payment reference retained and runtime ledger append-only |
| Assignment instructions and response not readable in live UI | Show selected assignment instructions, due time and saved own submission; grade workflow browser-tested |
| Search could show stale records during an outage and retry was ineffective | Request-scoped page results, functional retry, real disabled dependent controls, browser-injected 503 recovery regression |
| Camera stop/start race could return an obsolete code | Bind camera and async detection to the current scanner session; stop and ignore obsolete results |
| Dashboard reloaded 13 redundant queries and large record bodies | Lightweight summary endpoint for active UI, paginated records remain separately scoped; on one reproducible synthetic run summary response was 133 bytes versus 8,554 bytes from the legacy dashboard endpoint, about 98% smaller; 12 parallel local summary requests succeeded. These are not production load-test numbers. |
| Backup corruption and credential upgrade/recovery gaps | SHA-256 backup sidecars, restore verification, preflight, explicit MFA key upgrade, operator recovery with confirmation, log rotation and proxy health check, secured maintenance procedure |

## Verification

- Fresh PostgreSQL database: all 11 migrations applied; real Redis; **29 API tests** including MFA and one-use recovery, authorization scope, term closure, batch and period attendance, guardian links, fee references, timetable conflicts, throttling and absolute expiry.
- Upgrade from the previous seven-migration release: guardian backfill, period and weekday defaults, optional MFA state, and previously stored payment reference preserved.
- Three local Chromium suites: five-role login/QR/cross-tab smoke, deeper actual UI workflow (including controlled 503 retry, administrator provisioning, enrollment, fee changes, faculty submission/grading, student leave, HOD approval, discussions), and authenticator setup/recovery-code use/reuse rejection.
- Production CI exercises encrypted HTTPS deployment, restricted database grants, password recovery with session revocation, mandatory MFA enrollment gate, no demo users, and checksum-verified backup restoration.
- Dependency audits and TypeScript/Vite builds are repeatable on GitHub Actions.

## Limits and operational cautions

This was a scoped engineering audit, not a penetration test. Local and CI fixtures are fictional; there is no deployment with real people or real payment transactions. Institutional permission, explicit enrollment reconciliation, privacy/retention and recovery policies, independent security/accessibility assessment and realistic capacity/load testing are required before a real pilot. TOTP is not phishing-resistant and Web Locks support can vary by browser; identity validation still applies. The central MFA encryption key must be backed up separately from the encrypted database and never exposed to the frontend. Recovery codes are one-time and displayed only at creation; store them securely.

Attendance periods distinguish multiple daily records but do not prove physical presence. Real payment processing, biometric tracking, email delivery, and AI-generated predictions are not implemented. Use the [deployment guide](DEPLOYMENT.md) rather than exposing a development environment.
