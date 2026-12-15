"""``molab.track`` and ``molab.print`` (D92, D94).

:func:`print` has the builtin's signature and behaviour. It always writes to
the original target first, then copies the same text into the current
execution's ``stdout.log`` / ``stderr.log``. Outside an execution it is the
builtin. Opt in per module with ``from molab import print``; nothing is
captured at the file-descriptor level and ``sys.stdout`` is never replaced.
A ``from molab import *`` also shadows the builtin in that module, which is
the same function outside an execution.

:func:`track` returns the current execution, or an
:class:`~molab.workspace.tracking_staging.AttachedTracker` in a child process
molab started (``MOLAB_EXECUTION_DIR``), or a live execution of a run it
opens, or an :class:`~molab.workspace.tracking_staging.OfflineTracker` that
writes the same layout into a plain directory.

The current execution itself is :mod:`molab.workspace.tracking_state`; metrics
are :mod:`molab.workspace.tracked_metrics`. Stdlib only at import (plus
``mollog``, ``molab.atomicio`` and the stdlib-only ``metrics_seam`` /
``execution_dirs``), so ``import molab`` stays light.
"""

from __future__ import annotations

import builtins
import os
import sys
import threading
from collections.abc import Mapping
from pathlib import Path
from typing import IO, TYPE_CHECKING

from mollog import get_logger

from molab._typing import JSONValue

from .tracking_staging import (
    DEFAULT_TRACK_DIR,
    EXECUTION_DIR_ENV,
    TASK_ENV,
    AttachedTracker,
    OfflineTracker,
    SealWatch,
    _StagingTracker,
)
from .tracking_state import Stream, Tracker, _bind_process, current

if TYPE_CHECKING:
    from _typeshed import SupportsWrite

    from .execution_context import ExecutionContext
    from .fs import PathArg

_logger = get_logger(__name__)


class StdioFiles:
    """The two append handles of one execution's stdio.

    Each handle opens on its first write (text mode, utf-8,
    ``errors="replace"``, ``newline=""`` so bytes are written as given) and
    has its own lock, so one write — one whole ``print`` call — never
    interleaves with another on the same stream. Writes are buffered;
    ``flush=True``, :meth:`flush` and :meth:`close` push them to disk.

    After :meth:`close` a write still lands, through a one-shot append, so a
    late ``ctx.log("stdout").append`` keeps working and leaks no handle.
    Local filesystem only, like every in-process execution.

    Given a :class:`SealWatch`, a write is dropped once the attempt is seen
    sealed: a ``cancel`` or the reaper may seal it from another process while
    the body still prints, and nothing lands after the owner's own seal.

    Args:
        execution_dir: The attempt's directory.
        names: File name per stream (``execution_fields.STDIO_FILES``).
        watch: The attempt's seal watch; ``None`` writes unchecked.
    """

    def __init__(
        self, execution_dir: Path, names: Mapping[str, str], *, watch: SealWatch | None = None
    ) -> None:
        self._paths: dict[str, Path] = {
            stream: execution_dir / name for stream, name in names.items()
        }
        self._locks: dict[str, threading.Lock] = {stream: threading.Lock() for stream in names}
        self._handles: dict[str, IO[str]] = {}
        self._closed: set[str] = set()
        self._watch = watch

    def path(self, stream: Stream) -> Path:
        """The file *stream* is appended to."""
        return self._paths[stream]

    def write(self, stream: Stream, text: str, *, flush: bool = False) -> None:
        """Append *text* to *stream* as one locked write; dropped once the attempt is sealed."""
        if self._watch is not None and not self._watch.open():
            return
        path = self._paths[stream]
        with self._locks[stream]:
            if stream in self._closed:
                with path.open("a", encoding="utf-8", errors="replace", newline="") as handle:
                    handle.write(text)
                return
            handle = self._handles.get(stream)
            if handle is None:
                path.parent.mkdir(parents=True, exist_ok=True)
                # Line-buffered, so a live ``/logs/{stream}`` poll sees each line as it is printed.
                handle = path.open("a", encoding="utf-8", errors="replace", newline="", buffering=1)
                self._handles[stream] = handle
            handle.write(text)
            if flush:
                handle.flush()

    def flush(self, stream: Stream | None = None) -> None:
        """Push buffered writes of *stream* (or of both) to disk."""
        for name in (stream,) if stream is not None else tuple(self._locks):
            with self._locks[name]:
                handle = self._handles.get(name)
                if handle is not None:
                    handle.flush()

    def close(self) -> None:
        """Flush and close both handles. Idempotent."""
        for name, lock in self._locks.items():
            with lock:
                handle = self._handles.pop(name, None)
                self._closed.add(name)
                if handle is not None:
                    handle.close()


"""The execution this context runs inside, or ``None``."""


"""The workflow task this context runs inside, or ``None``."""


"""The tracker :func:`track` bound for the whole process (cases 2 and 4), or ``None``.

Consulted only when no execution is current in the context, so a
``run.start()`` inside a tracked script is still current for its body.
"""


