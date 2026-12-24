"""Zombie-Execution reaping (``molab.workspace.run_reaper.reap_zombie_run``).

The heartbeat is the attempt directory's mtime. A claimed attempt whose
directory has not changed for the threshold is reaped on every host. A queued
attempt on another host has not claimed, so it is left alone however old.
A same-host pid that is already dead is reaped. Reaping seals the attempt as
``failed``.
"""

from __future__ import annotations

import os
import platform
import time
from datetime import datetime
from pathlib import Path

import pytest

from molab.workspace.domain import ExecutionMode, ExecutionStatus
from molab.workspace.execution_repository import ExecutionRepository
from molab.workspace.history import AgentRef
from molab.workspace.run_heartbeat import HEARTBEAT_STALE_SECONDS
from molab.workspace.run_reaper import reap_zombie_run

_TEST_AGENT = AgentRef(id="test", type="person", name="test")


def _repo(run) -> ExecutionRepository:
    ws = run.experiment.project.workspace
    return ExecutionRepository(
        ws.root,
        run.run_dir,
        run_id=run.id,
        project_id=run.experiment.project.id,
        fs=ws.fs,
    )


def _seed_running(run, *, pid: int, host: str) -> str:
    state = _repo(run).create(
        mode=ExecutionMode.INITIAL,
        created_by=_TEST_AGENT,
        executor={"kind": "local", "host": host, "pid": pid},
    )
    _repo(run).start(state.id)
    return state.id


def _age(run, execution_id: str, seconds: float) -> None:
    attempt = Path(str(run.run_dir)) / "executions" / execution_id
    old = time.time() - seconds
    os.utime(attempt, (old, old))


def _dead_pid() -> int:
    pid = 2**22 - 7
    with pytest.raises(ProcessLookupError):
        os.kill(pid, 0)
    return pid


def _assert_reaped(run, execution_id: str) -> str:
    state = _repo(run).get(execution_id)
    assert state.status is ExecutionStatus.FAILED
    assert state.error is not None
    assert state.error["type"] == "ZombieRun"
    return str(state.error["message"])


class TestSameHost:
    def test_a_live_pid_is_not_reaped(self, run) -> None:
        run.materialize()
        execution_id = _seed_running(run, pid=os.getpid(), host=platform.node())
        assert reap_zombie_run(run) is False
        assert _repo(run).get(execution_id).status is ExecutionStatus.RUNNING

    def test_a_dead_pid_is_reaped_at_once(self, run) -> None:
        run.materialize()
        execution_id = _seed_running(run, pid=_dead_pid(), host=platform.node())
        assert reap_zombie_run(run) is True
        assert "no longer alive" in _assert_reaped(run, execution_id)

    def test_a_live_pid_with_a_stale_directory_is_reaped(self, run) -> None:
        """A reused pid: the directory has not changed for the threshold."""
        run.materialize()
        execution_id = _seed_running(run, pid=os.getpid(), host=platform.node())
        _age(run, execution_id, HEARTBEAT_STALE_SECONDS + 1)
        assert reap_zombie_run(run) is True
        assert "heartbeat is" in _assert_reaped(run, execution_id)


class TestAnotherHost:
    def test_a_stale_claimed_directory_is_reaped(self, run) -> None:
        run.materialize()
        execution_id = _seed_running(run, pid=12345, host="hpc-login-01")
        _age(run, execution_id, HEARTBEAT_STALE_SECONDS + 1)
        assert reap_zombie_run(run) is True
        message = _assert_reaped(run, execution_id)
        assert "hpc-login-01" in message
        assert f"threshold {int(HEARTBEAT_STALE_SECONDS)}s" in message

    def test_the_error_records_when_the_heartbeat_was_last_heard(self, run) -> None:
        run.materialize()
        execution_id = _seed_running(run, pid=12345, host="hpc-login-01")
        _age(run, execution_id, HEARTBEAT_STALE_SECONDS + 120)
        assert reap_zombie_run(run) is True
        error = _repo(run).get(execution_id).error or {}
        heard = datetime.fromisoformat(str(error["heartbeat_at"]))
        sealed = datetime.fromisoformat(str(error["timestamp"]))
        assert abs((sealed - heard).total_seconds() - (HEARTBEAT_STALE_SECONDS + 120)) < 5

    def test_a_queued_attempt_is_never_reaped(self, run) -> None:
        """Another host and not stale (a queued attempt never is): left alone."""
        run.materialize()
        state = _repo(run).create(
            mode=ExecutionMode.INITIAL,
            created_by=_TEST_AGENT,
            executor={"kind": "local", "host": "hpc-login-01"},
        )
        _age(run, state.id, 86_400.0)
        assert reap_zombie_run(run) is False
        assert _repo(run).get(state.id).status is ExecutionStatus.QUEUED
