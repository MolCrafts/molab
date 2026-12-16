"""The closed set of names each level of a workspace tree may hold.

Every level has a closed set of legal names (:func:`classify_entry`), derived
from the naming constants: anything else at that level, a directory **or a
file**, is ``layout.stray``. Beside an experiment's workflow script, the modules
it imports are legal too: the names source capture ships
(:func:`experiment_source_names`). A layer above workspace may declare a
container of its own at the host levels through ``extra``; workspace does not
name it.

Pure where it can be: :func:`classify_entry` does no I/O, so the single-path
check (``molab check path``) and the tree walk (:mod:`molab.workspace.validate`)
share it.
"""

from __future__ import annotations

import posixpath
import re
from collections.abc import Mapping
from types import MappingProxyType
from typing import TYPE_CHECKING, Final, Literal

from .entity_record import (
    INDEX_FILENAME,
)
from .execution_dirs import execution_dir_names
from .naming import (
    AGENT_GUIDE_FILENAME,
    ASSET_CONTAINER,
    CLAUDE_GUIDE_FILENAME,
    EXECUTION_CONTAINER,
    EXPERIMENT_CONTAINER,
    MOLAB_DIR,
    PROJECT_CONTAINER,
    PROJECT_WORK_CONTAINER,
    RUN_CONTAINER,
    SCRATCH_CONTAINER,
    VALUE_CONTAINER,
    VALUE_FILE_RE,
    WORKFLOW_LIB_CONTAINER,
    WORKFLOW_SCRIPT_FILENAME,
)

if TYPE_CHECKING:
    from .fs import FileSystem, PathArg


#: A position in the tree whose entries have a closed set of legal names.
#: The four record levels, the three child containers, an attempt container,
#: one attempt, and a run's value store.
Level = Literal[
    "workspace",
    "project",
    "experiment",
    "run",
    "projects",
    "experiments",
    "runs",
    "executions",
    "execution",
    "values",
]


#: The levels that host records (and may host a container declared through
#: ``extra``).
HOST_LEVELS: Final = ("workspace", "project", "experiment", "run")


_NO_EXTRA: Mapping[str, frozenset[str]] = MappingProxyType({})


_EXECUTION_RE = re.compile(r"^e\d+$")


def legal_names(
    level: str, *, extra: Mapping[str, frozenset[str]] = _NO_EXTRA
) -> tuple[frozenset[str], frozenset[str]]:
    """``(directories, files)`` legal at a record level, from the naming constants.

    The one declaration: the validator (:func:`classify_entry`) and each
    level's agent guide both read it. *extra* adds the directories a layer
    above workspace declares at that level.
    """
    directories, files = _declared(level)
    return directories | extra.get(level, frozenset()), files


def _declared(level: str) -> tuple[frozenset[str], frozenset[str]]:
    from .execution_fields import ATTEMPT_FILES
    from .experiment import WORKFLOW_DOC_FILENAME

    if level == "workspace":
        return (
            frozenset({PROJECT_CONTAINER, MOLAB_DIR, ".git", ".claude", ASSET_CONTAINER}),
            frozenset(
                {
                    INDEX_FILENAME,
                    ".git",
                    ".gitignore",
                    AGENT_GUIDE_FILENAME,
                    CLAUDE_GUIDE_FILENAME,
                }
            ),
        )
    if level == "project":
        from .scaffold import project_scaffold_directories

        return (
            frozenset({EXPERIMENT_CONTAINER, ASSET_CONTAINER, PROJECT_WORK_CONTAINER, MOLAB_DIR})
            | project_scaffold_directories(),
            frozenset({INDEX_FILENAME, AGENT_GUIDE_FILENAME, CLAUDE_GUIDE_FILENAME}),
        )
    if level == "experiment":
        return (
            # ``__pycache__`` is what importing ``workflow.py`` leaves beside it.
            frozenset(
                {
                    RUN_CONTAINER,
                    SCRATCH_CONTAINER,
                    ASSET_CONTAINER,
                    WORKFLOW_LIB_CONTAINER,
                    MOLAB_DIR,
                    "__pycache__",
                }
            ),
            frozenset(
                {
                    INDEX_FILENAME,
                    AGENT_GUIDE_FILENAME,
                    WORKFLOW_SCRIPT_FILENAME,
                    WORKFLOW_DOC_FILENAME,
                }
            ),
        )
    if level == "run":
        from .metrics_seam import figure_suffix

        return (
            frozenset({EXECUTION_CONTAINER, VALUE_CONTAINER, MOLAB_DIR}),
            frozenset({INDEX_FILENAME, AGENT_GUIDE_FILENAME, "*" + figure_suffix()}),
        )
    if level == "execution":
        return execution_dir_names(), ATTEMPT_FILES
    raise ValueError(f"unknown level {level!r}")


