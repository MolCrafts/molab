"""Each level's machine state: ``<level>/.molab/``.

A level (the workspace, a project, an experiment, a run) keeps its locks and
the caches it can rebuild in a ``.molab/`` beside its ``index.md``. Moving the
level's directory carries them, and deleting ``.molab/`` loses nothing: a
lock is re-created on demand and a cache is recomputed.

The lock that guards a level's record is :data:`RECORD_LOCK`; a level may hold
other named locks beside it (a run's attempt locks, a host's asset lock).

On a disk molab cannot lock (a tree reached over SSH) the lock file lives
under the user's own directory instead, keyed by the level's path, so the
processes of this machine still serialize and nothing is written into the
remote tree for it.
"""

from __future__ import annotations

import hashlib
from collections.abc import Generator
from contextlib import contextmanager
from pathlib import Path
from typing import Final

from molab.atomicio import file_lock

from .fs import FileSystem, PathArg
from .fs_local import LocalFS
from .naming import MOLAB_DIR

__all__ = ["RECORD_LOCK", "level_lock", "lock_path", "machine_dir"]

#: The lock of a level's own ``index.md`` record.
RECORD_LOCK: Final = "lock"


def machine_dir(level_dir: PathArg) -> Path:
    """*level_dir*'s machine-state directory, ``<level>/.molab``. Does no I/O."""
    return Path(str(level_dir)) / MOLAB_DIR


def lock_path(fs: FileSystem, level_dir: PathArg, name: str = RECORD_LOCK) -> Path:
    """The lock file *name* of the level at *level_dir*; its directory is created.

    ``<level>/.molab/<name>`` on a local disk, else a directory under the
    user's own (keyed by the level's path).
    """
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
