#!/bin/sh
set -eu
usage() {
    echo "Usage: $0 <public DNS hostname or localhost> [bind IPv4 address]" >&2
    exit 2
}
[ "$#" -ge 1 ] && [ "$#" -le 2 ] || usage
site="$1"
if [ "$site" = localhost ]; then
    bind="${2:-127.0.0.1}"
    [ "$bind" = 127.0.0.1 ] || usage
else
    bind="${2:-0.0.0.0}"
fi
# Restrict site to a single plain DNS name. No ports, schemes, whitespace,
# Caddyfile syntax, wildcards or shell metacharacters are permitted.
if [ "$site" != localhost ]; then
    printf '%s\n' "$site" | grep -Eq '^[A-Za-z0-9]([A-Za-z0-9-]{0,61}[A-Za-z0-9])?(\.[A-Za-z0-9]([A-Za-z0-9-]{0,61}[A-Za-z0-9])?)+$' || usage
fi
case "$bind" in 0.0.0.0|127.0.0.1) ;; *) usage ;; esac
here=$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)
if [ -e "$here/.env" ]; then
    echo "Refusing to overwrite $here/.env. Back it up before rotating credentials." >&2
    exit 1
fi
command -v openssl >/dev/null || { echo 'openssl is required' >&2; exit 1; }
umask 077
postgres=$(openssl rand -hex 32)
appdb=$(openssl rand -hex 32)
redis=$(openssl rand -hex 32)
access=$(openssl rand -hex 32)
refresh=$(openssl rand -hex 32)
mfa=$(openssl rand -hex 32)
# Noclobber prevents concurrent setup attempts overwriting an existing file.
(set -C; {
    printf 'EDUPULSE_SITE=%s\nEDUPULSE_BIND_IP=%s\n' "$site" "$bind"
    printf 'POSTGRES_PASSWORD=%s\nDATABASE_APP_PASSWORD=%s\nREDIS_PASSWORD=%s\nJWT_ACCESS_SECRET=%s\nJWT_REFRESH_SECRET=%s\nMFA_ENCRYPTION_KEY=%s\nMFA_REQUIRED_ROLES=ADMIN,HOD\n' "$postgres" "$appdb" "$redis" "$access" "$refresh" "$mfa"
} > "$here/.env")
echo "Created $here/.env with restricted permissions. Secret values were not printed."
