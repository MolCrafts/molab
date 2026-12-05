"""Per-Execution ``alive`` heartbeat — ownership by mtime, not JSON.

A live owner touches an empty file named :data:`ALIVE_NAME` inside the
physical Execution directory every :data:`HEARTBEAT_INTERVAL_SECONDS`.
Cross-host reapers treat an Execution as stale only when that file exists
and its mtime is older than :data:`HEARTBEAT_STALE_SECONDS`. A missing
file is **not** stale (the worker may still be starting, or an HPC job may
not have claimed yet).

This module is the sole heartbeat implementation. ``ExecutionContext``
drives it through :class:`Heartbeat` (``touch_alive`` on entry and every
interval from its thread, ``unlink_alive`` on exit); the reapers read it. All I/O goes through
:meth:`Folder._disk` (``FileSystem.touch`` / ``stat`` / ``remove``), so a
remote workspace heartbeats exactly like a local one.
"""

from __future__ import annotations

import threading
import time
from typing import TYPE_CHECKING

from mollog import get_logger

if TYPE_CHECKING:
    from .run import Run

_logger = get_logger(__name__)

ALIVE_NAME = "alive"
HEARTBEAT_INTERVAL_SECONDS = 30.0
HEARTBEAT_STALE_SECONDS = 600.0

__all__ = [
    "ALIVE_NAME",
    "HEARTBEAT_INTERVAL_SECONDS",
    "HEARTBEAT_STALE_SECONDS",
    "Heartbeat",
    "alive_mtime",
    "is_alive_stale",
    "touch_alive",
    "unlink_alive",
]


def _alive_path(run: Run, execution_id: str) -> str:
    fs = run._disk()
    return fs.join(run.run_dir, "executions", execution_id, ALIVE_NAME)


def touch_alive(run: Run, execution_id: str) -> None:
    """Create or refresh the empty per-Execution ``alive`` file."""
    run._disk().touch(_alive_path(run, execution_id))


def alive_mtime(run: Run, execution_id: str) -> float | None:
    """Return the Execution's ``alive`` mtime, or ``None`` if it does not exist."""
    fs = run._disk()
    path = _alive_path(run, execution_id)
    try:
        if not fs.exists(path):
            return None
        return fs.stat(path).mtime
    except FileNotFoundError:
        return None


def is_alive_stale(run: Run, execution_id: str) -> bool:
    """Whether the Execution's ``alive`` exists and is older than the threshold.

    A missing file is **not** stale.
    """
    mtime = alive_mtime(run, execution_id)
    if mtime is None:
        return False
    return (time.time() - mtime) > HEARTBEAT_STALE_SECONDS


def unlink_alive(run: Run, execution_id: str) -> None:
    """Remove the Execution's ``alive`` file; missing is a no-op."""
    run._disk().rm(_alive_path(run, execution_id))


class Heartbeat:
    """The owner's heartbeat for one Execution: a thread that keeps ``alive`` fresh.

    :meth:`start` touches the file and starts a daemon thread that touches it
    every :data:`HEARTBEAT_INTERVAL_SECONDS`; :meth:`stop` ends the thread;
    :meth:`remove` deletes the file once the attempt is over.
    """

    def __init__(self, run: Run, execution_id: str) -> None:
        self._run = run
        self._execution_id = execution_id
        self._stop: threading.Event | None = None
        self._thread: threading.Thread | None = None

    def start(self) -> None:
        """Touch ``alive`` now and start the thread that keeps touching it."""
        touch_alive(self._run, self._execution_id)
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
        """Touch ``alive`` every interval until *stop* is set."""
        # A remote ``touch`` can fail transiently; one failure must not kill
        # the thread, or the owner looks stale while it is still running.
        while not stop.wait(HEARTBEAT_INTERVAL_SECONDS):
            try:
                touch_alive(self._run, self._execution_id)
            except Exception:
                _logger.warning(
                    f"heartbeat touch failed for execution {self._execution_id}; "
                    "retrying next interval",
                    exc_info=True,
                )

    def remove(self) -> None:
        """Delete ``alive``, best effort.

        A leftover ``alive`` only ages into staleness, while a raise here
        would skip ``seal`` and mask the body's own exception.
        """
        try:
            unlink_alive(self._run, self._execution_id)
        except Exception:
            _logger.warning(
                f"could not remove heartbeat for execution {self._execution_id}", exc_info=True
            )