def _script_of(directory: PathArg, canonical: Mapping[str, object]) -> str | None:
    """The file of a code workflow's ``"<file>:<qualname>"`` locator.

    Relative to the experiment *directory* when it is inside it
    (``workflow.py``), as recorded otherwise; ``None`` when there is none.
    """
    locator = canonical.get("workflow_entrypoint")
    if not isinstance(locator, str) or not locator:
        return None
    source = locator.rsplit(":", 1)[0] if ":" in locator else locator
    base = posixpath.normpath(str(directory))
    target = posixpath.normpath(source)
    if posixpath.isabs(target) and target.startswith(base.rstrip("/") + "/"):
        return posixpath.relpath(target, base)
    return source


def experiment_source_names(
    fs: FileSystem,
    directory: str,
    canonical: Mapping[str, object],
    *,
    pending: tuple[str, str | None] | None = None,
) -> frozenset[str]:
    """The entries of an experiment directory that its attempts capture as source.

    The workflow script is the bound code entrypoint, else the experiment's
    ``workflow.py``; its first-party import closure is
    :func:`~molab.workspace.source_snapshot.captured_names`, the same rule
    source capture stores by, so a module the script imports (``helper.py``,
    a ``pkg/`` package) is legal exactly when an attempt ships it. The closure
    is read through *fs*, as source capture reads it, so a tree on a remote
    filesystem gets the same answer. Empty for a script outside the
    experiment directory or a document workflow.

    Args:
        fs: The tree's filesystem.
        directory: The experiment directory.
        canonical: The canonical zone of its ``index.md`` record.
        pending: ``(path, text)`` of a file about to be written: the names
            are those of the tree after the write (the pre-write path check
            asks this, so it and validation cannot disagree).

    Returns:
        Top-level names (``nacl_model.py``, ``helpers``) under *directory*.
    """
    from pathlib import Path

    from .source_snapshot import SourceCaptureError, captured_names

    bound = _script_of(directory, canonical) if canonical.get("workflow_kind") == "code" else None
    script = Path(directory, bound or WORKFLOW_SCRIPT_FILENAME)
    written = pending is not None and fs.resolve(pending[0]) == fs.resolve(script)
    if fs.resolve(script.parent) != fs.resolve(directory):
        return frozenset()
    if not (written or fs.is_file(script)):
        return frozenset()
    try:
        names = captured_names(script, pending=pending, fs=fs)
    except SourceCaptureError:
        # The script's closure cannot be captured (an import climbs out of
        # the experiment); nothing beside it is shipped.
        return frozenset()
    return frozenset(name.split("/", 1)[0] for name in names)


def classify_entry(
    level: str,
    name: str,
    is_dir: bool,
    *,
    extra: Mapping[str, frozenset[str]] = _NO_EXTRA,
    shipped: frozenset[str] = frozenset(),
) -> str | None:
    """Whether *name* may sit at *level*; the rule it breaks, or ``None``.

    Pure: no I/O, so a single-path check and the tree walk share it.

    Args:
        level: A :data:`Level` — a record level (``workspace`` / ``project`` /
            ``experiment`` / ``run``), a child container (``projects`` /
            ``experiments`` / ``runs``), the attempt container
            (``executions``), one attempt (``execution``) or a run's value
            store (``values``).
        name: The entry's name.
        is_dir: Whether the entry is a directory.
        extra: Level -> extra directory names a layer above workspace declares
            at that level (a container of its own). Workspace never names them.
        shipped: At the ``experiment`` level, the entries an attempt captures
            as source beside the workflow script (:func:`experiment_source_names`).

    Returns:
        ``None`` when the entry is legal. Otherwise ``layout.stray``, or, under
        ``executions/``, ``execution.name`` (a directory that is not an attempt
        number); under
        ``values/``, ``values.name`` (anything but a ``<sha256-hex>.json`` /
        ``.pkl`` file).

    Raises:
        ValueError: *level* is not a known level.
    """
    if level in (PROJECT_CONTAINER, EXPERIMENT_CONTAINER, RUN_CONTAINER):
        # A child directory is judged by its own record (``*.entity``).
        return None if is_dir else "layout.stray"
    if level == EXECUTION_CONTAINER:
        if not is_dir:
            return "layout.stray"
        return None if _EXECUTION_RE.match(name) else "execution.name"
    if level == VALUE_CONTAINER:
        return None if not is_dir and VALUE_FILE_RE.match(name) else "values.name"
    directories, files = legal_names(level, extra=extra)
    if level == "experiment" and name in shipped:
        return None
    if is_dir and name in directories:
        return None
    if not is_dir and any(
        pattern.startswith("*") and name.endswith(pattern[1:]) and len(name) >= len(pattern)
        for pattern in files
    ):
        return None
    if not is_dir and name in files:
        return None
    return "layout.stray"


__all__ = [
    "HOST_LEVELS",
    "Level",
    "classify_entry",
    "experiment_source_names",
    "legal_names",
]
