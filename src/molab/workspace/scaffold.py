"""What accompanies a new level: an inversion seam the application fills.

Every level (the workspace, a project, an experiment, a run) carries files
the workspace layer does not author: the level's ``AGENTS.md`` guide and, for
a project, its starting documents. Their content names vocabulary that lives
above this layer, so the application registers one writer
(:func:`set_level_scaffold`, wired in ``molab/__init__``) and the workspace
calls it (:func:`sync_level_scaffold`) when it creates a level — before the
level's creation commit, so the commit carries the guide.

With no writer registered nothing is written; ``molab check tree`` then
reports the missing guide and ``molab workspace agents sync`` writes it.
"""

from __future__ import annotations

from collections.abc import Callable
from typing import TYPE_CHECKING

if TYPE_CHECKING:
    from .folder import Folder

__all__ = ["project_scaffold_directories", "set_level_scaffold", "sync_level_scaffold"]

_writer: Callable[[Folder], object] | None = None
_project_directories: frozenset[str] = frozenset()


def set_level_scaffold(
    writer: Callable[[Folder], object], *, project_directories: frozenset[str]
) -> None:
    """Register the writer of each new level's scaffold.

    Args:
        writer: Called with the level just created (or re-added); idempotent.
        project_directories: Directories the writer creates in a project, so
            the layout validator accepts them there.
    """
    global _writer, _project_directories
    _writer = writer
    _project_directories = project_directories


def project_scaffold_directories() -> frozenset[str]:
    """The directories the registered writer creates in a project."""
    return _project_directories


def sync_level_scaffold(level: Folder) -> None:
    """Write *level*'s scaffold through the registered writer, if any."""
    if _writer is not None:
        _writer(level)
