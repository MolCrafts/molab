"""Writing into an attempt from outside its owner: a child process, an offline script (D94).

A child process molab started (``MOLAB_EXECUTION_DIR``) attaches with an
:class:`AttachedTracker`; a plain script with no run writes the same layout
into a directory with an :class:`OfflineTracker`. Neither writes
``execution.json``: their stdio and metrics land at their final paths, and a
file worth registering is only *staged* (``work/_molab/staged/`` plus one line
in ``work/_molab/staged.jsonl``). The owner folds the manifest at seal;
``molab runs adopt --from`` folds an offline directory. :class:`SealWatch`
keeps every writer out of a sealed attempt.
"""

from __future__ import annotations

import atexit
import json
import os
import platform
import shutil
import sys
import threading
import time
import warnings
from collections.abc import Callable, Iterable, Iterator
from dataclasses import dataclass, field
from datetime import UTC, datetime
from pathlib import Path, PurePosixPath
from typing import TYPE_CHECKING, Self

from molab._typing import JSONValue
from molab.atomicio import atomic_write_json

from .execution_dirs import WORK
from .metrics_seam import create_metrics_writer
from .tracked_metrics import TrackedMetrics
from .tracking_state import Stream, _unbind_process, current_task

if TYPE_CHECKING:
    from .fs import PathArg


class SealWatch:
    """Whether an attempt is still open, re-read at most every :data:`SEAL_CHECK_SECONDS`.

    One per writer of an attempt's evidence: an attached child's tracker, and
    the owner (its stdio and ``run.log``).

    Once the record carries ``sealed_at`` the watch stays closed and warns
    once (a ``RuntimeWarning`` naming *what* is dropped). Bytes written in the
    window before the seal is seen land after the sealed prefix: the seal's
    evidence digests cover only the first ``size`` bytes, so they stay
    verifiable (:meth:`ExecutionRepository.check_evidence`).
    """

    def __init__(self, record: Path, what: str) -> None:
        self._record = record
        self._what = what
        self._checked_at = time.monotonic()
        self._sealed = False
        self._lock = threading.Lock()

    def expire(self) -> None:
        """Forget the last read: the next :meth:`open` re-reads the record.

        The owner calls it right after its own seal, so a late write is
        refused at once instead of landing inside the check window.
        """
        with self._lock:
            self._checked_at = float("-inf")

    def open(self, *, fresh: bool = False) -> bool:
        """``False`` from the first check that finds the attempt sealed.

        *fresh* re-reads the record now instead of trusting the last read
        (``register``: rare, and a file staged after the fold is lost).
        """
        with self._lock:
            if self._sealed:
                return False
            now = time.monotonic()
            if not fresh and now - self._checked_at < SEAL_CHECK_SECONDS:
                return True
            self._checked_at = now
            if _read_sealed(self._record) is None:
                return True
            self._sealed = True
        warnings.warn(
            f"the attempt at {self._record.parent} is sealed; molab drops {self._what}",
            RuntimeWarning,
            stacklevel=3,
        )
        return False


#: The environment variable naming the attempt a child attaches to (absolute).
EXECUTION_DIR_ENV = "MOLAB_EXECUTION_DIR"


#: The environment variable naming the task that started a child.
TASK_ENV = "MOLAB_TASK"


#: Set (non-empty) by ``CommandTask``, which captures the child's stdout and
#: stderr and archives them itself; an attached child then copies no print,
#: so no line lands twice.
STDIO_CAPTURED_ENV = "MOLAB_STDIO_CAPTURED"


#: Where :func:`track` writes when nothing else applies.
DEFAULT_TRACK_DIR = "molab-track"


#: How often, at most, an attached child re-reads the seal before a write.
SEAL_CHECK_SECONDS = 5.0


#: The ``semantic_type`` of a metrics WAL. The file is evidence, not an asset.
METRICS_SEMANTIC_TYPE = "molplot.metrics"


#: ``work/_molab/``: what a child or an offline script leaves for the owner.
TRACK_DIR = PurePosixPath(WORK.name, "_molab")


#: Staged file bytes, ``work/_molab/staged/<n>-<basename>``.
STAGED_DIR = TRACK_DIR / "staged"


#: The staging manifest: one JSON line per staged file.
MANIFEST = TRACK_DIR / "staged.jsonl"


#: An offline directory's own record: start / finish times and the process.
TRACK_RECORD = TRACK_DIR / "track.json"


