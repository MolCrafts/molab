"""The owner heartbeat is the attempt directory's mtime (``molab.workspace.run_heartbeat``).

There is no heartbeat file. The owner touches ``executions/eNN/`` itself; only a
claimed attempt (running / finalizing) is judged, and refreshing the
heartbeat never rewrites the run's ``index.md``.
"""

from __future__ import annotations

import os
import time
from pathlib import Path

from molab.workspace.domain import ExecutionMode
from molab.workspace.execution_repository import ExecutionRepository
from molab.workspace.history import AgentRef
from molab.workspace.run_heartbeat import (
    HEARTBEAT_INTERVAL_SECONDS,
    HEARTBEAT_STALE_SECONDS,
    heartbeat_age,
    is_stale,
    touch_attempt,
)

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


def _queued(run) -> str:
    return _repo(run).create(mode=ExecutionMode.INITIAL, created_by=_TEST_AGENT).id


def _claimed(run) -> str:
    execution_id = _queued(run)
    _repo(run).start(execution_id)
    return execution_id


def _attempt(run, execution_id: str) -> Path:
    return Path(str(run.run_dir)) / "executions" / execution_id


def _age(path: Path, seconds: float) -> None:
    old = time.time() - seconds
    os.utime(path, (old, old))


class TestTouch:
    def test_touch_refreshes_the_directory_and_writes_no_file(self, run) -> None:
        run.materialize()
        execution_id = _queued(run)
        attempt = _attempt(run, execution_id)
        before = sorted(p.name for p in attempt.iterdir())
        _age(attempt, 10.0)

        touch_attempt(run, execution_id)

        assert heartbeat_age(run, execution_id) < 5.0
        assert sorted(p.name for p in attempt.iterdir()) == before
        assert not (attempt / "alive").exists()

    def test_a_gone_directory_has_no_age(self, run) -> None:
        run.materialize()
        assert heartbeat_age(run, "e99") is None


class TestIsStale:
    def test_a_fresh_claimed_attempt_is_not_stale(self, run) -> None:
        run.materialize()
        execution_id = _claimed(run)
        assert is_stale(run, run.execution(execution_id)) is False

    def test_an_old_claimed_attempt_is_stale(self, run) -> None:
        assert HEARTBEAT_STALE_SECONDS == 600.0
        run.materialize()
        execution_id = _claimed(run)
        _age(_attempt(run, execution_id), 601.0)
        assert is_stale(run, run.execution(execution_id)) is True

    def test_a_queued_attempt_is_never_stale(self, run) -> None:
        """An HPC job may wait in its queue for hours before it claims."""
        run.materialize()
        execution_id = _queued(run)
        _age(_attempt(run, execution_id), 86_400.0)
        assert is_stale(run, run.execution(execution_id)) is False

    def test_a_sealed_attempt_is_never_stale(self, run) -> None:
        with run.start() as ctx:
            execution_id = ctx.id
        _age(_attempt(run, execution_id), 86_400.0)
        assert is_stale(run, run.execution(execution_id)) is False


class TestOwnerHeartbeat:
    def test_the_owner_touches_its_directory_without_rewriting_the_run_record(self, run) -> None:
        assert HEARTBEAT_INTERVAL_SECONDS == 30.0
        with run.start() as ctx:
            attempt = _attempt(run, ctx.id)
            record = Path(str(run.run_dir)) / "index.md"
            assert not (attempt / "alive").exists()
            _age(attempt, 10.0)
            before = record.read_bytes()

            touch_attempt(run, ctx.id)  # one beat of the owner's thread

            assert heartbeat_age(run, ctx.id) < 5.0
            assert record.read_bytes() == before

    def test_a_sealed_attempt_leaves_no_heartbeat_file(self, run) -> None:
        with run.start() as ctx:
            pass
        assert not (_attempt(run, ctx.id) / "alive").exists()

    def test_nothing_is_written_before_the_context_is_entered(self, experiment) -> None:
        fresh = experiment.add_run(params={"lr": 9e-9})
        fresh.start()  # constructed but not entered: no attempt
        assert not (Path(str(fresh.run_dir)) / "executions").exists()
