# Release audit: EduPulse 2

This audit reviewed active API routes, frontend workflows, database migrations, local/production connectivity, dependency advisories, permissions and failure paths. It is not an independent penetration test or a guarantee that no bugs remain.

| Finding | Impact | Remediation |
|---|---|---|
| Refresh cookie shared across tabs could replay a request under a different account | Cross-account data exposure | Session epoch and expected-user checks; reject stale responses; cross-tab change notifications |
| Refresh/network failure behaved as logout | Connectivity and misleading state | Separate connection failure and retry state; revoke local session only for session rejection |
| Reverse proxy not configured for rate limits | Shared IP could exhaust quota | Explicit single trusted proxy hop, isolated API, sanitized forwarded headers, Redis login throttling |
| No credential change or session-wide revocation | Stolen tokens remained valid | HttpOnly rotation, session-version checks, password change, admin reset/disable, sign out all devices |
| Temporary passwords usable indefinitely | Account takeover risk | Mandatory first-login password change for provisioned accounts |
| Login timing revealed account existence | Account enumeration | Constant bcrypt work for missing/inactive users |
| Department and semester substituted for actual enrollment | Cross-course access and missing historical records | Explicit enrollment table and backfill, admin management, scoped academic mutations, retain personal history |
| Dashboard roster capped at 50 and subject selectors at 100 | Legitimate faculty actions blocked | Server-paginated searchable subject and roster controls |
| Old assignments and arbitrary ordering hid current work | Incorrect UI | Paginated records, deadline ordering, full date/time display |
| Refresh races and shared state across independent forms | Stale requests/incorrect class or student | Generation guard, request cancellation, isolated form states and reset/pre-fill grading |
| Attendance day was UTC | Incorrect day in India near midnight | Configurable institution timezone; calendar date validation |
| QR remained usable after issuer disable or credential change | Attendance integrity | Verify issuer role, current session version, enrollment, expiry; idempotence |
| Repeated mark writes created duplicates | Academic data integrity | Named assessment uniqueness and upsert; migrate historic marks without collapsing them |
| Changed assignment resubmission silently succeeded | Misleading UI | Identical submissions idempotent; differing repeat returns 409 |
| Leave requests could overlap and not be cancelled | Workflow reliability | Serializable overlap check, scoped cancellation, review notification |
| Fee/payment mock behavior | Financial accuracy | Auditable manual ledger with explicit state transitions, reference required for paid/refunded, no payment gateway or inferred receipt |
| No real administration/security trail | Operational gap | Provision staff/parents, activate/disable, academic setup/enrollment/timetable, audit event log, fee record management |
| Data pages were bounded without pagination | Unusable at scale | Paginated history, scoped search, current-page CSV export with formula safeguards |
| CRA legacy build tooling | Outdated/deprecated dependencies and slow build | Vite, lazy-loaded role features, reduced-motion CSS, audited lockfiles |
| No production topology, HTTPS or recovery procedure | Unsafe deployment | Caddy, non-root API, private PostgreSQL/Redis, separate migration owner/runtime credentials, bootstrap, health/readiness, verified backup restore workflow |

**Important limits:** legacy implicit enrollment backfill preserves old scope; administrator must reconcile with actual institutional enrollment before publishing records. The system does not establish classroom presence (codes can be shared); a QR/code is a short-lived participation mechanism. Multi-device sessions remain separate until revoked; refreshing can extend a session. Course discussions store plain text and support staff archiving, not automated content moderation. Attendance insights are descriptive heuristics, not predictions. No biometric collection, card payment, cloud email provider, independent accessibility/security audit, capacity/load test, or real institution pilot has been performed. Do not activate a real student environment before institutional policy, data retention, network, and security review.

## Validation

- Fresh and upgrade migrations, including preservation of historical marks and enrollment backfill.
- Real PostgreSQL and Redis API integration tests: authentication, role/ownership scope, password changes and revocation, academic actions, admin setup, enrollment/history, forum moderation, fee records, audit visibility, notifications and leave conflict/cancellation.
- Browser smoke: five roles, subject QR/check-in, refresh and logout, linked parent scope and cross-tab cookie identity mismatch.
- Production container workflow: build images, run HTTPS stack only on localhost, no demo users, restricted runtime DB role, bootstrap first admin, verify API and backup restoration into disposable DB.
- Full dependency audit at release time and repeatable clean installs (advisory data changes over time).

See [Deployment](DEPLOYMENT.md) for hosting setup, secrets, backups and operational checks.