@dataclass(frozen=True)
class StagedFile:
    """A file a child or an offline script staged for the owner to register.

    Attributes:
        name: Title the owner registers the asset under.
        path: Where the bytes wait, relative to the tracked directory. A
            child's ``image_ref`` points here until the owner registers it.
        staged: Same relative path as :attr:`path`.
        media_type: The media type to record.
        semantic_type: Kept so an older manifest line still parses. Unused.
        tags: Tags recorded on the asset.
        task: The task that staged it (``MOLAB_TASK``), if any.
        created_at: When it was staged (ISO, UTC).
    """

    name: str
    path: str
    staged: str
    media_type: str | None = None
    semantic_type: str | None = None
    tags: dict[str, str] = field(default_factory=dict)
    task: str | None = None
    created_at: str = ""

    def to_line(self) -> str:
        """The manifest line, ending in a newline."""
        record = {
            "staged": self.staged,
            "name": self.name,
            "media_type": self.media_type,
            "semantic_type": self.semantic_type,
            "tags": self.tags,
            "task": self.task,
            "created_at": self.created_at,
        }
        return json.dumps(record, ensure_ascii=False, separators=(",", ":")) + "\n"

    @classmethod
    def from_line(cls, line: str) -> StagedFile:
        """Parse one manifest line.

        Raises:
            ValueError: The line is not a manifest entry, or its ``staged``
                path is not under ``work/_molab/staged/``.
        """
        try:
            raw = json.loads(line)
        except json.JSONDecodeError as exc:
            raise ValueError(f"not JSON: {exc}") from None
        if not isinstance(raw, dict):
            raise ValueError("not a JSON object")
        staged, name = raw.get("staged"), raw.get("name")
        if not isinstance(staged, str) or not isinstance(name, str):
            raise ValueError("an entry needs string 'staged' and 'name'")
        rel = PurePosixPath(staged)
        if rel.is_absolute() or ".." in rel.parts or rel.parent != STAGED_DIR:
            raise ValueError(f"staged path {staged!r} is not under {STAGED_DIR}/")
        _check_register_name(name)
        tags = raw.get("tags")

        def _text(key: str) -> str | None:
            value = raw.get(key)
            return value if isinstance(value, str) and value else None

        return cls(
            name=name,
            path=staged,
            staged=staged,
            media_type=_text("media_type"),
            semantic_type=_text("semantic_type"),
            tags={str(k): str(v) for k, v in tags.items()} if isinstance(tags, dict) else {},
            task=_text("task"),
            created_at=_text("created_at") or "",
        )

    @property
    def created_time(self) -> datetime | None:
        """:attr:`created_at` as a datetime, or ``None`` when missing or not ISO."""
        return _parse_time(self.created_at)

    def metadata(self, staged_by: str) -> dict[str, JSONValue]:
        """Tags the owner records: ``staged_by``, the task, and the entry's tags."""
        meta: dict[str, JSONValue] = {"staged_by": staged_by}
        if self.task:
            # ``task_id`` is the producer key the server and the cache read.
            meta["task"] = self.task
            meta["task_id"] = self.task
        if self.tags:
            meta["tags"] = dict(self.tags)
        return meta

    def path_in(self, execution_dir: Path) -> Path:
        """The staged file under *execution_dir*.

        Raises:
            FileNotFoundError: The entry names a path outside ``work/_molab/staged/``,
                or the file is gone.
        """
        staged = execution_dir / self.staged
        if staged.parent != execution_dir / STAGED_DIR or not staged.exists():
            raise FileNotFoundError(f"{self.staged} is not a staged file")
        return staged


def _check_register_name(name: str) -> None:
    """Refuse a title that cannot be a staged file name.

    Raises:
        ValueError: *name* is empty, absolute, or has ``..``.
    """
    rel = PurePosixPath(name)
    if not name or rel.is_absolute() or ".." in rel.parts or rel.as_posix() != name:
        raise ValueError(f"asset title must be a plain relative name: {name!r}")
    if rel.parts[0] == "_molab":
        raise ValueError("_molab is reserved")


def manifest_entries(directory: Path) -> Iterator[tuple[int, StagedFile | ValueError]]:
    """Each line of *directory*'s staging manifest, parsed or with why it is not.

    Yields ``(line number, entry or error)``; blank lines are skipped. Nothing
    when there is no manifest.
    """
    path = directory / MANIFEST
    if not path.is_file():
        return
    text = path.read_text(encoding="utf-8", errors="replace")
    for number, line in enumerate(text.splitlines(), start=1):
        if not line.strip():
            continue
        try:
            yield number, StagedFile.from_line(line)
        except ValueError as exc:
            yield number, exc


