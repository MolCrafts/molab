"""Where molab keeps a person's own files: ``~/.molcrafts/.molab/``.

One function names the root, so every user-level file (operator config,
auth, session caches, target registry, locks for a remote tree) moves with
it. A location an older molab used is not read.
"""

from __future__ import annotations

from pathlib import Path

__all__ = ["user_dir"]


def user_dir() -> Path:
    """The user's molab directory, ``~/.molcrafts/.molab``; nothing is created."""
    return Path.home() / ".molcrafts" / ".molab"
