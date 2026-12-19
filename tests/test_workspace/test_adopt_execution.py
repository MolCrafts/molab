"""Adopting an attempt that ran outside molab (``Run.adopt_execution``).

A finished scheduler job is recorded as a sealed attempt with its real
times. Its products, job files and log are moved into the attempt (renamed
on one filesystem); its source files are copied and stay where they are.
"""

from __future__ import annotations

import json
import shutil
import subprocess
from datetime import UTC, datetime
from pathlib import Path

import pytest

from molab.workspace import Workspace
from molab.workspace.domain import ExecutionMode, ExecutionStatus

T0 = datetime(2026, 9, 26, 10, 0, tzinfo=UTC)
T1 = datetime(2026, 9, 28, 22, 30, tzinfo=UTC)


@pytest.fixture
def run(tmp_path):
    ws = Workspace(tmp_path / "lab", name="lab")
    return ws.add_project("p").add_experiment("e").add_run(params={"pot": "fp32", "seed": 0})


@pytest.fixture
def arm(tmp_path):
    root = tmp_path / "old" / "pot=fp32_seed=0"
    (root / "out").mkdir(parents=True)
    (root / "out" / "nve.csv").write_text("t,E\n0,1\n")
    (root / "out" / "nve.xyz").write_text("193\n\n")
    (root / "run.log").write_text("TARGET REACHED\n")
    (root / "slurm-1.out").write_text("chunk 1\n")
    (root / "slurm-2.out").write_text("chunk 2\n")
    return root


def test_a_finished_job_becomes_a_sealed_attempt_with_its_real_times(run, arm):
    inode = (arm / "out" / "nve.csv").stat().st_ino

    record = run.adopt_execution(
        started_at=T0,
        finished_at=T1,
        products={"nve": arm / "out"},
        jobs=[arm / "slurm-1.out", arm / "slurm-2.out"],
        log=arm / "run.log",
        executor={"scheduler": "slurm", "job_ids": ["1", "2"]},
    )

    assert record.id == "e01"
    assert record.status is ExecutionStatus.SUCCEEDED
    assert record.sealed
    assert (record.started_at, record.finished_at) == (T0, T1)
    attempt = run.execution_dir("e01")
    moved = attempt / "out" / "nve" / "nve.csv"
    assert moved.read_text() == "t,E\n0,1\n"
    assert moved.stat().st_ino == inode, "a rename keeps the inode; a copy would not"
    assert (attempt / "jobs" / "slurm-2.out").is_file()
    assert (attempt / "run.log").read_text() == "TARGET REACHED\n"
    assert not (arm / "out").exists()
    kinds = {(ev.kind, ev.rel_path) for ev in record.evidence}
    assert ("adopted", "out/nve") in kinds
    assert ("runtime", "run.log") in kinds
    assert ("adopted", "run.log") not in kinds, "an evidence file is recorded once, by its own kind"
    assert run.status_label == "succeeded"
    on_disk = json.loads((attempt / "execution.json").read_text())
    assert on_disk["executor"]["job_ids"] == ["1", "2"]


def test_a_single_file_product_lands_inside_the_task_directory(run, arm):
    run.adopt_execution(started_at=T0, finished_at=T1, products={"nve": arm / "out" / "nve.csv"})
    assert (run.execution_dir("e01") / "out" / "nve" / "nve.csv").is_file()


def test_a_refused_adoption_moves_everything_back_and_writes_nothing(run, arm):
    with pytest.raises(FileExistsError):
        run.adopt_execution(
            started_at=T0,
            finished_at=T1,
            products={"nve": [arm / "out" / "nve.csv", arm / "out" / "nve.csv"]},
        )
    assert (arm / "out" / "nve.csv").is_file()
    assert run.executions == []
    assert not run.execution_dir("e01").exists()


def test_files_on_another_filesystem_are_moved_in(run, arm, monkeypatch):
    """Regression: adopting from /tmp failed with ``OSError: [Errno 18] Invalid
    cross-device link`` because the move was a bare ``Path.rename``."""
    import errno
    import os

    rename = os.rename

    def cross_device(src, dst) -> None:
        if str(src).startswith(str(arm)) or str(dst).startswith(str(arm)):
            raise OSError(errno.EXDEV, "Invalid cross-device link", str(src))
        rename(src, dst)

    monkeypatch.setattr(os, "rename", cross_device)

    run.adopt_execution(
        started_at=T0, finished_at=T1, products={"nve": arm / "out"}, log=arm / "run.log"
    )

    attempt = run.execution_dir("e01")
    assert (attempt / "out" / "nve" / "nve.csv").read_text() == "t,E\n0,1\n"
    assert (attempt / "run.log").read_text() == "TARGET REACHED\n"
    assert not (arm / "out").exists() and not (arm / "run.log").exists()


