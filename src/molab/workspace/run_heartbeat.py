"""The owner heartbeat of one attempt: the mtime of its directory.

A live owner touches the attempt directory itself, ``executions/eNN/``, every
:data:`HEARTBEAT_INTERVAL_SECONDS`. There is no heartbeat file: the
directory's own mtime is the signal, and creating or renaming a file in it
(the atomic ``execution.json`` rewrite at claim time included) refreshes it
too, which only ever makes the attempt look more alive.

Only a claimed attempt (``running`` / ``finalizing``) is judged
(:func:`is_stale`). A ``queued`` one has not been claimed — an HPC job may
wait in its queue for hours — and a sealed one has no owner.

This module is the sole heartbeat implementation. ``ExecutionContext``
drives it through :class:`Heartbeat`; the reapers read it. All I/O goes
through :meth:`Folder._disk` (``FileSystem.touch`` / ``stat``), so a remote
workspace heartbeats exactly like a local one.
"""

from __future__ import annotations

import threading
import time
from typing import TYPE_CHECKING

from mollog import get_logger

from .domain import ExecutionStatus
from .naming import EXECUTION_CONTAINER

if TYPE_CHECKING:
    from .domain import Execution
    from .run import Run

_logger = get_logger(__name__)

HEARTBEAT_INTERVAL_SECONDS = 30.0
HEARTBEAT_STALE_SECONDS = 600.0

#: The statuses of an attempt its owner has claimed; only these are judged.
CLAIMED_STATUSES = frozenset({ExecutionStatus.RUNNING, ExecutionStatus.FINALIZING})

__all__ = [
    "CLAIMED_STATUSES",
    "HEARTBEAT_INTERVAL_SECONDS",
    "HEARTBEAT_STALE_SECONDS",
    "Heartbeat",
    "heartbeat_age",
    "is_stale",
    "touch_attempt",
]


def _attempt_dir(run: Run, execution_id: str) -> str:
    return run._disk().join(run.run_dir, EXECUTION_CONTAINER, execution_id)


def touch_attempt(run: Run, execution_id: str) -> None:
    """Refresh the mtime of the attempt directory."""
    run._disk().touch(_attempt_dir(run, execution_id))


def heartbeat_age(run: Run, execution_id: str) -> float | None:
    """Seconds since the attempt directory last changed; ``None`` when it is gone."""
    try:
        mtime = run._disk().stat(_attempt_dir(run, execution_id)).mtime
    except FileNotFoundError:
        return None
    return time.time() - mtime


def is_stale(run: Run, state: Execution) -> bool:
    """Whether a claimed attempt's directory has not changed for the threshold.

    A queued or sealed attempt is never stale. A claimed attempt whose
    directory is gone is stale: nothing can still be running in it.
    """
    if state.status not in CLAIMED_STATUSES:
        return False
    age = heartbeat_age(run, state.id)
    return age is None or age > HEARTBEAT_STALE_SECONDS


class Heartbeat:
    """The owner's heartbeat for one attempt: a thread that keeps its directory fresh.

    :meth:`start` touches the directory and starts a daemon thread that
    touches it every :data:`HEARTBEAT_INTERVAL_SECONDS`; :meth:`stop` ends
    the thread. Nothing is left behind to remove.
    """

    def __init__(self, run: Run, execution_id: str) -> None:
        self._run = run
        self._execution_id = execution_id
        self._stop: threading.Event | None = None
        self._thread: threading.Thread | None = None

    def start(self) -> None:
        """Touch the attempt directory now and start the thread that keeps touching it."""
        touch_attempt(self._run, self._execution_id)
        stop = threading.Event()
        thread = threading.Thread(
            target=self.loop,
            args=(stop,),
            name=f"molab-execution-heartbeat-{self._execution_id}",
            daemon=True,
        )
        self._stop = stop
        self._thread = thread
        thread.start()

    def stop(self) -> None:
        """End the thread (waits up to 5 s); a heartbeat never started is a no-op."""
        if self._stop is not None:
            self._stop.set()
        if self._thread is not None:
            self._thread.join(timeout=5)
        self._stop = None
        self._thread = None

    def loop(self, stop: threading.Event) -> None:
        """Touch the attempt directory every interval until *stop* is set."""
        # A remote ``touch`` can fail transiently; one failure must not kill
        # the thread, or the owner looks stale while it is still running.
        while not stop.wait(HEARTBEAT_INTERVAL_SECONDS):
            try:
                touch_attempt(self._run, self._execution_id)
            except Exception:
                _logger.warning(
                    f"heartbeat touch failed for execution {self._execution_id}; "
                    "retrying next interval",
                    exc_info=True,
                )
