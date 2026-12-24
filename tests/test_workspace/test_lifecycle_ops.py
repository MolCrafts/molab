"""``molab.workspace.lifecycle_ops.cancel_run`` — the canonical intervene verb.

vision-loop-07 §2: the workspace-layer core the ``molab.lifecycle.run_cancel``
capability (and any future CLI/server rewiring) shares. Its own contract, tested
once here:

* **reap first** — every verb entry reaps (`workspace.run_reaper`): a stale
  active Execution with a dead same-host owner flips to ``failed`` *before* the
  verb decides, so a zombie is never "cancelled";
* **running only** — any non-running status after reaping refuses loudly
  (``ValueError``);
* a genuine cancel seals every active Execution ``cancelled``.

Schema v2: a Run is immutable intent, so "cancel" acts on the physical
:class:`~molab.workspace.domain.ExecutionState` objects.
"""

from __future__ import annotations

import os
import platform
from pathlib import Path

import pytest

from molab.workspace import Workspace
from molab.workspace.domain import ExecutionMode, ExecutionStatus
from molab.workspace.execution_repository import ExecutionRepository
from molab.workspace.history import AgentRef
from molab.workspace.lifecycle_ops import cancel_run
from molab.workspace.run import Run

_TEST_AGENT = AgentRef(id="test", type="person", name="test")


@pytest.fixture
def run(tmp_path: Path) -> Run:
    ws = Workspace(root=tmp_path, name="cancel-lab")
    exp = ws.add_project("p").add_experiment("e", params={})
    new_run = exp.add_run(params={"seed": 1})
    new_run.materialize()
    return new_run


def _repo(run: Run) -> ExecutionRepository:
    ws = run.experiment.project.workspace
    return ExecutionRepository(
        ws.root,
        run.run_dir,
        run_id=run.id,
        project_id=run.experiment.project.id,
        fs=ws.fs,
    )


def _seed_running(run: Run, *, pid: int, host: str) -> str:
    state = _repo(run).create(
        mode=ExecutionMode.INITIAL,
        created_by=_TEST_AGENT,
        executor={"kind": "local", "host": host, "pid": pid},
    )
    _repo(run).start(state.id)
    return state.id


def _seed_terminal(run: Run, status: ExecutionStatus) -> str:
    state = _repo(run).create(mode=ExecutionMode.INITIAL, created_by=_TEST_AGENT)
    _repo(run).start(state.id)
    _repo(run).seal(state.id, status)
    return state.id


def _dead_pid() -> int:
    """A pid that is exceedingly unlikely to exist on this host."""
    pid = 2**22 - 7
    with pytest.raises(ProcessLookupError):
        os.kill(pid, 0)
    return pid


class TestCancelRunning:
    def test_live_running_run_is_cancelled(self, run: Run) -> None:
        execution_id = _seed_running(run, pid=os.getpid(), host=platform.node())
        assert cancel_run(run) is None
        state = _repo(run).get(execution_id)
        assert state.status is ExecutionStatus.CANCELLED
        assert state.finished_at is not None
        assert run.status_summary.active == 0


class TestRefusesNonRunning:
    def test_pending_run_refuses_and_stays_unstarted(self, run: Run) -> None:
        with pytest.raises(ValueError, match="pending"):
            cancel_run(run)
        assert run.status_summary.not_started is True

    def test_terminal_run_refuses_and_preserves_status(self, run: Run) -> None:
        execution_id = _seed_terminal(run, ExecutionStatus.CANCELLED)
        with pytest.raises(ValueError, match="cancelled"):
            cancel_run(run)
        assert _repo(run).get(execution_id).status is ExecutionStatus.CANCELLED


class TestZombieReapedFirst:
    def test_dead_owner_is_reaped_then_refused(self, run: Run) -> None:
        """Same-host dead pid → reap flips to failed → cancel refuses (not running)."""
        execution_id = _seed_running(run, pid=_dead_pid(), host=platform.node())
        with pytest.raises(ValueError, match="failed"):
            cancel_run(run)
        assert _repo(run).get(execution_id).status is ExecutionStatus.FAILED


class TestCancelOneExecution:
    def test_named_attempt_is_the_only_one_cancelled(self, run: Run) -> None:
        execution_id = _seed_running(run, pid=os.getpid(), host=platform.node())
        assert cancel_run(run, execution_id=execution_id) is None
        assert _repo(run).get(execution_id).status is ExecutionStatus.CANCELLED

    def test_terminal_attempt_refuses(self, run: Run) -> None:
        execution_id = _seed_terminal(run, ExecutionStatus.SUCCEEDED)
        with pytest.raises(ValueError, match="succeeded"):
            cancel_run(run, execution_id=execution_id)
        assert _repo(run).get(execution_id).status is ExecutionStatus.SUCCEEDED

    def test_unknown_attempt_raises_key_error(self, run: Run) -> None:
        with pytest.raises(KeyError):
            cancel_run(run, execution_id="e99")