def test_a_missing_source_is_refused_before_anything_moves(run, arm):
    with pytest.raises(FileNotFoundError):
        run.adopt_execution(
            started_at=T0, finished_at=T1, products={"nve": [arm / "out", arm / "nope"]}
        )
    assert (arm / "out" / "nve.csv").is_file()


def test_a_non_terminal_status_is_refused(run, arm):
    with pytest.raises(ValueError, match="non-terminal"):
        run.adopt_execution(status="running", started_at=T0, finished_at=T1)


def test_a_second_adoption_follows_the_mode_rules(run, arm, tmp_path):
    run.adopt_execution(status="failed", started_at=T0, finished_at=T1, error={"type": "Timeout"})
    with pytest.raises(ValueError):
        run.adopt_execution(started_at=T0, finished_at=T1)
    record = run.adopt_execution(
        mode=ExecutionMode.RESUME, started_at=T0, finished_at=T1, products={"nve": arm / "out"}
    )
    assert record.id == "e02"
    assert record.based_on_execution_id == "e01"
    assert run.status_label == "succeeded"


def test_a_destination_outside_a_declared_directory_is_refused(run, tmp_path):
    from molab.workspace.execution_fields import _adopted_destination

    assert _adopted_destination("out/nve") == "out/nve"
    assert _adopted_destination("run.log") == "run.log"
    for bad in ("../x", "/abs", "notadir/x", "nve.csv"):
        with pytest.raises(ValueError):
            _adopted_destination(bad)


def test_the_fact_is_history_and_the_bytes_are_not(run, arm, tmp_path):
    import shutil
    import subprocess

    if shutil.which("git") is None:
        pytest.skip("git is not installed")
    from molab.workspace.history import GitHistory

    root = tmp_path / "lab"
    GitHistory(root).init()
    (arm / "out" / "big.traj").write_bytes(b"\0" * (2 << 20))

    run.adopt_execution(
        started_at=T0, finished_at=T1, products={"nve": arm / "out"}, log=arm / "run.log"
    )

    status = subprocess.run(
        ["git", "status", "--porcelain"], cwd=root, capture_output=True, text=True, check=True
    ).stdout
    assert "execution.json" not in status, "a sealed attempt leaves its record committed"
    tracked = subprocess.run(
        ["git", "ls-files"], cwd=root, capture_output=True, text=True, check=True
    ).stdout
    assert "executions/e01/execution.json" in tracked
    assert "executions/e01/run.log" in tracked
    assert "big.traj" not in tracked and "nve.csv" not in tracked
    subject = subprocess.run(
        ["git", "log", "-1", "--format=%s"], cwd=root, capture_output=True, text=True, check=True
    ).stdout
    assert subject.startswith("ExecutionAdopted:")


def test_products_dir_reads_the_newest_succeeded_attempt_that_wrote_them(run, arm):
    with pytest.raises(LookupError):
        run.products_dir("nve")
    run.adopt_execution(started_at=T0, finished_at=T1, products={"nve": arm / "out"})
    run.adopt_execution(mode=ExecutionMode.RERUN, status="failed", started_at=T0, finished_at=T1)
    assert run.products_dir("nve") == run.execution_dir("e01") / "out" / "nve"
    assert (run.products_dir("nve") / "nve.csv").is_file()
    assert run.products_dir("nve", execution_id="e02").parent.parent.name == "e02"
    # e03: a rerun served from the node cache — succeeded, but wrote no out/nve.
    run.adopt_execution(mode=ExecutionMode.RERUN, started_at=T0, finished_at=T1)
    assert run.products_dir("nve") == run.execution_dir("e01") / "out" / "nve"
    # e04: succeeded with an empty task directory — that is not products either.
    run.adopt_execution(mode=ExecutionMode.RERUN, started_at=T0, finished_at=T1)
    (run.execution_dir("e04") / "out" / "nve").mkdir(parents=True)
    assert run.products_dir("nve") == run.execution_dir("e01") / "out" / "nve"


def test_a_sealed_attempt_commits_its_products_and_leaves_a_clean_tree(run) -> None:
    if shutil.which("git") is None:
        pytest.skip("git is not installed")
    from molab.workspace.history import GitHistory

    root = Path(run.experiment.project.workspace.root)
    GitHistory(root).init()
    subprocess.run(["git", "add", "-A"], cwd=root, check=True)
    subprocess.run(
        ["git", "-c", "user.name=t", "-c", "user.email=t@t", "commit", "-qm", "init"],
        cwd=root,
        check=True,
    )
    with run.start() as ctx:
        asset = ctx.register(b"final structure", title="network.pdb")

    status = subprocess.run(
        ["git", "status", "--porcelain"], cwd=root, capture_output=True, text=True, check=True
    ).stdout
    assert status == "", status
    tracked = subprocess.run(
        ["git", "ls-files"], cwd=root, capture_output=True, text=True, check=True
    ).stdout
    slug = f"{run.path.name.replace('=', '-').replace('_', '-')}--network-pdb"
    assert f"assets/{slug}/asset.json" in tracked, tracked
    assert "alive" not in tracked
    assert asset.title == "network.pdb"


