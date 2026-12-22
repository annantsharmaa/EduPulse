#!/bin/sh
set -eu
[ "$#" -eq 1 ] || { echo "Usage: $0 <new-destination.dump>" >&2; exit 2; }
dest="$1"
if [ -e "$dest" ]; then
    echo "Refusing to overwrite existing backup: $dest" >&2
    exit 1
fi
here=$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)
compose() {
    docker compose --env-file "$here/.env" -f "$here/compose.production.yml" "$@"
}
umask 077
# Write into a temporary file in the same directory, so interruption/failure
# cannot leave an apparently successful final dump.
tmp=$(mktemp "${dest}.tmp.XXXXXX")
trap 'rm -f -- "$tmp"' EXIT HUP INT TERM
compose exec -T postgres pg_dump -U edupulse_owner -d edupulse --format=custom --no-owner --no-acl > "$tmp"
test -s "$tmp"
compose exec -T postgres pg_restore --list < "$tmp" >/dev/null
# ln fails rather than silently clobbering a destination that appeared while
# the backup ran; it also provides an atomic publication on one filesystem.
ln -- "$tmp" "$dest"
rm -- "$tmp"
trap - EXIT HUP INT TERM
echo "Verified archive created at $dest. Store it encrypted and off-host."
