#!/bin/sh
# Official PostgreSQL image runs this only while initializing a fresh volume.
# The runtime app uses an unprivileged login rather than the database owner.
(
set -eu
case "${DATABASE_APP_PASSWORD:-}" in
    *[!a-zA-Z0-9_-]*|"") echo 'DATABASE_APP_PASSWORD must be non-empty and URL-safe' >&2; exit 1 ;;
esac
psql --username "$POSTGRES_USER" --dbname "$POSTGRES_DB" --set ON_ERROR_STOP=1 --set app_password="$DATABASE_APP_PASSWORD" <<'SQL'
CREATE ROLE edupulse_app LOGIN PASSWORD :'app_password' NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION;
REVOKE ALL ON DATABASE edupulse FROM PUBLIC;
GRANT CONNECT ON DATABASE edupulse TO edupulse_app;
REVOKE CREATE ON SCHEMA public FROM PUBLIC;
GRANT USAGE ON SCHEMA public TO edupulse_app;
SQL

)