def fold_manifest(
    entries: Iterable[tuple[int, StagedFile | ValueError]],
    fold: Callable[[StagedFile], None],
    report: Callable[[str], None],
) -> None:
    """Hand each manifest entry to *fold*; *report* each one that fails.

    An entry the manifest could not parse, or one *fold* raises on, is
    reported (``staged file work/_molab/staged.jsonl:<line> not recorded: …``)
    and the rest still fold: one bad entry does not fail the attempt.
    """
    for number, entry in entries:
        try:
            if isinstance(entry, ValueError):
                raise entry
            fold(entry)
        except Exception as exc:
            report(f"staged file {MANIFEST}:{number} not recorded: {type(exc).__name__}: {exc}")


def staged_since(directory: Path, folded: int) -> list[str]:
    """What was staged in *directory* after the first *folded* manifest entries.

    A name for each, or ``staged.jsonl:<line>`` for an entry that does not parse.
    """
    return [
        entry.name if isinstance(entry, StagedFile) else f"{MANIFEST}:{number}"
        for number, entry in list(manifest_entries(directory))[folded:]
    ]


@dataclass(frozen=True)
class TrackedDirectory:
    """What an offline :func:`track` directory holds, for ``runs adopt --from``.

    Attributes:
        root: The directory.
        stdio: Stream -> its existing log file (``stdout.log`` / ``stderr.log``).
        metrics: The ``*.mlp.jsonl`` WALs at the directory root.
        staged: The staged files, in manifest order.
        started_at: ``track.json``'s start, if recorded.
        finished_at: ``track.json``'s finish, if recorded.
    """

    root: Path
    stdio: dict[str, Path]
    metrics: tuple[Path, ...]
    staged: tuple[StagedFile, ...]
    started_at: datetime | None = None
    finished_at: datetime | None = None

    def files(self) -> list[Path]:
        """Every file an adoption moves."""
        return [
            *self.stdio.values(),
            *self.metrics,
            *(self.root / entry.staged for entry in self.staged),
        ]


def _parse_time(value: object) -> datetime | None:
    if not isinstance(value, str):
        return None
    try:
        parsed = datetime.fromisoformat(value)
    except ValueError:
        return None
    return parsed if parsed.tzinfo is not None else parsed.astimezone()


def read_tracked(directory: PathArg) -> TrackedDirectory:
    """Read an offline :func:`track` directory without changing it.

    Raises:
        FileNotFoundError: *directory* is not a directory.
        ValueError: A manifest line is malformed.
    """
    from .execution_fields import STDIO_FILES

    root = Path(str(directory))
    if not root.is_dir():
        raise FileNotFoundError(f"{root} is not a directory")
    stdio = {stream: root / name for stream, name in STDIO_FILES.items() if (root / name).is_file()}
    metrics = tuple(sorted(p for p in root.glob("*.mlp.jsonl") if p.is_file()))
    entries: list[StagedFile] = []
    for number, entry in manifest_entries(root):
        if isinstance(entry, ValueError):
            raise ValueError(f"{root / MANIFEST}:{number}: {entry}")
        entries.append(entry)
    started = finished = None
    record = root / TRACK_RECORD
    if record.is_file():
        try:
            raw = json.loads(record.read_text(encoding="utf-8"))
        except json.JSONDecodeError as exc:
            raise ValueError(f"{record}: not JSON: {exc}") from None
        if isinstance(raw, dict):
            started = _parse_time(raw.get("started_at"))
            finished = _parse_time(raw.get("finished_at"))
    return TrackedDirectory(
        root=root,
        stdio=stdio,
        metrics=metrics,
        staged=tuple(entries),
        started_at=started,
        finished_at=finished,
    )


