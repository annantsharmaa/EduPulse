#!/bin/sh
# One-time release-3 upgrade of an existing generated environment file.
# Never rotates an existing MFA key: doing so loses enrolled TOTP ciphertext.
set -eu
here=$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)
envfile="$here/.env"
[ -f "$envfile" ] && [ ! -L "$envfile" ] || { echo 'Expected regular deploy/.env; do not use this command for a new installation.' >&2; exit 1; }
command -v openssl >/dev/null || { echo 'openssl is required' >&2; exit 1; }
umask 077
lock="$here/.env.upgrade.lock"
if ! (set -C; printf '%s\n' "$$" > "$lock") 2>/dev/null; then
    echo 'An environment upgrade is already active or a stale lock needs operator review.' >&2
    exit 1
fi
tmp=
cleanup() {
    [ -z "$tmp" ] || rm -f -- "$tmp"
    rm -f -- "$lock"
}
trap cleanup EXIT
trap 'exit 130' HUP INT TERM
# Strictly detect even an invalid or blank key; never replace silently.
if grep -q '^[[:space:]]*MFA_ENCRYPTION_KEY[[:space:]]*=' "$envfile"; then
    echo 'MFA_ENCRYPTION_KEY already exists. It was not changed.' >&2
    exit 1
fi
tmp=$(mktemp "$here/.env.mfa.XXXXXX")
cat "$envfile" > "$tmp"
printf '\nMFA_ENCRYPTION_KEY=%s\n' "$(openssl rand -hex 32)" >> "$tmp"
chmod 600 "$tmp"
mv -- "$tmp" "$envfile"
tmp=
echo 'Added the MFA key without altering existing values. Back up the new environment file securely before upgrading.'
