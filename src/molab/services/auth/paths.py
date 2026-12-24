"""Canonical on-disk locations for the auth store."""

from __future__ import annotations

from pathlib import Path

from molab.paths import user_dir

#: Default operator auth root (sibling of ``~/.molcrafts/.molab/config.json``).
AUTH_DIR = user_dir() / "auth"
USERS_PATH = AUTH_DIR / "users.json"
SESSIONS_DIR = AUTH_DIR / "sessions"
SECRET_PATH = AUTH_DIR / "secret"


def default_auth_root() -> Path:
    """Return the default ``~/.molcrafts/.molab/auth`` directory."""
    return AUTH_DIR
