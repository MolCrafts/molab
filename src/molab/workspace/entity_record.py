"""A Folder's record: the YAML frontmatter of its own ``index.md`` (D88).

Every level of the tree (workspace, project, experiment, run, and a generic
:class:`~molab.workspace.folder.Folder`) keeps one file, ``index.md``. Its
frontmatter is the record and the markdown after it is the narrative:

* the **canonical** zone — the fields the level's metadata model writes
  (``type``, ``id``, ``name``, …), and nothing else: there is no derived
  block, so the file changes only when a fact of this level changes.
* the **body** — the narrative; its markdown links are the cross-reference graph.

This module is the single read/write path for that file. A write replaces any
zone it is given and keeps the others, atomically, under the level's own
record lock (``<level>/.molab/lock``, :mod:`.machine`).
"""

from __future__ import annotations

import contextlib
import hashlib
from collections.abc import Callable, Generator
from typing import Final, NamedTuple, cast

from molab import frontmatter
from molab._typing import JSONValue

from .errors import WorkspaceFormatError
from .fs import FileSystem, PathArg

#: The one file that holds a Folder's record and narrative.
ENTITY_FILENAME: Final = "index.md"
INDEX_FILENAME: Final = ENTITY_FILENAME

#: Record files an older molab wrote instead of ``index.md``. A directory with
#: one of them and no record is refused (:class:`WorkspaceFormatError`).
_FORMER_RECORD_FILES: Final = (
    "workspace.json",
    "project.json",
    "experiment.json",
    "run.json",
    "meta.json",
)


class _Keep:
    """Sentinel type: leave this zone as it is on disk."""

    def __repr__(self) -> str:
        return "KEEP"


KEEP: Final = _Keep()


class EntityRecord(NamedTuple):
    """One ``index.md``: ``(canonical, body)``.

    ``canonical`` is the record (the whole frontmatter), ``body`` the
    narrative after it.
    """

    canonical: dict[str, JSONValue]
    body: str

    @property
    def type(self) -> str:
        return str(self.canonical.get("type") or "")


def _record_path(fs: FileSystem, directory: PathArg) -> str:
    return fs.join(directory, ENTITY_FILENAME)


def _refuse_a_former_record(fs: FileSystem, directory: PathArg) -> None:
    try:
        names = set(fs.ls(directory, A=True))
    except OSError:
        return
    former = [name for name in _FORMER_RECORD_FILES if name in names]
    if former:
        raise WorkspaceFormatError(str(directory), f"{', '.join(former)} and no index.md record")


def _from_meta(meta: dict[str, object], body: str) -> EntityRecord:
    # The YAML loader yields JSON values only (no timestamps, no tags).
    return EntityRecord(canonical=cast("dict[str, JSONValue]", dict(meta)), body=body)


def _read_text(fs: FileSystem, directory: PathArg) -> str | None:
    try:
        return fs.read_text(_record_path(fs, directory))
    except (FileNotFoundError, IsADirectoryError, NotADirectoryError):
        return None


def read_record(fs: FileSystem, directory: PathArg) -> EntityRecord | None:
    """Read *directory*'s record, or ``None`` when it has none.

    ``None`` means ``index.md`` is absent or its frontmatter carries no
    ``type`` (a plain narrative file is not a record).

    Raises:
        WorkspaceFormatError: There is no record, and *directory* holds a
            record file an older molab wrote.
    """
    text = _read_text(fs, directory)
    if text is not None:
        meta, body = frontmatter.split(text)
        if meta.get("type"):
            return _from_meta(meta, body)
    _refuse_a_former_record(fs, directory)
    return None


def read_canonical(fs: FileSystem, directory: PathArg) -> dict[str, JSONValue] | None:
    """*directory*'s canonical zone, from the head alone; ``None`` when it has no record.

    What a loader needs to rebuild a Folder: the narrative is not read
    (:func:`read_record` reads it too).

    Raises:
        WorkspaceFormatError: There is no record, and *directory* holds a
            record file an older molab wrote.
    """
    head = frontmatter.read_head(fs, _record_path(fs, directory))
    if head and head.get("type"):
        return _from_meta(head, "").canonical
    _refuse_a_former_record(fs, directory)
    return None


