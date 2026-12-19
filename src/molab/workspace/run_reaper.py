"""Zombie-Execution reaping — flip a dead-owner active Execution to ``failed``.

Lives in the workspace layer (next to the run-lifecycle modules) so every
verb entry point — CLI *and* server (run-recovery bug 5) — consults the same
policy before deciding what to do with a ``running`` Execution; it used to
live in ``molab.cli._common``, which left UI users facing a permanent 409 on
runs whose host process had died.

Schema v2: a :class:`Run` is immutable intent; the "live" unit is a physical
:class:`~molab.workspace.domain.Execution` whose status is in
:data:`~molab.workspace.domain.ACTIVE_EXECUTION_STATUSES`. Reaping seals each
stale active Execution as ``FAILED`` — it never mutates the Run definition.

Policy (format spec §7): only a claimed attempt (``running`` / ``finalizing``)
can be a zombie, and its heartbeat is the mtime of its own directory
(:mod:`.run_heartbeat`).

* **Queued** — left alone on another host: an HPC job may wait in its queue
  for hours before a worker claims it.
* **Same host** — the recorded ``executor.pid`` decides first: a pid that is
  not alive is reaped (a queued attempt with no pid was never claimed by a
  live process here, and is reaped too). A live pid is still reaped when the
  directory is stale, which catches a reused pid.
* **Another host** — a claimed attempt whose directory has not changed for
  :data:`~molab.workspace.run_heartbeat.HEARTBEAT_STALE_SECONDS` is reaped.
"""

from __future__ import annotations

import os
import platform
from datetime import UTC, datetime, timedelta
from typing import TYPE_CHECKING

from .domain import ACTIVE_EXECUTION_STATUSES, ExecutionStatus
from .run_heartbeat import HEARTBEAT_STALE_SECONDS, heartbeat_age, is_stale

if TYPE_CHECKING:
    from molab._typing import JSONValue

    from .domain import Execution
    from .run import Run

__all__ = ["pid_alive", "reap_zombie_run"]


def pid_alive(pid: int) -> bool:
    """Return ``True`` if a process with *pid* exists on this host."""
    if pid <= 0:
        return False
    try:
        os.kill(pid, 0)
    except ProcessLookupError:
        return False
    except PermissionError:
        return True
    return True


def _executor_field(state: Execution, key: str) -> object | None:
    for container in (state.executor, state.environment):
        if isinstance(container, dict):
            value = container.get(key)
            if value is not None:
                return value
    return None


def _owner_is_live(state: Execution, run: Run) -> bool:
    if is_stale(run, state):
        return False
    host = _executor_field(state, "host")
    if host == platform.node():
        # Same host: a recorded pid is probed directly; a missing pid means
        # the owner never claimed the attempt and it is treated as dead.
        pid = _executor_field(state, "pid")
        return isinstance(pid, int) and pid > 0 and pid_alive(pid)
    # Another host and not stale: a queued attempt, or a fresh directory.
    return True


def _build_reason(state: Execution, run: Run) -> str:
    host = _executor_field(state, "host")
    pid = _executor_field(state, "pid")
    if host == platform.node() and not is_stale(run, state):
        return (
            f"Execution {state.id} was left in '{state.status.value}' state by a prior "
            f"invocation (pid={pid or '?'} host={host or '?'}) whose process is "
            "no longer alive.  Automatically marked FAILED."
        )
    age = heartbeat_age(run, state.id)
    heartbeat = (
        "gone" if age is None else f"{int(age)}s old (threshold {int(HEARTBEAT_STALE_SECONDS)}s)"
    )
    return (
        f"Execution {state.id} was left in '{state.status.value}' state on host "
        f"{host or '?'} (pid={pid or '?'}) and its directory's heartbeat is {heartbeat}.  "
        "Automatically marked FAILED."
    )


def reap_zombie_run(run: Run) -> bool:
    """Seal every stale active Execution of *run* as ``FAILED``.

    Same-host Executions are pid-probed directly: a recorded ``executor.pid``
    that no longer exists on this host means the owner died and the Execution
    is reaped.

    Cross-host Executions are reaped **only** when they are claimed
    (``running`` / ``finalizing``) and their directory's mtime is older than
    :data:`~molab.workspace.run_heartbeat.HEARTBEAT_STALE_SECONDS`. A fresh
    directory, or a queued attempt, leaves the Execution alone.

    Returns ``True`` when at least one Execution was reaped, ``False`` when
    every active owner is (or may still be) alive.
    """
    reaped = False
    repo = run._execution_repository()
    for state in run.executions:
        if state.status not in ACTIVE_EXECUTION_STATUSES:
            continue
        if _owner_is_live(state, run):
            continue
        now = datetime.now(UTC)
        error: dict[str, JSONValue] = {
            "type": "ZombieRun",
            "message": _build_reason(state, run),
            "timestamp": now.isoformat(),
        }
        # When molab last heard the owner: the run page says it ("Last
        # heartbeat 17 Dec 09:41") without parsing the message.
        age = heartbeat_age(run, state.id)
        if age is not None:
            error["heartbeat_at"] = (now - timedelta(seconds=age)).isoformat()
        repo.seal(state.id, ExecutionStatus.FAILED, error=error)
        reaped = True
    return reaped
