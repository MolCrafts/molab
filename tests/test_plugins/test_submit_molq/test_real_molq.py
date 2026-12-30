"""molab against the real molq client, on molq's local Shell scheduler.

No stand-in for molq: a temporary stdio service with its own registry, one
local Shell destination registered as a compute target, and molab's own
commands driving it (``molab run --compute-target``, reconcile, ``molab runs
cancel``, ``molab target exec``, the dashboard). A change in molq's public contract
breaks these tests, not a live cluster run.
"""

from __future__ import annotations

import json
import time
from collections.abc import Iterator
from dataclasses import dataclass
from pathlib import Path

import pytest
from typer.testing import CliRunner

import molab.cli
from molab.workspace import ComputeTarget, Workspace
from molab.workspace.domain import ExecutionStatus
from molab.workspace.run import Run

pytestmark = pytest.mark.integration

_SCRIPT = """\
import time
from pathlib import Path

import molab as me
from molab.workflow import TaskContext, Workflow

HOLD = Path({hold!r})
wf = Workflow(name="probe")


@wf.task
def write(ctx: TaskContext, seed: int) -> dict:
    ctx.workdir.mkdir(parents=True, exist_ok=True)
    data = ctx.workdir / "data.txt"
    data.write_text(f"seed={{seed}}")
    print("probe stdout", flush=True)
    while HOLD.exists():
        time.sleep(0.05)
    if seed == 2:
        raise RuntimeError("seed 2 fails after writing its output")
    return {{"data": ctx.register(data, title="data")}}


ws = me.Workspace(name="lab")
ws.add_project("p").add_experiment("e").define(wf, params={{"seed": [{seed}]}})
"""


@dataclass
class Lab:
    root: Path
    scratch: Path
    hold: Path
    client: object
    cluster_id: str


