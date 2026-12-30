"""Display status, attention and supersession (``molab.workspace.run_attention``),
and the verb that resolves a run (``lifecycle_ops.resolve_run``).

A run whose latest attempt is failed or interrupted is open until a person
resolves that exact attempt; the resolution lives in the experiment's record.
A finished rerun with the same science parameters supersedes it, derived on
read and never stored.
"""

from __future__ import annotations

import shutil
import subprocess
from pathlib import Path

import pytest

from molab.workspace import Workspace
from molab.workspace.domain import ExecutionMode, ExecutionStatus
from molab.workspace.experiment import Experiment
from molab.workspace.history import AgentRef
from molab.workspace.lifecycle_ops import resolve_run
from molab.workspace.run import Run
from molab.workspace.run_attention import run_state, run_states

_ME = AgentRef(id="ada", type="person", name="ada")


@pytest.fixture
def experiment(tmp_path: Path) -> Experiment:
    return Workspace(tmp_path / "lab", name="lab").add_project("p").add_experiment("e")


def _attempt(run: Run, status: ExecutionStatus, *, error_type: str | None = None) -> str:
    repo = run._execution_repository()
    mode = ExecutionMode.RESUME if run.executions else ExecutionMode.INITIAL
    state = repo.create(mode=mode, created_by=_ME)
    repo.start(state.id)
    error = {"type": error_type, "message": "x"} if error_type else None
    repo.seal(state.id, status, error=error)
    return state.id


class TestDisplayStatus:
    def test_a_reaped_owner_reads_interrupted(self, experiment: Experiment) -> None:
        run = experiment.add_run(params={"job": 1})
        _attempt(run, ExecutionStatus.FAILED, error_type="ZombieRun")

        state = run_state(run)

        assert state.display_status == "interrupted"
        assert state.attention == "open"

    def test_a_run_with_no_attempt_is_pending(self, experiment: Experiment) -> None:
        assert run_state(experiment.add_run(params={})).display_status == "pending"

    @pytest.mark.parametrize(
        "status", [ExecutionStatus.SUCCEEDED, ExecutionStatus.STOPPED, ExecutionStatus.CANCELLED]
    )
    def test_only_failed_and_interrupted_need_attention(
        self, experiment: Experiment, status: ExecutionStatus
    ) -> None:
        run = experiment.add_run(params={})
        _attempt(run, status)

        state = run_state(run)

        assert state.display_status == status.value
        assert state.attention is None
        assert state.superseded_by is None


class TestResolve:
    def test_resolving_closes_that_attempt_and_keeps_the_status(
        self, experiment: Experiment
    ) -> None:
        run = experiment.add_run(params={"T": 300})
        eid = _attempt(run, ExecutionStatus.FAILED)

        resolution = resolve_run(run, agent=_ME)

        assert resolution is not None and resolution.execution_id == eid
        assert resolution.resolved_by == "ada"
        reread = Workspace(experiment.project.workspace.root).get_project("p").get_experiment("e")
        assert reread.metadata.resolved_runs[run.id].execution_id == eid
        state = run_states(reread)[run.id]
        assert (state.display_status, state.attention) == ("failed", "resolved")
        assert state.resolution == resolution

    def test_a_newer_failed_attempt_is_open_again(self, experiment: Experiment) -> None:
        run = experiment.add_run(params={"T": 300})
        _attempt(run, ExecutionStatus.FAILED)
        resolve_run(run, agent=_ME)

        _attempt(run, ExecutionStatus.FAILED, error_type="ZombieRun")

        assert run_state(run).attention == "open"

    def test_undo_reopens_and_undoing_nothing_is_refused(self, experiment: Experiment) -> None:
        run = experiment.add_run(params={"T": 300})
        _attempt(run, ExecutionStatus.FAILED)
        resolve_run(run, agent=_ME)

        assert resolve_run(run, agent=_ME, undo=True) is None
        assert run_state(run).attention == "open"
        with pytest.raises(ValueError, match="not resolved"):
            resolve_run(run, agent=_ME, undo=True)

    def test_a_run_that_needs_no_attention_is_refused(self, experiment: Experiment) -> None:
        run = experiment.add_run(params={})
        _attempt(run, ExecutionStatus.STOPPED)

        with pytest.raises(ValueError, match="stopped"):
            resolve_run(run, agent=_ME)

    def test_the_definition_is_untouched(self, experiment: Experiment) -> None:
        run = experiment.add_run(params={})
        _attempt(run, ExecutionStatus.FAILED)
        before = (experiment.metadata.definition_hash, experiment.metadata.revision)

        resolve_run(run, agent=_ME)

        assert (experiment.metadata.definition_hash, experiment.metadata.revision) == before

    def test_one_history_commit(self, tmp_path: Path) -> None:
        if shutil.which("git") is None:
            pytest.skip("git is not installed")
        from molab.workspace.history import GitHistory

        root = tmp_path / "lab"
        ws = Workspace(root=root, name="lab")
        ws.materialize()
        GitHistory(root).init()
        run = ws.add_project("p").add_experiment("e").add_run(params={"seed": 1})
        _attempt(run, ExecutionStatus.FAILED)

        resolve_run(run, agent=_ME)

        log = subprocess.run(
            ["git", "log", "-1", "--format=%s"], cwd=root, capture_output=True, text=True
        ).stdout
        assert log == "RunResolved: seed=1 e01\n"
        status = subprocess.run(
            ["git", "status", "--porcelain"], cwd=root, capture_output=True, text=True
        ).stdout
        assert "experiments/e/index.md" not in status


