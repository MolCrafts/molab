"""Each level's machine state: ``<level>/.molab/``.

A level (the workspace, a project, an experiment, a run) keeps molab's
intermediate files in a ``.molab/`` beside its ``index.md``. Moving the
level's directory carries them. The rule (format spec, ".molab/") is that
deleting ``.molab/`` changes no experiment fact. So an entry is either
**rebuildable** (a lock is re-created on demand, a catalog is rebuilt, a cache
is recomputed) or **operational**: it belongs to molab's own running (staging,
logs of a detached worker, the checker's baseline) and no experiment reads it.
A person's decision is neither; it lives in the user directory
(:func:`molab.paths.workspace_state_dir`).

:data:`MACHINE_ENTRIES` is the closed list of what may live there.
:func:`machine_path` and :func:`lock_path` refuse any other name, ``molab
check tree`` reports an undeclared entry it finds (``machine.undeclared``),
and the format reference's table is checked against the list.

The lock that guards a level's record is :data:`RECORD_LOCK`; a level may hold
other named locks beside it (a run's attempt locks, a host's asset lock).

On a disk molab cannot lock (a tree reached over SSH) the lock file lives
under the user's own directory instead, keyed by the level's path, so the
processes of this machine still serialize and nothing is written into the
remote tree for it.
"""

from __future__ import annotations

import fnmatch
import hashlib
from collections.abc import Generator
from contextlib import contextmanager
from dataclasses import dataclass
from pathlib import Path
from typing import Final, Literal

from molab.atomicio import file_lock

from .fs import FileSystem, PathArg
from .fs_local import LocalFS
from .naming import (
    EXECUTION_CONTAINER,
    EXPERIMENT_CONTAINER,
    MOLAB_DIR,
    PROJECT_CONTAINER,
    RUN_CONTAINER,
)

__all__ = [
    "ASSET_REPLACEMENTS",
    "BACKGROUND_LOGS",
    "CHECK_BASELINE",
    "CHECK_SNAPSHOTS",
    "MACHINE_ENTRIES",
    "NODE_CACHE",
    "RECORD_LOCK",
    "MachineEntry",
    "UndeclaredMachineEntryError",
    "catalog_name",
    "level_lock",
    "lock_path",
    "machine_dir",
    "machine_entry",
    "machine_path",
]

#: The lock of a level's own ``index.md`` record.
RECORD_LOCK: Final = "lock"
#: A run's workflow node cache.
NODE_CACHE: Final = "cache"
#: Staging while an asset's bytes are replaced.
ASSET_REPLACEMENTS: Final = "asset-replacements"
#: Logs of detached ``molab run --background`` workers.
BACKGROUND_LOGS: Final = "background"
#: ``molab check tree --snapshot`` snapshots.
CHECK_SNAPSHOTS: Final = "check"
#: ``molab check tree --new-only`` baseline.
CHECK_BASELINE: Final = "validate-baseline.json"

_ALL: Final = ("workspace", "project", "experiment", "run")
_HOSTS: Final = ("workspace", "project", "experiment")
_CATALOG: Final = {
    "workspace": PROJECT_CONTAINER,
    "project": EXPERIMENT_CONTAINER,
    "experiment": RUN_CONTAINER,
    "run": EXECUTION_CONTAINER,
}


@dataclass(frozen=True)
class MachineEntry:
    """One name that may live directly under a level's ``.molab/``.

    Attributes:
        pattern: The entry's name, or an ``fnmatch`` pattern (``*.lock``).
        levels: The level kinds that may hold it.
        kind: ``rebuildable`` (deleting it loses nothing) or ``operational``
            (molab's own running; no experiment reads it).
        holds: What it is.
        if_deleted: What deleting it costs.
    """

    pattern: str
    levels: tuple[str, ...]
    kind: Literal["rebuildable", "operational"]
    holds: str
    if_deleted: str