@pytest.fixture
def lab(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> Iterator[Lab]:
    from molq import Molq

    monkeypatch.setenv("HOME", str(tmp_path / "home"))
    (tmp_path / "home").mkdir()
    scratch = tmp_path / "scratch"
    scratch.mkdir()
    root = tmp_path / "ws"
    with Molq(registry=tmp_path / "registry.db") as client:
        cluster = client.clusters.register(name="here", scheduler="shell")
        registry_id = client.rpc("molq.hello")["registry_id"]
        cluster_id = cluster.definition()["id"]

        def owned(expected: str | None = None) -> Molq:
            assert expected in (None, registry_id)
            return client

        monkeypatch.setattr("molab.workspace.connection.get_client", owned)
        ws = Workspace(root, name="lab")
        ws.materialize()
        ws.add_target(
            ComputeTarget(
                name="here",
                registry_id=registry_id,
                cluster_id=cluster_id,
                scratch_root=str(scratch),
            )
        )
        monkeypatch.chdir(root)
        yield Lab(root, scratch, tmp_path / "hold", client, cluster_id)


def _molab(*args: str) -> tuple[int, str]:
    result = CliRunner().invoke(molab.cli.app, list(args))
    failure = "" if result.exception is None else f"\n{result.exception!r}"
    return result.exit_code, result.output + failure


def _submit(lab: Lab, seed: int) -> Run:
    script = lab.root / "probe.py"
    script.write_text(_SCRIPT.format(hold=str(lab.hold), seed=seed))
    code, output = _molab("run", str(script), "--compute-target", "here", "-ws", str(lab.root))
    assert code == 0, output
    [project] = Workspace.load(lab.root).list_projects()
    [experiment] = project.list_experiments()
    [run] = experiment.list_runs()
    return run


def _settle(run: Run, timeout: float = 120) -> ExecutionStatus:
    """Reconcile until the attempt is sealed here, as every status reader does."""
    from molab.plugins.submit_molq.submit import reconcile_latest

    deadline = time.monotonic() + timeout
    while time.monotonic() < deadline:
        outcome = reconcile_latest(run)
        assert outcome is None or outcome.error is None, outcome.error
        status = run.executions[-1].status
        if status not in (ExecutionStatus.QUEUED, ExecutionStatus.RUNNING):
            return status
        time.sleep(0.05)
    raise AssertionError(f"attempt still {run.executions[-1].status} after {timeout}s")


def _job_ref(run: Run) -> dict:
    return json.loads(run.executions[-1].executor["job_id"])


def _remote_attempt(lab: Lab, run: Run) -> Path:
    [attempt] = lab.scratch.rglob(f"runs/*/executions/{run.executions[-1].id}")
    return attempt


class TestSubmitStatusLogsStageOut:
    def test_a_succeeded_job_comes_home_with_its_output_and_its_logs(self, lab: Lab) -> None:
        run = _submit(lab, seed=1)

        assert _settle(run) is ExecutionStatus.SUCCEEDED
        attempt = Path(str(run.execution_dir(run.executions[-1].id)))
        native = _job_ref(run)["native_id"]
        assert "probe stdout" in (attempt / "jobs" / f"{native}.out").read_text()
        assert list(attempt.rglob("data.txt")), "the succeeded attempt's output came home"
        # Everything molab keeps is home, so the run's staged namespace on the
        # target goes, and molq's job files in the attempt's jobs/ with it.
        remote = Path(_job_ref(run)["project_root"]).parent
        assert remote.name == run.executions[-1].id
        assert not remote.exists()
        assert not list(lab.scratch.rglob(f"runs/*/executions/{run.executions[-1].id}"))
        assert not (attempt / "jobs" / ".molq").exists()


class TestALostAnswer:
    def test_the_job_is_found_again_and_not_submitted_twice(
        self, lab: Lab, monkeypatch: pytest.MonkeyPatch
    ) -> None:
        """SSH drops after the scheduler took the job and before molab heard of it."""
        from molq import Cluster, MolqError

        works = Cluster.submit

        def loses_the_answer(self: Cluster, *args: object, **kwargs: object) -> None:
            works(self, *args, **kwargs)
            raise MolqError("OUTCOME_UNKNOWN", "RPC connection failed", outcome="unknown")

        script = lab.root / "probe.py"
        script.write_text(_SCRIPT.format(hold=str(lab.hold), seed=1))
        lab.hold.write_text("")
        with monkeypatch.context() as patch:
            patch.setattr(Cluster, "submit", loses_the_answer)
            code, output = _molab(
                "run", str(script), "--compute-target", "here", "-ws", str(lab.root)
            )
        assert code == 1, output
        assert "Not confirmed" in output
        [project] = Workspace.load(lab.root).list_projects()
        [experiment] = project.list_experiments()
        [run] = experiment.list_runs()
        assert run.executions[-1].status is ExecutionStatus.QUEUED

        code, output = _molab("runs", "list", "-ws", str(lab.root))

        assert code == 0, output
        assert "job_id" in run.executions[-1].executor
        assert len(list(lab.scratch.rglob("jobs/.molq/jobs/*"))) == 1
        lab.hold.unlink()
        assert _settle(run) is ExecutionStatus.SUCCEEDED


class TestTheConnection:
    @pytest.fixture
    def connection(self, tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> Iterator[object]:
        from molq import Molq

        from molab.workspace import connection

        connection.close_client()
        monkeypatch.setattr(connection, "_open", lambda: Molq(registry=tmp_path / "registry.db"))
        yield connection
        connection.close_client()

    def test_a_session_whose_process_died_is_opened_again(self, connection: object) -> None:
        client = connection.get_client()
        client._wire.process.kill()
        client._wire.process.wait()

        assert connection.get_client().clusters.list() == []

    def test_a_long_call_on_a_threads_own_session_holds_up_nobody(self, connection: object) -> None:
        shared = connection.get_client()
        with connection.own_client():
            own = connection.get_client()
            assert own is not shared
            assert own._wire.lock is not shared._wire.lock
        assert connection.get_client() is shared


class TestCancel:
    def test_a_cancelled_job_comes_home_like_any_ended_job(self, lab: Lab) -> None:
        lab.hold.write_text("")
        run = _submit(lab, seed=1)
        native = _job_ref(run)["native_id"]
        remote = _remote_attempt(lab, run)
        deadline = time.monotonic() + 60
        while not list(remote.rglob("data.txt")):
            assert time.monotonic() < deadline, "the worker never wrote its output"
            time.sleep(0.05)

        code, output = _molab("runs", "cancel", run.id, "--yes", "-ws", str(lab.root))

        assert code == 0, output
        assert _settle(run) is ExecutionStatus.CANCELLED
        record = run.executions[-1]
        # Sealed from the scheduler's report, not from the cancel request.
        assert record.error is not None
        assert "scheduler reported cancelled" in str(record.error["message"])
        assert "host" in record.executor, "the worker's record came home"
        attempt = Path(str(run.execution_dir(record.id)))
        assert (attempt / "run.log").is_file()
        assert "probe stdout" in (attempt / "jobs" / f"{native}.out").read_text()
        assert not list(attempt.rglob("data.txt")), "a cancelled attempt's output stays remote"
        assert list(remote.rglob("data.txt"))
        assert not (attempt / "jobs" / ".molq").exists()
        assert not (remote / "jobs" / ".molq").exists()


def _running(lab: Lab, run: Run) -> object:
    """The molq job of *run*, once its worker has started the attempt and written."""
    job = lab.client.job(_job_ref(run))
    remote = _remote_attempt(lab, run)
    deadline = time.monotonic() + 60
    while not list(remote.rglob("data.txt")):
        assert time.monotonic() < deadline, job.status()
        time.sleep(0.05)
    return job


def _forget(remote: Path) -> None:
    """Make the scheduler forget the job: no listing, no accounting (molq ``absent``)."""
    import shutil

    shutil.rmtree(remote / "jobs" / ".molq")


class TestCancelTheSchedulerForgot:
    def test_a_cancelled_job_the_scheduler_no_longer_knows_is_sealed_cancelled(
        self, lab: Lab, monkeypatch: pytest.MonkeyPatch
    ) -> None:
        from molab.plugins.submit_molq.cancel import try_cancel
        from molab.workspace.lifecycle_ops import cancel_run

        lab.hold.write_text("")
        run = _submit(lab, seed=1)
        job = _running(lab, run)
        remote = _remote_attempt(lab, run)

        assert cancel_run(run, signal_executor=try_cancel) is None
        deadline = time.monotonic() + 30
        while job.status()["snapshots"][0]["state"] != "cancelled":
            assert time.monotonic() < deadline, job.status()
            time.sleep(0.05)
        _forget(remote)
        assert job.status()["snapshots"][0]["source"] == "absent"
        # The answer from before the scheduler forgot the job is seconds old: do not reuse it.
        monkeypatch.setattr("molab.plugins.submit_molq.submit.SNAPSHOT_MAX_AGE", 0.001)

        assert _settle(run) is ExecutionStatus.CANCELLED
        record = run.executions[-1]
        assert record.error is not None
        assert "no longer knows the job" in str(record.error["message"])
        assert "host" in record.executor, "the worker's record came home"


class TestCancelledBeforeItCameHome:
    """An attempt ``Run.cancel`` sealed CANCELLED while it was still on the target."""

    def _sealed_away(self, lab: Lab, *, signal: bool) -> tuple[Run, Path]:
        from molab.plugins.submit_molq.cancel import try_cancel

        lab.hold.write_text("")
        run = _submit(lab, seed=1)
        job = _running(lab, run)
        if signal:
            assert try_cancel(run) is None
            deadline = time.monotonic() + 30
            while job.status()["snapshots"][0]["state"] != "cancelled":
                assert time.monotonic() < deadline, job.status()
                time.sleep(0.05)
        run.cancel(run.executions[-1].id)  # sealed here at once
        remote = _remote_attempt(lab, run)
        assert (remote / "jobs" / ".molq").is_dir()
        return run, remote

    def test_runs_reconcile_brings_it_home_and_removes_its_job_files(self, lab: Lab) -> None:
        from molab.workspace.domain import ExecutionMode

        run, remote = self._sealed_away(lab, signal=True)
        assert _settle(run) is ExecutionStatus.CANCELLED  # a status read cannot know
        away = run.executions[-1].id
        native = _job_ref(run)["native_id"]
        run._create_execution(mode=ExecutionMode.RERUN)  # a newer attempt: -x names the older one

        code, output = _molab("runs", "reconcile", run.id, "-x", away, "-ws", str(lab.root))

        assert code == 0, output
        attempt = Path(str(run.execution_dir(away)))
        assert (attempt / "run.log").is_file()
        assert "probe stdout" in (attempt / "jobs" / f"{native}.out").read_text()
        assert not list(attempt.rglob("data.txt")), "a cancelled attempt's output stays remote"
        assert not (attempt / "alive").exists(), "the dead worker's heartbeat is not kept"
        assert not (remote / "jobs" / ".molq").exists()
        assert run.execution(away).status is ExecutionStatus.CANCELLED

    def test_a_job_still_running_is_not_touched(self, lab: Lab) -> None:
        run, remote = self._sealed_away(lab, signal=False)

        code, output = _molab("runs", "reconcile", run.id, "-ws", str(lab.root))

        assert code == 1, output
        assert "still running" in output
        assert (remote / "jobs" / ".molq").is_dir()
        assert not (Path(str(run.execution_dir(run.executions[-1].id))) / "run.log").exists()
        lab.hold.unlink()


class TestDeleteBringsTheAttemptHomeFirst:
    def test_a_run_whose_job_ended_is_brought_home_then_deleted(self, lab: Lab) -> None:
        from molab.cli.tui.tree_model import TreeNode
        from molab.cli.tui.tree_monitor import _execute_delete, _prepare_dialog

        run = _submit(lab, seed=1)
        lab.client.job(_job_ref(run)).wait(timeout=60, interval=0.05)
        remote = _remote_attempt(lab, run)
        assert run.executions[-1].status is ExecutionStatus.QUEUED
        node = TreeNode(
            kind="run", node_id=("run", run.id), display_label=run.id[:6], status="queued", ref=run
        )

        warnings = _execute_delete(_prepare_dialog([node]))

        assert not Path(str(run.resolve())).exists(), warnings
        assert not (remote / "jobs" / ".molq").exists(), "it came home before the delete"


class TestFollowingARunningJob:
    def test_its_output_and_journal_are_here_while_it_runs(self, lab: Lab) -> None:
        from molab.plugins.submit_molq.submit import reconcile_latest
        from molab.workspace.run_attention import execution_display_status

        lab.hold.write_text("")
        run = _submit(lab, seed=1)
        _running(lab, run)
        attempt = Path(run.execution_dir(run.executions[-1].id))

        def printed() -> str:
            return "".join(p.read_text() for p in attempt.glob("jobs/.molq/jobs/*/stdout"))

        deadline = time.monotonic() + 15
        while "probe stdout" not in printed():
            assert time.monotonic() < deadline, sorted(map(str, attempt.rglob("*")))
            outcome = reconcile_latest(run, follow=True)
            assert outcome is not None
            assert outcome.error is None, outcome.error
            time.sleep(0.05)

        assert run.executions[-1].status is ExecutionStatus.QUEUED
        assert execution_display_status(run.executions[-1]) == "running"
        assert (attempt / "workflow.json").is_file()
        lab.hold.unlink()
        assert _settle(run) is ExecutionStatus.SUCCEEDED
        [kept] = attempt.glob("jobs/*.out")
        assert "probe stdout" in kept.read_text()
        assert not (attempt / "jobs" / ".molq").exists(), "the mirrored copy goes at the end"


class TestExec:
    def test_exec_prints_the_command_output_and_leaves_no_job_files(self, lab: Lab) -> None:
        code, output = _molab("target", "exec", "-ws", "@here", "--", "echo", "molq-exec-ok")

        assert code == 0, output
        assert "molq-exec-ok" in output
        assert not list(lab.scratch.rglob(".molq")), "exec cleans up the job it owned"
        assert not list(lab.scratch.rglob("*")), "nothing of the exec is left in the scratch"