class TestSupersededBy:
    def test_a_finished_rerun_with_the_same_science_supersedes(
        self, experiment: Experiment
    ) -> None:
        lost = experiment.add_run(params={"job": 6843335, "kind": "train", "window": 50})
        _attempt(lost, ExecutionStatus.FAILED, error_type="ZombieRun")
        older = experiment.add_run(params={"job": 6850000, "kind": "train", "window": 50})
        _attempt(older, ExecutionStatus.SUCCEEDED)
        rerun = experiment.add_run(params={"job": 6853500, "kind": "train", "window": 50})
        _attempt(rerun, ExecutionStatus.STOPPED)
        other = experiment.add_run(params={"job": 6860000, "kind": "train", "window": 99})
        _attempt(other, ExecutionStatus.SUCCEEDED)

        state = run_states(experiment)[lost.id]

        assert state.superseded_by is not None
        assert state.superseded_by.run_id == rerun.id
        assert state.superseded_by.job_label == "6853500"
        assert state.superseded_by.status == "stopped"
        assert state.attention == "open"  # superseded is not resolved
        assert run_state(lost) == state

    def test_a_run_recorded_earlier_but_retried_after_the_failure_supersedes(
        self, experiment: Experiment
    ) -> None:
        pair = experiment.add_run(params={"jobs": [1, 2], "system": "a"})
        _attempt(pair, ExecutionStatus.FAILED, error_type="ZombieRun")
        arm = experiment.add_run(params={"jobs": "1", "system": "a"})
        _attempt(arm, ExecutionStatus.FAILED, error_type="ZombieRun")
        _attempt(pair, ExecutionStatus.SUCCEEDED)  # the retry, after the arm failed

        superseded = run_states(experiment)[arm.id].superseded_by

        assert superseded is not None
        assert (superseded.run_id, superseded.job_label) == (pair.id, "1,2")

    def test_a_run_finished_before_or_not_finished_does_not_supersede(
        self, experiment: Experiment
    ) -> None:
        earlier = experiment.add_run(params={"jobs": "1-2", "system": "a"})
        _attempt(earlier, ExecutionStatus.SUCCEEDED)
        failed = experiment.add_run(params={"jobs": "3-4", "system": "a"})
        _attempt(failed, ExecutionStatus.FAILED)
        later = experiment.add_run(params={"jobs": "5-6", "system": "a"})
        _attempt(later, ExecutionStatus.CANCELLED)

        assert run_states(experiment)[failed.id].superseded_by is None
