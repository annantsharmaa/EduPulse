"""Validate the generated Compose environment without sourcing or printing secrets."""
from __future__ import annotations

import os
import re
import stat
import sys
from pathlib import Path

KEYS = (
    "POSTGRES_PASSWORD",
    "DATABASE_APP_PASSWORD",
    "REDIS_PASSWORD",
    "JWT_ACCESS_SECRET",
    "JWT_REFRESH_SECRET",
    "MFA_ENCRYPTION_KEY",
)
ROLES = {"ADMIN", "HOD", "FACULTY", "STUDENT", "PARENT"}
HOST = re.compile(r"^[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?(?:\.[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?)+$")


class ConfigError(Exception):
    pass


def check_env(path: Path, exported: dict[str, str] | None = None) -> None:
    if path.is_symlink() or not path.is_file():
        raise ConfigError("Expected a regular deploy/.env; run setup-env.sh first.")
    if stat.S_IMODE(path.stat().st_mode) & 0o077:
        raise ConfigError("deploy/.env permissions are too open; use chmod 600 deploy/.env.")
    values: dict[str, str] = {}
    for lineno, line in enumerate(path.read_text(encoding="utf-8").splitlines(), 1):
        if not line.strip() or line.lstrip().startswith("#"):
            continue
        key, sep, value = line.partition("=")
        if not sep or not re.fullmatch(r"[A-Z][A-Z0-9_]*", key):
            raise ConfigError(f"Invalid generated environment syntax on line {lineno}.")
        if key in values:
            raise ConfigError(f"Duplicate setting {key}.")
        values[key] = value

    site = values.get("EDUPULSE_SITE", "")
    if site != "localhost" and (len(site) > 253 or not HOST.fullmatch(site)):
        raise ConfigError("EDUPULSE_SITE must be a single DNS hostname.")
    bind = values.get("EDUPULSE_BIND_IP", "0.0.0.0")
    if bind not in {"0.0.0.0", "127.0.0.1"}:
        raise ConfigError("EDUPULSE_BIND_IP must be 0.0.0.0 or 127.0.0.1.")
    if site == "localhost" and bind != "127.0.0.1":
        raise ConfigError("A localhost rehearsal must bind to loopback only.")

    for key in KEYS:
        if not re.fullmatch(r"[0-9a-fA-F]{64}", values.get(key, "")):
            raise ConfigError(f"{key} must contain exactly 64 hexadecimal characters.")
    if len({values[key].lower() for key in KEYS}) != len(KEYS):
        raise ConfigError("Database, cache, JWT and MFA secrets must all be independent.")

    required_roles = set(values.get("MFA_REQUIRED_ROLES", "ADMIN,HOD").split(","))
    if not {"ADMIN", "HOD"} <= required_roles <= ROLES:
        raise ConfigError("MFA_REQUIRED_ROLES must include ADMIN,HOD; optionally add other valid roles.")

    # Compose gives exported shell variables precedence over --env-file.
    # A stale operator shell can unintentionally override a checked secret.
    effective = {**values, "EDUPULSE_BIND_IP": bind, "MFA_REQUIRED_ROLES": values.get("MFA_REQUIRED_ROLES", "ADMIN,HOD")}
    if exported is None:
        exported = dict(os.environ)
    for key in {*KEYS, "EDUPULSE_SITE", "EDUPULSE_BIND_IP", "MFA_REQUIRED_ROLES"}:
        if key in exported and exported[key] != effective.get(key):
            raise ConfigError(f"Exported {key} conflicts with deploy/.env; unset it before using Compose.")


if __name__ == "__main__":
    try:
        check_env(Path(__file__).resolve().with_name(".env"))
    except (ConfigError, OSError, UnicodeError) as error:
        # Do not render OS exceptions that may contain configuration data.
        print(f"Preflight failed: {error}" if isinstance(error, ConfigError) else "Preflight failed: unable to read deploy/.env.", file=sys.stderr)
        raise SystemExit(1)
    print("Production environment validated; no secrets were printed.")