def read_type(fs: FileSystem, directory: PathArg) -> str | None:
    """The record's ``type``, from the head only; ``None`` when there is no record.

    The discovery probe: it does not read the body, and it does not refuse a
    directory an older molab wrote (:func:`read_record` does).
    """
    head = frontmatter.read_head(fs, _record_path(fs, directory))
    if not head:
        return None
    found = head.get("type")
    return str(found) if found else None


def read_body(fs: FileSystem, directory: PathArg) -> str:
    """The narrative of *directory*'s ``index.md``; ``""`` when absent.

    A file with no frontmatter is all body.
    """
    text = _read_text(fs, directory)
    if text is None:
        return ""
    return frontmatter.split(text)[1]


@contextlib.contextmanager
def record_lock(fs: FileSystem, path: PathArg, level: PathArg | None) -> Generator[None]:
    """Advisory lock for one record file's read-modify-write.

    *level* is the level directory whose ``.molab/`` holds the lock. When
    *path* is that directory (its ``index.md``) the lock is the level's
    record lock; any other file a layer writes in place at that level (a
    document, a guide) gets its own lock there, keyed by its path.
    ``None`` is a file outside any workspace: the write runs unlocked. Not
    reentrant.
    """
    if level is None:
        yield
        return
    from .machine import RECORD_LOCK, level_lock

    if str(path) == str(level):
        name = RECORD_LOCK
    else:
        name = f"file-{hashlib.sha256(str(path).encode('utf-8')).hexdigest()[:20]}.lock"
    with level_lock(fs, level, name):
        yield


def _current(fs: FileSystem, directory: PathArg) -> EntityRecord:
    """What is on disk now, tolerant of a missing or plain-narrative file."""
    text = _read_text(fs, directory)
    if text is None:
        return EntityRecord(canonical={}, body="")
    meta, body = frontmatter.split(text)
    return _from_meta(meta, body)


def _render(record: EntityRecord) -> str:
    return frontmatter.dump(dict(record.canonical), record.body)


def update_record(
    fs: FileSystem,
    directory: PathArg,
    change: Callable[[EntityRecord], EntityRecord],
    *,
    locked: bool = True,
) -> EntityRecord:
    """Read-modify-write *directory*'s ``index.md`` under its record lock.

    *change* receives what is on disk (an empty record when nothing is) and
    returns the record to write. Nothing is written when it returns the same
    record, so a no-op write leaves the file's mtime alone.

    Returns:
        The record as it now stands on disk.
    """
    with record_lock(fs, directory, directory if locked else None):
        current = _current(fs, directory)
        updated = change(current)
        if updated != current:
            fs.mkdir(directory, parents=True, exist_ok=True)
            fs.atomic_write_text(_record_path(fs, directory), _render(updated))
        return updated


def write_record(
    fs: FileSystem,
    directory: PathArg,
    *,
    canonical: dict[str, JSONValue] | _Keep = KEEP,
    body: str | _Keep = KEEP,
    locked: bool = True,
) -> EntityRecord:
    """Replace the given zones of *directory*'s record; keep the others.

    Args:
        fs: The disk.
        directory: The Folder's directory.
        canonical: The new canonical zone (``model_dump(mode="json")`` with
            ``type`` first), or :data:`KEEP`.
        body: The new narrative, or :data:`KEEP`.
        locked: Take the level's record lock (``<directory>/.molab/lock``).

    Returns:
        The record as written.
    """

    def change(current: EntityRecord) -> EntityRecord:
        return EntityRecord(
            canonical=current.canonical if isinstance(canonical, _Keep) else dict(canonical),
            body=current.body if isinstance(body, _Keep) else body,
        )

    return update_record(fs, directory, change, locked=locked)


__all__ = [
    "ENTITY_FILENAME",
    "INDEX_FILENAME",
    "KEEP",
    "EntityRecord",
    "read_body",
    "read_canonical",
    "read_record",
    "read_type",
    "record_lock",
    "update_record",
    "write_record",
]
