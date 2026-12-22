#!/bin/sh
set -eu
[ "$#" -eq 1 ] || { echo "Usage: $0 <new-destination.dump>" >&2; exit 2; }
dest="$1"
if [ -e "$dest" ] || [ -e "$dest.sha256" ]; then
    echo "Refusing to overwrite existing backup or checksum: $dest" >&2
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
digest_tmp=
cleanup() {
    rm -f -- "$tmp"
    [ -z "$digest_tmp" ] || rm -f -- "$digest_tmp"
}
trap cleanup EXIT
trap 'exit 130' HUP INT TERM
digest_tmp=$(mktemp "${dest}.sha256.tmp.XXXXXX")
compose exec -T postgres pg_dump -U edupulse_owner -d edupulse --format=custom --no-owner --no-acl > "$tmp"
test -s "$tmp"
compose exec -T postgres pg_restore --list < "$tmp" >/dev/null
sha256sum < "$tmp" | cut -d " " -f 1 > "$digest_tmp"
grep -Eq '^[0-9a-f]{64}$' "$digest_tmp"
# ln fails rather than silently clobbering a destination that appeared while
# the backup ran; it also provides an atomic publication on one filesystem.
ln -- "$tmp" "$dest"
if ! ln -- "$digest_tmp" "$dest.sha256"; then
    echo "Archive exists at $dest, but checksum publication failed. Do not mark it as verified." >&2
    exit 1
fi
echo "Verified archive and SHA-256 checksum created at $dest. Store both encrypted and off-host."