def _void_claim(tracker: Tracker) -> None:
    """A tracker handed out again by :func:`track` is borrowed: its ``with`` ends nothing."""
    if isinstance(tracker, _StagingTracker):
        tracker._claim_with = False
        return
    from .execution_context import ExecutionContext

    if isinstance(tracker, ExecutionContext):
        tracker._release_track_claim()


def _open_run(
    root: Path, project: str, experiment: str, params: dict[str, JSONValue] | None
) -> ExecutionContext:
    from .workspace import Workspace

    workspace = Workspace(root)
    run = workspace.add_project(project).add_experiment(experiment).add_run(params=params)
    return run.start()._enter_for_track()


def track(
    dir: PathArg | None = None,
    *,
    project: str | None = None,
    experiment: str | None = None,
    params: dict[str, JSONValue] | None = None,
) -> Tracker:
    """The tracking surface for code that is not a molab task (D94).

    Decided in this order:

    1. An execution is current (``run.start()``, a workflow task, an earlier
       ``track()``): that one, unchanged.
    2. ``MOLAB_EXECUTION_DIR`` is set (a child of a molab execution): an
       :class:`AttachedTracker` on it, current for this process.
    3. *project* and *experiment* are given and the working directory is
       inside a workspace: the experiment is opened (idempotent on its name),
       a run is added with *params*, and its ``run.start()`` is entered and
       returned — a live attempt, sealed when the first ``with`` around it
       exits (or at interpreter exit, failed when an uncaught exception ended
       the script).
    4. Otherwise: an :class:`OfflineTracker` writing into *dir*
       (``./molab-track`` by default), current for this process. Adopt it
       later with ``molab runs adopt RUN -p P -e E --from DIR``.

    Every result works as a context manager; for cases 1 and 2 ``with`` is a
    no-op.

    Args:
        dir: The offline directory (case 4 only).
        project: The project of a new run (case 3).
        experiment: The experiment of a new run (case 3).
        params: The new run's parameters (case 3).

    Raises:
        ValueError: Only one of *project* / *experiment* is given.
        RuntimeError: ``MOLAB_EXECUTION_DIR`` names a sealed or missing attempt.
    """
    tracker = current()
    if tracker is not None:
        _void_claim(tracker)
        return tracker
    if (project is None) != (experiment is None):
        raise ValueError("molab.track: pass both project and experiment, or neither")
    attached_dir = os.environ.get(EXECUTION_DIR_ENV)
    if attached_dir:
        attached = AttachedTracker(attached_dir, task=os.environ.get(TASK_ENV) or None)
        _bind_process(attached)
        return attached
    if project is not None and experiment is not None:
        from .workspace import Workspace

        root = Workspace.enclosing_root(Path.cwd())
        if root is not None:
            return _open_run(Path(root), project, experiment, params)
        _logger.info(
            f"molab.track: {Path.cwd()} is not inside a workspace; tracking offline "
            f"into {dir if dir is not None else DEFAULT_TRACK_DIR}"
        )
    offline = OfflineTracker(dir if dir is not None else DEFAULT_TRACK_DIR)
    _bind_process(offline)
    return offline


_warn_lock = threading.Lock()


_warned = False


def _warn_copy_failed() -> None:
    """Log the first failure to copy a print into the execution; then stay quiet."""
    global _warned
    with _warn_lock:
        if _warned:
            return
        _warned = True
    _logger.warning(
        "molab.print could not copy output into the current execution's stdio log; "
        "the original output is unaffected (logged once per process)",
        exc_info=True,
    )


def _stream_of(file: object) -> Stream | None:
    """Which execution stream a ``print(file=…)`` target is, if any."""
    if file is None or file is sys.stdout or file is sys.__stdout__:
        return "stdout"
    if file is sys.stderr or file is sys.__stderr__:
        return "stderr"
    return None


# Shadows the builtin on purpose: user code opts in with ``from molab import print``.
def print(
    *values: object,
    sep: str | None = " ",
    end: str | None = "\n",
    file: SupportsWrite[str] | None = None,
    flush: bool = False,
) -> None:
    """The builtin ``print``, also recorded in the current execution's stdio.

    Writes to the original target exactly as the builtin does. Then, inside
    an execution, appends the same text to ``stdout.log`` (``file`` is
    ``None`` or the standard output) or ``stderr.log`` (the standard error).
    Any other ``file`` is not copied. A failure to copy never reaches the
    caller; it is logged once.
    """
    # typeshed overloads ``print`` on ``flush`` (a flushable file when it is
    # true); the arguments are forwarded unchanged, so the call is the user's.
    builtins.print(*values, sep=sep, end=end, file=file, flush=flush)  # ty: ignore[no-matching-overload]
    tracker = current()
    if tracker is None:
        return
    stream = _stream_of(file)
    if stream is None:
        return
    try:
        text = (sep if sep is not None else " ").join(map(str, values)) + (
            end if end is not None else "\n"
        )
        tracker.write_stdio(stream, text, flush=flush)
    except Exception:  # broad-ok: _warn_copy_failed logs it once; the print itself already happened
        _warn_copy_failed()


__all__ = [
    "StdioFiles",
    "print",
    "track",
]