class TestObserved:
    """Whether molab ran the attempt itself, as the record says and as an older record reads."""

    @staticmethod
    def _record(run, attempt_id: str) -> dict:
        path = Path(str(run.resolve())) / "executions" / attempt_id / "execution.json"
        return json.loads(path.read_text(encoding="utf-8"))

    def test_an_adopted_attempt_says_it_was_not_observed(self, run, arm) -> None:
        adopted = run.adopt_execution(started_at=T0, finished_at=T1, log=arm / "run.log")
        assert adopted.observed is False
        assert self._record(run, adopted.id)["observed"] is False

    def test_an_attempt_molab_ran_writes_no_key_an_older_reader_would_refuse(self, run) -> None:
        with run.start():
            pass
        (attempt,) = run.executions
        assert attempt.observed is True
        assert "observed" not in self._record(run, attempt.id)


def test_a_source_on_another_filesystem_is_refused_before_anything_moves(run, arm, monkeypatch):
    """A rename cannot cross filesystems; the refusal names the file instead of an OSError mid-way."""
    import molab.workspace.execution_repository as repo

    real = repo._device
    monkeypatch.setattr(repo, "_device", lambda p: -1 if Path(p) == arm / "run.log" else real(p))

    with pytest.raises(ValueError, match="another filesystem"):
        run.adopt_execution(
            started_at=T0, finished_at=T1, products={"nve": arm / "out"}, log=arm / "run.log"
        )

    assert (arm / "out" / "nve.csv").exists() and (arm / "run.log").exists()
    assert run.executions == []


PARAMS = {"pot": "fp32", "seed": 0}


class TestAdoptRun:
    """``Experiment.adopt_run``: the run for a job's parameters, and no leftovers."""

    @pytest.fixture
    def experiment(self, tmp_path):
        if shutil.which("git") is None:
            pytest.skip("git is not installed")
        from molab.workspace.history import GitHistory

        ws = Workspace(tmp_path / "lab", name="lab")
        ws.materialize()
        GitHistory(ws.root).init()
        return ws.add_project("p").add_experiment("e")

    def test_a_failed_adoption_leaves_no_run_and_a_retry_takes_the_name(self, experiment, arm):
        """Regression: a failed ``runs adopt --params`` left its new run behind (a
        committed RunDefined with no attempt), and each retry made ``<name>-2``."""
        twice = {"nve": [arm / "out" / "nve.csv", arm / "out" / "nve.csv"]}

        with pytest.raises(FileExistsError):
            experiment.adopt_run(
                dict(PARAMS),
                lambda run: run.adopt_execution(started_at=T0, finished_at=T1, products=twice),
            )

        assert experiment.list_runs() == []
        root = Path(str(experiment.project.workspace.root))
        last = subprocess.run(
            ["git", "log", "-1", "--format=%s"], cwd=root, capture_output=True, text=True
        ).stdout
        assert last == "RunDeleted: pot=fp32_seed=0 (adopt failed)\n"

        run, record, created = experiment.adopt_run(
            dict(PARAMS),
            lambda run: run.adopt_execution(
                started_at=T0, finished_at=T1, products={"nve": arm / "out"}
            ),
        )

        assert created and record.id == "e01"
        assert Path(str(run.resolve())).name == "pot=fp32_seed=0"

    def test_a_run_with_no_attempt_is_reused(self, experiment, arm):
        made = experiment.add_run(params=dict(PARAMS))

        run, _record, created = experiment.adopt_run(
            dict(PARAMS), lambda run: run.adopt_execution(started_at=T0, finished_at=T1)
        )

        assert run.id == made.id and not created
        assert [r.id for r in experiment.list_runs()] == [made.id]

    def test_a_run_that_got_its_attempt_is_kept_when_a_later_step_fails(self, experiment, arm):
        def adopt_then_fail(run):
            run.adopt_execution(started_at=T0, finished_at=T1, products={"nve": arm / "out"})
            raise RuntimeError("asset registration failed")

        with pytest.raises(RuntimeError):
            experiment.adopt_run(dict(PARAMS), adopt_then_fail)

        [run] = experiment.list_runs()
        assert (run.execution_dir("e01") / "out" / "nve" / "nve.csv").is_file()