class _AppendFiles:
    """Unbuffered ``O_APPEND`` writers: one descriptor and one lock per file.

    Each write is one ``os.write`` of the whole text, so lines from the owner
    and from other children appending to the same file never interleave
    within a write on a local filesystem.
    """

    _FLAGS = os.O_WRONLY | os.O_APPEND | os.O_CREAT | getattr(os, "O_BINARY", 0)

    def __init__(self) -> None:
        self._lock = threading.Lock()
        self._files: dict[Path, tuple[int, threading.Lock]] = {}

    def write(self, path: Path, text: str) -> None:
        data = text.encode("utf-8", errors="replace")
        with self._lock:
            entry = self._files.get(path)
            if entry is None:
                path.parent.mkdir(parents=True, exist_ok=True)
                entry = (os.open(path, self._FLAGS, 0o644), threading.Lock())
                self._files[path] = entry
        fd, lock = entry
        with lock:
            view = memoryview(data)
            while view:
                view = view[os.write(fd, view) :]

    def close(self) -> None:
        with self._lock:
            files, self._files = self._files, {}
        for fd, _lock in files.values():
            os.close(fd)


class _StagingTracker:
    """The tracking surface of a process that does not own the attempt (D94).

    stdio goes to ``<dir>/stdout.log`` / ``stderr.log`` and metrics to
    ``<dir>/<stem>.mlp.jsonl`` (through the seam), both appended
    with ``O_APPEND``. A file worth registering is copied into
    ``<dir>/work/_molab/staged/<n>-<basename>`` and announced by one line in
    ``<dir>/work/_molab/staged.jsonl``. Nothing here writes
    ``execution.json``.
    """

    #: ``metadata.staged_by`` of what this tracker stages.
    staged_by = "child"

    def __init__(self, directory: Path, *, task: str | None) -> None:
        from .execution_fields import STDIO_FILES

        self._dir = directory
        self._task = task
        self._stdio_paths: dict[str, Path] = {
            stream: directory / name for stream, name in STDIO_FILES.items()
        }
        self._files = _AppendFiles()
        self._stage_lock = threading.Lock()
        self._metrics: TrackedMetrics | None = None
        self._copy_stdio = not os.environ.get(STDIO_CAPTURED_ENV)
        self._claim_with = False
        self._withs: list[bool] = []

    @property
    def execution_dir(self) -> Path:
        """The directory this tracker writes into."""
        return self._dir

    @property
    def task(self) -> str | None:
        """The task this process runs for (``MOLAB_TASK``), if any."""
        return self._task

    def _writable(self, *, fresh: bool = False) -> bool:  # noqa: ARG002 — no seal to watch
        """Whether a write may land now; *fresh* skips any cached seal read."""
        return True

    def write_stdio(self, stream: Stream, text: str, *, flush: bool = False) -> None:  # noqa: ARG002 — unbuffered
        """Append *text* to ``stdout.log`` / ``stderr.log`` in one write.

        Nothing is copied when the parent captures this process's streams
        (``MOLAB_STDIO_CAPTURED``) or once the attempt is sealed.
        """
        if not self._copy_stdio or not self._writable():
            return
        self._files.write(self._stdio_paths[stream], text)

    def _append_wal(self, name: str | Path, line: str) -> None:
        if not self._writable():
            return
        self._files.write(self._dir / name, line if line.endswith("\n") else line + "\n")

    @property
    def metrics(self) -> TrackedMetrics:
        """Metrics appended live to ``<dir>/metrics.mlp.jsonl``."""
        if self._metrics is None:
            sink = create_metrics_writer(self._dir, self._append_wal)
            self._metrics = TrackedMetrics(
                sink, register=self.register, execution_dir=self._dir, task=self._task
            )
        return self._metrics

    def register(
        self,
        data: object,
        *,
        title: str,
        media_type: str | None = None,
        tags: dict[str, str] | None = None,
    ) -> StagedFile:
        """Stage *data* for the owner to register as an asset titled *title*.

        The same forms as ``ExecutionContext.register``: a path to a file or
        directory (copied, so later changes to it are not recorded), or bytes
        / a dict or list (as JSON) / anything else (as text).

        Raises:
            ValueError: *title* is empty or already staged here.
            FileNotFoundError: A path that does not exist.
            RuntimeError: The attempt is sealed.
        """
        if not self._writable(fresh=True):
            raise RuntimeError(f"cannot stage a file: the attempt at {self._dir} is sealed")
        source: Path | None = None
        if isinstance(data, Path):
            source = data
            if not source.exists():
                raise FileNotFoundError(source)
        elif isinstance(data, str) and Path(data).exists():
            source = Path(data)
        if not title or not title.strip():
            raise ValueError("register requires a title")
        label = title.strip()
        _check_register_name(label)
        task = current_task() or self._task
        with self._stage_lock:
            if any(
                isinstance(entry, StagedFile) and entry.name == label
                for _, entry in manifest_entries(self._dir)
            ):
                raise ValueError(f"{label!r} is already staged; stage it under another title")
            is_dir = source is not None and source.is_dir()
            target = self._reserve(PurePosixPath(label).name, is_dir=is_dir)
            try:
                if source is None:
                    _write_data(target, data)
                elif is_dir:
                    shutil.copytree(source, target, dirs_exist_ok=True)
                else:
                    shutil.copyfile(source, target)
            except BaseException:
                if target.is_dir():
                    shutil.rmtree(target, ignore_errors=True)
                else:
                    target.unlink(missing_ok=True)
                raise
            relative = target.relative_to(self._dir).as_posix()
            staged = StagedFile(
                name=label,
                path=relative,
                staged=relative,
                media_type=media_type,
                tags=dict(tags or {}),
                task=task,
                created_at=datetime.now(UTC).isoformat(),
            )
            self._files.write(self._dir / MANIFEST, staged.to_line())
        return staged

    def _reserve(self, basename: str, *, is_dir: bool) -> Path:
        """Claim ``staged/<n>-<basename>`` exclusively, even against other processes."""
        staged_dir = self._dir / STAGED_DIR
        staged_dir.mkdir(parents=True, exist_ok=True)
        n = sum(1 for _ in staged_dir.iterdir()) + 1
        while True:
            candidate = staged_dir / f"{n}-{basename}"
            try:
                if is_dir:
                    candidate.mkdir()
                else:
                    os.close(os.open(candidate, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o644))
            except FileExistsError:
                n += 1
                continue
            return candidate

    def child_env(self) -> dict[str, str]:
        """``MOLAB_EXECUTION_DIR`` and ``MOLAB_TASK`` for a subprocess of this one."""
        return {EXECUTION_DIR_ENV: str(self._dir), TASK_ENV: current_task() or self._task or ""}

    def close(self) -> None:
        """Close the open files and stop being this process's tracker. Idempotent."""
        _unbind_process(self)
        self._files.close()

    def __enter__(self) -> Self:
        self._withs.append(self._claim_with)
        self._claim_with = False
        return self

    def __exit__(self, *exc_info: object) -> bool:
        if self._withs and self._withs.pop():
            self.close()
        return False