class TestCancelPending:
    def test_pending_cancel_creates_through_run(self, run: Run) -> None:
        """arch-own-02a §6: pending-cancel allocates the attempt on the run."""
        assert cancel_run(run, allow_pending=True) is None

        [execution] = run.executions
        assert execution.mode is ExecutionMode.INITIAL
        assert execution.status is ExecutionStatus.CANCELLED
        assert "config_hash" in execution.environment
        assert execution.created_by.id == "operator"


class TestCancelDispatchedAttempt:
    """An attempt on a compute target is sealed where it comes home."""

    def _seed_dispatched(self, run: Run) -> str:
        state = _repo(run).create(
            mode=ExecutionMode.INITIAL,
            created_by=_TEST_AGENT,
            executor={"backend": "molq", "target": "cluster"},
        )
        return state.id

    def test_a_signalled_attempt_is_left_to_its_stage_out(self, run: Run) -> None:
        execution_id = self._seed_dispatched(run)
        assert cancel_run(run, signal_executor=lambda _: None) is None
        assert _repo(run).get(execution_id).status is ExecutionStatus.QUEUED

    def test_an_attempt_whose_signal_failed_is_sealed_here(self, run: Run) -> None:
        execution_id = self._seed_dispatched(run)
        warning = cancel_run(run, signal_executor=lambda _: "molq cancel failed")
        assert warning == "molq cancel failed"
        assert _repo(run).get(execution_id).status is ExecutionStatus.CANCELLED


# ── delete_run ─────────────────────────────────────────────────────────────


def _git(root: Path, *args: str) -> str:
    import subprocess

    return subprocess.run(
        ["git", *args], cwd=root, capture_output=True, text=True, check=True
    ).stdout


@pytest.fixture
def lab(tmp_path: Path) -> Run:
    """A run with one succeeded attempt in a workspace whose history is git."""
    import shutil

    if shutil.which("git") is None:
        pytest.skip("git is not installed")
    from molab.workspace.history import GitHistory

    root = tmp_path / "lab"
    ws = Workspace(root=root, name="delete-lab")
    ws.materialize()
    GitHistory(root).init()
    _git(root, "add", "-A")
    _git(root, "-c", "user.name=t", "-c", "user.email=t@t", "commit", "-qm", "init")
    new_run = ws.add_project("p").add_experiment("e").add_run(params={"seed": 1})
    with new_run.start():
        pass
    return new_run


class TestDeleteRun:
    def test_the_run_its_catalog_row_and_its_files_go_in_one_commit(self, lab: Run) -> None:
        from molab.workspace.catalog import catalog_path, refresh_catalog
        from molab.workspace.lifecycle_ops import delete_run

        experiment = lab.experiment
        root = Path(str(experiment.project.workspace.root))
        project_dir = str(experiment.project.resolve())
        sibling = experiment.add_run(params={"seed": 2})
        refresh_catalog(experiment._disk(), project_dir)  # the caches a `ls` leaves

        deleted = delete_run(lab)

        assert not Path(deleted.path).exists()
        assert [run.id for run in experiment.list_runs()] == [sibling.id]
        experiment_rows = Path(
            catalog_path(experiment.resolve(), "workspace.experiment")
        ).read_text(encoding="utf-8")
        assert lab.id not in experiment_rows and sibling.id in experiment_rows
        project_rows = Path(catalog_path(project_dir, "workspace.project")).read_text(
            encoding="utf-8"
        )
        assert '"runs":1' in project_rows
        assert _git(root, "log", "-1", "--format=%s") == "RunDeleted: seed=1\n"
        assert "runs/seed=1/" not in _git(root, "ls-files")
        assert _git(root, "status", "--porcelain", "--", deleted.path) == ""

    def test_an_active_attempt_is_refused_and_nothing_is_removed(self, run: Run) -> None:
        from molab.workspace.errors import RunDeleteRefusedError
        from molab.workspace.lifecycle_ops import delete_run

        _seed_running(run, pid=os.getpid(), host=platform.node())

        with pytest.raises(RunDeleteRefusedError, match="cancel it first") as refused:
            delete_run(run)

        assert refused.value.active == ("e01",)
        assert Path(str(run.resolve())).is_dir()

    def test_products_go_only_with_with_assets(self, lab: Run) -> None:
        from molab.workspace.errors import RunDeleteRefusedError
        from molab.workspace.lifecycle_ops import delete_run

        with lab.start(mode=ExecutionMode.RERUN) as ctx:
            ctx.register(b"structure", title="final.pdb")
        experiment = lab.experiment
        [(slot, _asset)] = experiment.assets.run_products(lab.id)

        with pytest.raises(RunDeleteRefusedError, match="--with-assets") as refused:
            delete_run(lab)
        assert refused.value.assets == (slot,)
        assert Path(str(lab.resolve())).is_dir() and Path(slot).is_dir()

        deleted = delete_run(lab, with_assets=True)

        assert deleted.assets == (slot,)
        assert not Path(slot).exists() and not Path(deleted.path).exists()
        assert experiment.assets.list() == []
