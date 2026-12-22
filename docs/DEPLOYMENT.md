# Deploy EduPulse on one Linux host

EduPulse's production stack uses containerized PostgreSQL, Redis, an explicit Prisma migration job, a non-root Express/Prisma API and a Caddy HTTPS reverse proxy serving the compiled SPA. The only published ports are 80 and 443 on the proxy; the databases and API are on an internal network. The refresh cookie remains HttpOnly, Secure and SameSite=Strict because UI and API share one HTTPS origin. The stack does not create demo accounts.

**Scope:** this is a reproducible single-host deployment configuration, not a claim that EduPulse is certified or already live. Before onboarding actual students, obtain institutional authorization, review data-retention/access requirements, arrange an independent security review and regularly test recovery. Public DNS, certificates, infrastructure, monitoring, data policies and operator accounts are the institution's responsibility.

## Prerequisites

- A maintained Linux server with Docker Engine and Docker Compose v2; capacity for Node builds, PostgreSQL and Redis.
- A DNS hostname resolving to the server (both A/AAAA records, if configured, must be correct), with inbound TCP 80/443 allowed to the proxy. UDP 443 is optional for HTTP/3.
- An operator with secure shell access, `openssl` and adequate persistent disk storage.
- A private location for encrypted, off-host backups.

Run the following from the repository root. Replace `students.your-domain.org` with a domain you own.

```sh
sh deploy/setup-env.sh students.your-domain.org
docker compose --env-file deploy/.env -f deploy/compose.production.yml config --quiet
docker compose --env-file deploy/.env -f deploy/compose.production.yml up -d --build
docker compose --env-file deploy/.env -f deploy/compose.production.yml ps --all
```

`deploy/setup-env.sh` generates separate strong random hexadecimal credentials for the PostgreSQL owner, restricted PostgreSQL application login, Redis and both JWT signing keys, in a mode-0600 `deploy/.env` file. Do not commit that file, paste it into a support ticket or run an unredacted `docker compose config` in logs. Docker administrators can inspect process/container environments, therefore the host's Docker access is privileged access to those credentials. For institutional key management, use a controlled host or a secrets-management integration rather than distributing the environment file. The credentials must remain URL-safe; do not paste arbitrary punctuation into the database/Redis connection values.

Caddy obtains and renews an HTTPS certificate automatically when the hostname and firewall are correct. It retains its state in a dedicated volume, redirects HTTP to HTTPS, and proxies `/api/v1/*` unchanged. Caddy's default forwarded-header sanitization and the API's one-hop trust setting are intended for this topology only. Do not expose the API separately or add proxies without reviewing forwarding/trust rules. The internal network intentionally denies direct external egress for the API; future SMTP/payment/integration features will need reviewed, specific outbound access.

The migration container must finish successfully before the API starts. On first initialization, PostgreSQL creates a dedicated non-superuser application login. Migrations use the separate owner login and grant only schema usage and CRUD on application tables (excluding Prisma migration history); the running API cannot create databases, modify schemas, or change database roles. Use a fresh database volume for the first production setup; initialization scripts run only on new volumes. If adopting an existing volume, arrange a separately reviewed role/privilege migration rather than deleting the data. Health gates ensure PostgreSQL and Redis are available before the API and the API is ready before the proxy. On subsequent releases run the same compose command to build the new images and apply migrations; take a verified backup first and inspect database migration logs if startup fails.

```sh
curl --fail --show-error https://students.your-domain.org/health
curl --fail --show-error https://students.your-domain.org/ready
```

`/health` indicates process liveness and `/ready` verifies database/cache connectivity. These endpoints return only status information, not student records or environment details.

## First administrator

No default production password is installed; demo seed is not part of this stack. Provision the first administrator once after successful startup. Pick a unique, strong password (at least 14 characters, maximum 72 UTF-8 bytes). The following Bash commands read it without echoing it to the screen or command history, forward it over stdin and then unset it.

