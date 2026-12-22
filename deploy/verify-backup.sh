#!/bin/sh
set -eu
[ "$#" -ge 1 ] && [ "$#" -le 2 ] && [ -f "$1" ] || { echo "Usage: $0 <backup.dump> [--allow-legacy-without-checksum]" >&2; exit 2; }
src="$1"
legacy="${2:-}"
case "$legacy" in ""|--allow-legacy-without-checksum) ;; *) exit 2 ;; esac
if [ -f "$src.sha256" ]; then
    expected=$(cat "$src.sha256")
    actual=$(sha256sum < "$src" | cut -d " " -f 1)
    if ! printf '%s\n' "$expected" | grep -Eq '^[0-9a-f]{64}$' || [ "$expected" != "$actual" ]; then
        echo 'Backup checksum mismatch or invalid checksum. Refusing to restore.' >&2
        exit 1
    fi
elif [ "$legacy" = --allow-legacy-without-checksum ]; then
    echo 'Warning: legacy backup has no stored checksum; archive integrity cannot be independently checked.' >&2
else
    echo 'Checksum sidecar missing. For known pre-release legacy backups only, use --allow-legacy-without-checksum.' >&2
    exit 1
fi
here=$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)
compose() {
    docker compose --env-file "$here/.env" -f "$here/compose.production.yml" "$@"
}
command -v openssl >/dev/null || { echo 'openssl is required' >&2; exit 1; }
# Never restore over a real database. Unique name in a reserved namespace;
# this is a disposable verification restore, not production recovery.
db="edupulse_restore_check_$(openssl rand -hex 8)"
case "$db" in edupulse_restore_check_[0-9a-f]*) ;; *) exit 1;; esac
compose exec -T postgres createdb -U edupulse_owner "$db"
cleanup() {
    if ! compose exec -T postgres dropdb -U edupulse_owner "$db" </dev/null; then
        echo "Could not remove temporary verification database $db; remove it manually." >&2
    fi
}
trap cleanup EXIT
trap 'exit 130' HUP INT TERM
compose exec -T postgres pg_restore -U edupulse_owner -d "$db" --exit-on-error --no-owner --no-acl < "$src"
compose exec -T postgres psql -U edupulse_owner -d "$db" -v ON_ERROR_STOP=1 -c 'SELECT COUNT(*) AS restored_user_count FROM users;'
compose exec -T postgres dropdb -U edupulse_owner "$db" </dev/null
trap - EXIT HUP INT TERM
echo 'Restore check passed; disposable database removed.'