#: The closed list of what may live under a ``.molab/``.
MACHINE_ENTRIES: Final[tuple[MachineEntry, ...]] = (
    MachineEntry(RECORD_LOCK, _ALL, "rebuildable", "the lock on the level's record", "nothing"),
    MachineEntry(
        "*.lock", _ALL, "rebuildable", "creation, attempt, asset and commit locks", "nothing"
    ),
    *(
        MachineEntry(
            f"{container}.jsonl",
            (level,),
            "rebuildable",
            "the catalog of the level's children",
            "rebuilt on the next query",
        )
        for level, container in _CATALOG.items()
    ),
    MachineEntry(NODE_CACHE, ("run",), "rebuildable", "the workflow node cache", "recomputed"),
    MachineEntry(
        ASSET_REPLACEMENTS,
        _HOSTS,
        "operational",
        "staging while an asset's bytes are replaced",
        "an interrupted replacement is abandoned; the asset keeps its old bytes",
    ),
    MachineEntry(
        BACKGROUND_LOGS,
        ("workspace",),
        "operational",
        "logs of detached `molab run --bg` workers",
        "those logs; each attempt keeps its own `run.log`",
    ),
    MachineEntry(
        CHECK_SNAPSHOTS,
        ("workspace",),
        "operational",
        "`molab check tree --snapshot` snapshots",
        "`--since` has nothing to compare against",
    ),
    MachineEntry(
        CHECK_BASELINE,
        ("workspace",),
        "operational",
        "the `molab check tree --new-only` baseline",
        "the baseline resets",
    ),
)


class UndeclaredMachineEntryError(ValueError):
    """A name that :data:`MACHINE_ENTRIES` does not declare."""


def machine_entry(name: str) -> MachineEntry | None:
    """The declaration *name* falls under, or ``None``."""
    return next((e for e in MACHINE_ENTRIES if fnmatch.fnmatchcase(name, e.pattern)), None)


def _declared(name: str) -> str:
    if "/" in name or name in {"", ".", ".."} or machine_entry(name) is None:
        raise UndeclaredMachineEntryError(
            f"{name!r} is not declared in molab.workspace.machine.MACHINE_ENTRIES; "
            "only rebuildable or operational state may live under .molab/"
        )
    return name


def catalog_name(level: str) -> str:
    """The catalog file of a *level* kind (``runs.jsonl`` for an experiment)."""
    return f"{_CATALOG[level]}.jsonl"


def machine_dir(level_dir: PathArg) -> Path:
    """*level_dir*'s machine-state directory, ``<level>/.molab``. Does no I/O."""
    return Path(str(level_dir)) / MOLAB_DIR


def machine_path(level_dir: PathArg, name: str, *parts: str) -> Path:
    """``<level>/.molab/<name>/<parts…>`` for a declared *name*. Does no I/O.

    Raises:
        UndeclaredMachineEntryError: *name* is not in :data:`MACHINE_ENTRIES`.
    """
    return machine_dir(level_dir).joinpath(_declared(name), *parts)


def lock_path(fs: FileSystem, level_dir: PathArg, name: str = RECORD_LOCK) -> Path:
    """The lock file *name* of the level at *level_dir*; its directory is created.

    ``<level>/.molab/<name>`` on a local disk, else a directory under the
    user's own (keyed by the level's path).

    Raises:
        UndeclaredMachineEntryError: *name* is not in :data:`MACHINE_ENTRIES`.
    """
    _declared(name)
    if isinstance(fs, LocalFS):
        directory = machine_dir(level_dir)
    else:
        from molab.paths import user_dir

        digest = hashlib.sha256(str(level_dir).encode("utf-8")).hexdigest()[:20]
        directory = user_dir() / "locks" / digest
    directory.mkdir(parents=True, exist_ok=True)
    return directory / name


@contextmanager
def level_lock(fs: FileSystem, level_dir: PathArg, name: str = RECORD_LOCK) -> Generator[None]:
    """Hold the lock *name* of the level at *level_dir* for the ``with`` body. Not reentrant."""
    with file_lock(lock_path(fs, level_dir, name)):
        yield