def _write_data(target: Path, data: object) -> None:
    """Write in-memory *data* the way ``ExecutionContext.register`` does."""
    if isinstance(data, (bytes, bytearray)):
        target.write_bytes(bytes(data))
    elif isinstance(data, (dict, list)):
        target.write_text(json.dumps(data, indent=2, default=str), encoding="utf-8")
    else:
        target.write_text(str(data), encoding="utf-8")


def _read_record(record: Path) -> dict[str, object]:
    """An attempt record as raw JSON, or ``{}`` when it does not read."""
    try:
        raw = json.loads(record.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return {}
    return raw if isinstance(raw, dict) else {}


def _read_sealed(record: Path) -> str | None:
    """The seal of an attempt record (``sealed_at``), or ``None`` when open or unreadable."""
    sealed = _read_record(record).get("sealed_at")
    return sealed if isinstance(sealed, str) and sealed else None


def _owner_host(record: Path) -> str | None:
    """The host the attempt's owner runs on (``executor.host``), when recorded."""
    executor = _read_record(record).get("executor")
    host = executor.get("host") if isinstance(executor, dict) else None
    return host if isinstance(host, str) and host else None


class AttachedTracker(_StagingTracker):
    """A child process writing into its parent's attempt (D94).

    :func:`track` returns one when ``MOLAB_EXECUTION_DIR`` is set. stdio and
    metrics land at their final paths; files are staged, and the owner
    registers them when it seals. A metric record carries ``tags.task`` from
    ``MOLAB_TASK``. ``with`` is a no-op.

    The seal is re-read at most every :data:`SEAL_CHECK_SECONDS` before a
    write. After it, a print or a metric is dropped (one ``RuntimeWarning``,
    never an exception), and ``register`` raises.

    Under an offline directory (``work/_molab/track.json``, no
    ``execution.json``) there is no seal to check.

    The child must run on the owner's host. Appends from several hosts to one
    file over a network filesystem can interleave or be lost, so a child on
    another host is refused. There, unset ``MOLAB_EXECUTION_DIR``, track into an
    offline directory (``molab.track(dir)``) and fold it in with
    ``molab runs adopt``.

    Args:
        execution_dir: The attempt (or offline) directory.
        task: The task that started this process.

    Raises:
        RuntimeError: The directory has no ``execution.json`` (and is not an
            offline directory), the attempt is already sealed, or its owner
            runs on another host.
    """

    def __init__(self, execution_dir: PathArg, *, task: str | None = None) -> None:
        from .execution_fields import EXECUTION_RECORD_FILENAME

        directory = Path(str(execution_dir)).absolute()
        record = directory / EXECUTION_RECORD_FILENAME
        self._watch: SealWatch | None = None
        if record.is_file():
            sealed = _read_sealed(record)
            if sealed is not None:
                raise RuntimeError(
                    f"cannot attach to {directory}: the attempt was sealed at {sealed}"
                )
            owner = _owner_host(record)
            if owner is not None and owner != platform.node():
                raise RuntimeError(
                    f"cannot attach to {directory}: its owner runs on {owner!r}, this is "
                    f"{platform.node()!r}. Appends from several hosts to one file are not "
                    f"safe on a network filesystem; unset {EXECUTION_DIR_ENV} there, track "
                    "into an offline directory (molab.track(dir)) and fold it in with "
                    "molab runs adopt"
                )
            self._watch = SealWatch(record, "this process's later prints and metrics")
        elif not (directory / TRACK_RECORD).is_file():
            raise RuntimeError(
                f"cannot attach to {directory}: it has no {EXECUTION_RECORD_FILENAME}"
            )
        super().__init__(directory, task=task or None)

    def _writable(self, *, fresh: bool = False) -> bool:
        return self._watch is None or self._watch.open(fresh=fresh)


class OfflineTracker(_StagingTracker):
    """A script with no molab around it, writing the attempt layout into a directory (D94).

    ``stdout.log`` / ``stderr.log``, ``metrics.mlp.jsonl``, the staged
    files and their manifest, plus ``work/_molab/track.json``
    (``started_at``, host, pid, argv, python, cwd), whose ``finished_at`` is
    written by :meth:`close`, at interpreter exit, or when the first ``with``
    around it exits. ``molab runs adopt RUN -p P -e E --from DIR`` folds the
    directory into a sealed attempt.

    A directory written before keeps its first ``started_at``: it is one
    attempt, adopted once.

    Args:
        directory: Where to write; created when missing.
    """

    staged_by = "offline"

    def __init__(self, directory: PathArg = DEFAULT_TRACK_DIR) -> None:
        root = Path(str(directory)).absolute()
        root.mkdir(parents=True, exist_ok=True)
        super().__init__(root, task=None)
        self._closed = False
        self._claim_with = True
        started = datetime.now(UTC).isoformat()
        previous = _read_track_record(root / TRACK_RECORD)
        if previous is not None and isinstance(previous.get("started_at"), str):
            started = str(previous["started_at"])
        self._track: dict[str, JSONValue] = {
            "started_at": started,
            "finished_at": None,
            "host": platform.node(),
            "pid": os.getpid(),
            "argv": list(sys.argv),
            "python": sys.version,
            "cwd": str(Path.cwd()),
        }
        self._write_record()
        atexit.register(self.close)

    def _write_record(self) -> None:
        path = self._dir / TRACK_RECORD
        path.parent.mkdir(parents=True, exist_ok=True)
        atomic_write_json(path, self._track)

    def close(self) -> None:
        """Write ``finished_at`` and close the files. Idempotent."""
        if self._closed:
            return
        self._closed = True
        atexit.unregister(self.close)
        try:
            self._track["finished_at"] = datetime.now(UTC).isoformat()
            self._write_record()
        finally:
            super().close()


def _read_track_record(path: Path) -> dict[str, JSONValue] | None:
    try:
        raw = json.loads(path.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return None
    return raw if isinstance(raw, dict) else None


__all__ = [
    "DEFAULT_TRACK_DIR",
    "EXECUTION_DIR_ENV",
    "MANIFEST",
    "METRICS_SEMANTIC_TYPE",
    "SEAL_CHECK_SECONDS",
    "STAGED_DIR",
    "STDIO_CAPTURED_ENV",
    "TASK_ENV",
    "TRACK_DIR",
    "TRACK_RECORD",
    "AttachedTracker",
    "OfflineTracker",
    "SealWatch",
    "StagedFile",
    "TrackedDirectory",
    "fold_manifest",
    "manifest_entries",
    "read_tracked",
    "staged_since",
]