```bash
read -rsp 'First administrator password: ' EDU_ADMIN_PASSWORD; echo
printf '%s\n' "$EDU_ADMIN_PASSWORD" | docker compose --env-file deploy/.env -f deploy/compose.production.yml exec -T api \
  node scripts/bootstrap-admin.cjs admin@your-domain.org First Last
unset EDU_ADMIN_PASSWORD
```

The bootstrap creates a verified administrator via a serializable transaction only if no administrator exists and the email is not in use. It never changes an existing account or adds administrators on repeat invocation. Sign in through the HTTPS application and provision the appropriate accounts from the authorized workspace. Do not use this script as a password reset.

## Local deployment rehearsal

Use localhost with loopback-only port bindings and a fresh compose project/volume set, never your live environment file:

```sh
sh deploy/setup-env.sh localhost 127.0.0.1
docker compose --env-file deploy/.env -f deploy/compose.production.yml up -d --build
docker compose --env-file deploy/.env -f deploy/compose.production.yml exec -T proxy \
  cat /data/caddy/pki/authorities/local/root.crt > /tmp/edupulse-local-ca.crt
curl --cacert /tmp/edupulse-local-ca.crt https://localhost/ready
```

Caddy provides a local testing CA for `localhost`; trust that CA only in a disposable test environment. Do not bypass certificate verification or install the local test CA as a long-term production trust anchor. This is distinct from the development setup in the main README. The CI workflow starts this production-image stack, verifies actual HTTPS using Caddy's local CA, exercises SPA deep links and secure authentication, then restores a database dump into a uniquely named temporary database.

## Backups, recovery and upgrades

PostgreSQL holds authoritative records; Redis holds transient sessions and attendance codes. Losing Redis can force users to sign in again. It is not a substitute for PostgreSQL recovery. Never restore an old Redis session store after suspected credential compromise.

1. Use an encrypted private directory **outside this repository** for app data backups. Never commit dumps or publish them to public artifacts.
2. Create a compressed custom-format database dump:
   ```sh
   sh deploy/backup.sh /secure-backups/edupulse-2027-01-01.dump
   ```
   The script refuses to overwrite an existing file, writes with restricted permissions and validates the archive with `pg_restore --list`.
3. Restore-check regularly in a disposable database:
   ```sh
   sh deploy/verify-backup.sh /secure-backups/edupulse-2027-01-01.dump
   ```
   This creates a uniquely named `edupulse_restore_check_*` database, restores and queries it, then removes it. It never overwrites the active database. Because this can consume significant disk and CPU and briefly contains a second copy of student data, schedule it during maintenance and preferably run it in a separate recovery environment with the same schema/version.
4. Copy backups to encrypted off-host storage with restricted access and retention. Keep a protected copy of necessary configuration/secrets independently. Verify checksums and recovery periodically.
5. For an actual incident, provision a **new, isolated** database/stack, verify a selected backup, restore it into the new database, apply compatible migrations, validate access controls and compare record counts. Only then plan a supervised switch-over. Never issue a destructive restore command against the active database. Revoke sessions and rotate application signing keys if credentials may have leaked.

Before updates, read migration notes, make a verified backup and preserve the previous deployable image/version. If a migration changes the schema, do not assume a simple image downgrade is safe: rehearse recovery in an isolated database. Avoid `docker compose down --volumes` on real deployments; it deletes persistent database and certificate volumes. CI uses that flag only against its ephemeral stack. Ordinary `docker compose down` retains named volumes.

## Operational checklist

- Maintain host security patches, image updates, firewall rules, certificate renewal, backups and disk capacity.
- Configure alerting against HTTPS liveness/readiness and error rates. Monitor database/Redis resource utilization and proxy/API logs with access-controlled retention.
- Keep deployment credentials restricted; rotate leaked signing keys promptly (all existing sessions will need to refresh/sign in); database credential rotation requires coordinated database/user updates, not merely editing the environment file.
- Never run demo seed or enable demo quick-login in production.
- Use HTTPS everywhere, avoid direct database/API publication and review new integrations before permitting outbound network access.
- Conduct a privacy and security review, load test on realistic authorized data, and test accessibility before enrolling students.
