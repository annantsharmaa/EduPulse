# EduPulse ERP security and scalability verification

This report covers targeted, **authorized tests against an isolated local instance and fictional fixtures**, not a third-party penetration test, OWASP certification, or a promise that all attacks are prevented. The review used the [OWASP ASVS](https://owasp.org/projects/asvs/) and [OWASP API Security Top 10](https://owasp.org/API-Security/) as risk checklists.

## Corrected weaknesses

| Risk | Correction | Regression evidence |
|---|---|---|
| Cross-origin request forgery | Central unsafe-method origin and Fetch Metadata rejection before processing, in addition to exact-origin CORS and Strict refresh cookies | Foreign and null origins and cross-site form submissions denied; legitimate configured-origin calls succeed |
| Request resource exhaustion | JSON only, compressed request bodies rejected, 128 KiB body bound, throttle before parser, bounded header/read timeouts | Oversize 413, unsupported encoding/media 415, malformed JSON 400; 429 occurs even with broken body |
| Credential guessing race | Redis reserves account, account/IP and IP failure budget atomically before password checks; successful/internal-error attempts release their own reservation only | 25 parallel reservation attempts admit exactly 10 for one pair; API bad-password burst receives 401/429/503 without tokens; ready endpoint remains available |
| CPU exhaustion | Shared local cap of eight active bcrypt operations across auth, password changes, provisioning and MFA password reauth; busy service responds 503 + Retry-After | Concurrent bad-password test and existing auth lifecycle tests |
| MFA guessing race | Reserve shared account budget before factor checks across challenges, self-service recovery changes and sensitive admin reauth; valid checks release only their own reservation | Parallel challenge test verifies account cap across multiple password-verified challenges |
| QR revocation gap | QR code bound to exact issuing faculty session and version; check-in rejects a logged-out/revoked/expired session | Student can check in with active code; after issuer logout a new code produces 403 and no attendance write |
| Broken object/function-level access and injection | Database role/enrollment/owner scoping, strict schema validation and parameterized Prisma calls; central guards cover new routes | Another student’s record/notification denied, protected admin APIs denied, unsigned JWT rejected, SQL-like search no foreign records, mass assignment rejected |
| Exposure via caches/errors | API Cache-Control no-store applied before protocol, parse and throttle rejection; sanitized errors and nosniff | Error response headers checked; no password hashes/authenticator material in student results |
| Unbounded analytics | Searchable, paginated authorized subjects before aggregation | Count/page bounds and own-record insight test |
| Attendance read performance | Global and per-student date/id indexes match ordered history pagination | Measured benchmark below |

The responsive browser suite additionally exercises stored discussion markup as literal text and verifies no injected image or script probe executes in the local browser. This complements, but does not replace, code review of all UI sinks and a formal independent application security assessment.

## Shared-network quotas and operational tuning

Authenticated clients and unauthenticated/refresh requests have **separate** quota keys. The production compose defaults to 500 requests per authenticated user and 5,000 public requests per IP in the 15-minute window. A public IP may represent thousands of users behind campus NAT; adjust `RATE_LIMIT_PUBLIC_MAX_REQUESTS` based on observed legitimate peak demand. Failed password checks remain independently limited to 30 per account, 10 per IP/account pair and an operator-tunable per-IP limit (`LOGIN_IP_FAILURE_LIMIT`, default production 300), in a 15-minute window. MFA uses a shared ten-failure account limit per ten minutes plus its per-challenge limit. Successful operations do not erase unrelated failures.

The shared-IP limit can inconvenience a campus during bursts of legitimate failed logins; adjust carefully based on monitoring, not by disabling it. Authenticated workloads should retry a transient 503 with backoff. The password-operation limit is per API process; multi-instance deployments must use a shared Redis/PostgreSQL and plan database pool, CPU and ingress capacity. Do not expose the API directly behind an untrusted proxy while configuring `TRUST_PROXY=1`.

## Synthetic database and load smoke

Reproducible opt-in script: `backend/scripts/load-smoke.js`. It intentionally refuses remote/database names other than a dedicated loopback `edupulse_load_test`, refuses a nonempty database, and requires `NODE_ENV=test` and `ALLOW_SYNTHETIC_LOAD=1`. Run against a freshly migrated **throwaway database and dedicated local Redis**, not production, without the demo seed. The script writes a 5,000-student fixture and 100,000 attendance rows. Each of the three scenarios takes one warm-up request then 100 requests with concurrency 20.

Observed on a local, single-instance PostgreSQL 16.16 / Redis 7.4.2 / Node 24 environment (no internet, external users or TLS network in these measurements):

| Endpoint | Before new index p95 | After new index p95 | Successful after index |
|---|---:|---:|---:|
| Dashboard summary | 149 ms | 170 ms | 100/100 |
| Paginated roster (page 100, 25 items) | 45 ms | 58 ms | 100/100 |
| Paginated attendance (page 100, 25 items) | 428 ms | 86 ms | 100/100 |

Observed attendance-page total batch elapsed time: 1,497 ms before and 324 ms after. All 300 HTTP responses in each run were 200, including checked record totals. Results are single local observations in a synthetic read-heavy scenario, not a capacity limit, throughput promise, statistically controlled speedup, live student count, or production SLA. The global index helps order history while PostgreSQL still incurs full counts and aggregations. For existing institutional data, schedule the index migration in a maintenance window and verify storage/write overhead.

## Remaining validation before onboarding real institutions

- Independent penetration test (authenticated five-role abuse, session/privilege changes, deployment configuration, infrastructure boundaries, current dependency/scanner results) and remediation.
- Peak login/registration/exam/attendance writes and recovery tests under realistic distributed mixed workloads, actual network latency, monitoring and resource limits. Prove capacity on target hardware before making load claims.
- Institution-specific privacy/access/retention and incident-response policies; data classification, phishing-resistant access where appropriate, monitored backup, and key rotation.
- Dedicated WAF/ingress rate control, monitoring and alerts; review and rotate secrets, pin/scan deployed images and test restoration before each rollout.
