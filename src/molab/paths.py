"""Where molab keeps a person's own files: ``~/.molcrafts/.molab/``.

One function names the root, so every user-level file (operator config,
auth, session caches, target registry, locks for a remote tree) moves with
it. A location an older molab used is not read.

A decision a person made about one workspace (the knowledge sources it
consults, the projects they approved for publication) is theirs, not the
workspace's machine state, so it lives here too, under the workspace's id:
:func:`workspace_state_dir`. Keyed by id, it follows the workspace when its
directory moves.
"""

from __future__ import annotations

import re
from pathlib import Path

__all__ = ["user_dir", "workspace_state_dir"]

_SAFE_ID = re.compile(r"^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$")


def user_dir() -> Path:
    """The user's molab directory, ``~/.molcrafts/.molab``; nothing is created."""
    return Path.home() / ".molcrafts" / ".molab"


def workspace_state_dir(workspace_id: str, *, base: Path | None = None) -> Path:
    """``<user dir>/workspaces/<workspace_id>``: a person's state about one workspace.

    Nothing is created.

    Args:
        workspace_id: The workspace's id, from its root ``index.md`` record.
        base: The user directory to use instead of :func:`user_dir` (tests).

    Raises:
        ValueError: *workspace_id* could not be a directory name.
    """
    if not _SAFE_ID.match(workspace_id) or ".." in workspace_id:
        raise ValueError(f"not a workspace id: {workspace_id!r}")
    return (base if base is not None else user_dir()) / "workspaces" / workspace_id
