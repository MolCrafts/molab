"""``SubmitHandler.__call__`` — the molq submitter's attempt contract.

The handler asks the workspace for a QUEUED ``eNN`` record before any
transport or scheduler call, refuses an explicit id that is unknown or not
QUEUED, seals the attempt FAILED when something breaks before ``submit_job``
returns, and records the job ids on ``execution.json`` only (no ``job.json``).
``reconcile_submission`` is the level-triggered terminal check: it asks molq
for the job's current snapshot (``Job.status``) and seals a record the worker
never started once the job has ended. the application client is replaced by fakes
that record what they saw; no scheduler, SSH endpoint or worker process is
involved.
"""

from __future__ import annotations

import json
import re
from collections.abc import Callable
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any

import pytest
from molq import MolqError

from molab.plugins.submit_molq.metadata import encode_job_ref
from molab.plugins.submit_molq.submit import (
    SubmitHandler,
)
from molab.workspace import ComputeTarget, Workspace
from molab.workspace.domain import Execution, ExecutionStatus
from molab.workspace.execution_repository import ExecutionRepository
from molab.workspace.experiment import Experiment
from molab.workspace.job_request import JobRequest
from molab.workspace.project import Project
from molab.workspace.run import Run

type SubmitHook = Callable[[], None]


# ----------------------------------------------------------------------
# Fakes


@dataclass
class SubmitSpy:
    """What the fake molq session saw.

    ``record_at_submit`` is the Execution named by ``MOLAB_EXECUTION_ID``
    read inside ``submit``; ``record_error`` holds the lookup failure
    instead, so a missing record surfaces as an assertion, not a crash.
    """

    submits: int = 0
    argv: list[str] | None = None
    metadata: dict[str, str] | None = None
    record_at_submit: Execution | None = None
    record_error: str | None = None
    project_root: str | None = None
    spec: Any = None


_FAKE_REF = {
    "registry_id": "reg",
    "cluster_id": "hpc",
    "native_id": "fake-sched-id",
    "incarnation": "1",
}
_JOB_ID = encode_job_ref(_FAKE_REF)


def _install_fake_molq(
    monkeypatch: pytest.MonkeyPatch,
    run: Run,
    *,
    on_submit: SubmitHook | None = None,
    submit_error: Exception | None = None,
) -> SubmitSpy:
    """Replace the application client with a recording fake.

    Args:
        monkeypatch: The test's monkeypatch.
        run: The run whose record is captured at submit time.
        on_submit: Runs inside ``submit`` after the capture (a fast worker);
            a ``KeyError`` from it (no record to start) lands in ``record_error``.
        submit_error: Raised by ``submit`` after the capture.
    """
    spy = SubmitSpy()

    class _FakeJob:
        def __init__(self) -> None:
            self.ref = dict(_FAKE_REF)

    class _FakeCluster:
        def submit(
            self, spec: Any, *, project_root: str, request_key: str | None = None
        ) -> _FakeJob:
            # molq's Cluster.submit: a project root is required.
            del request_key
            spy.submits += 1
            spy.project_root = project_root
            spy.spec = spec
            unit = spec.execution.units[0]
            command = unit.command
            spy.argv = list(command["argv"]) if command.get("kind") == "argv" else None
            spy.metadata = dict(spec.execution.env or {})
            execution_id = spy.metadata.get("MOLAB_EXECUTION_ID")
            try:
                spy.record_at_submit = run.execution(execution_id or "")
            except KeyError as exc:
                spy.record_error = f"no record for {execution_id!r}: {exc}"
            if submit_error is not None:
                raise submit_error
            if on_submit is not None:
                try:
                    on_submit()
                except KeyError as exc:
                    spy.record_error = f"fast worker found no record: {exc}"
            return _FakeJob()

    class _FakeMolq:
        def cluster(self, name: str) -> _FakeCluster:
            del name
            return _FakeCluster()

    def _session(_registry_id=None) -> _FakeMolq:
        return _FakeMolq()

    monkeypatch.setattr("molab.workspace.connection.get_client", _session)
    monkeypatch.setattr(
        "molab.workspace.targets.target_definition", lambda _t: {"id": "hpc", "scheduler": "slurm"}
    )
    return spy


@dataclass
class RecordingTransport:
    """A molq transport stand-in: records calls, never touches a host.

    ``upload_error`` makes ``upload`` raise; ``texts`` serves ``read_text``
    by path suffix, otherwise ``read_text`` raises ``TransportError``.
    """

    upload_error: Exception | None = None
    texts: dict[str, str] = field(default_factory=dict)
    uploads: list[tuple[str, str]] = field(default_factory=list)
    downloads: list[tuple[str, str]] = field(default_factory=list)
    mkdirs: list[str] = field(default_factory=list)

    def read_text(self, path: str) -> str:
        for suffix, text in self.texts.items():
            if path.endswith(suffix):
                return text
        raise OSError("no such remote file")

    def read_bytes(self, path: str) -> bytes:
        return self.read_text(path).encode()

    def write_text(self, path: str, data: str, *, mode: int = 0o600) -> None:
        del path, data, mode

    def write_bytes(self, path: str, data: bytes, *, mode: int = 0o600) -> None:
        del path, data, mode

    def exists(self, path: str) -> bool:
        return any(path.endswith(suffix) for suffix in self.texts)

    def mkdir(self, path: str, *, parents: bool = True, exist_ok: bool = True) -> None:
        del parents, exist_ok
        self.mkdirs.append(path)

    def chmod(self, path: str, mode: int) -> None:
        del path, mode

    def rm(self, path: str, *, recursive: bool = False) -> None:
        del path, recursive

    def upload(
        self, local: str, remote: str, *, recursive: bool = False, exclude: tuple[str, ...] = ()
    ) -> None:
        del recursive, exclude
        if self.upload_error is not None:
            raise self.upload_error
        self.uploads.append((local, remote))

    def download(
        self, remote: str, local: str, *, recursive: bool = False, exclude: tuple[str, ...] = ()
    ) -> None:
        del recursive, exclude
        self.downloads.append((remote, local))


# ----------------------------------------------------------------------
# Helpers


def _make_run(tmp_path: Path) -> tuple[Workspace, Project, Experiment, Run]:
    ws = Workspace(tmp_path)
    ws.materialize()
    project = ws.add_project("p")
    experiment = project.add_experiment("e", params={})
    run = experiment.add_run(params={"seed": 1})
    return ws, project, experiment, run


def _remote_target() -> ComputeTarget:
    return ComputeTarget(
        name="hpc",
        registry_id="reg",
        cluster_id="hpc",
        scratch_root="/scratch/me/molab",
    )


def _handler(target: ComputeTarget | None = None) -> SubmitHandler:
    return SubmitHandler(
        scheduler="local",
        cluster="local",
        target=target,
    )


def _repository(ws: Workspace, project: Project, run: Run) -> ExecutionRepository:
    return ExecutionRepository(ws.root, run.run_dir, run_id=run.id, project_id=project.id, fs=ws.fs)


def _execution_ids(run: Run) -> list[str]:
    executions = Path(run.run_dir) / "executions"
    if not executions.is_dir():
        return []
    return sorted(p.name for p in executions.iterdir())


def _record_bytes(run: Run, execution_id: str) -> bytes:
    return (Path(run.run_dir) / "executions" / execution_id / "execution.json").read_bytes()


def _submitted_record(spy: SubmitSpy) -> Execution:
    """The record ``submit_job`` saw, or an assertion naming why there was none."""
    assert spy.submits == 1
    assert spy.record_error is None, spy.record_error
    assert spy.record_at_submit is not None
    return spy.record_at_submit


# ----------------------------------------------------------------------
# SubmitHandler.__call__


class TestSubmitHandler:
    def test_creates_queued_record_before_submit(
        self, monkeypatch: pytest.MonkeyPatch, tmp_path: Path
    ) -> None:
        _ws, project, experiment, run = _make_run(tmp_path)
        monkeypatch.chdir(tmp_path)
        spy = _install_fake_molq(monkeypatch, run)

        _handler()(None, run, experiment, project)

        record = _submitted_record(spy)
        assert record.id == "e01"
        assert record.status.value == "queued"
        assert record.mode.value == "initial"
        assert record.executor == {
            "backend": "molq",
            "target": None,
            "job": {},
            "scheduler": "local",
            "cluster_name": "local",
        }
        assert record.environment.get("submit_cwd") == str(tmp_path.resolve())
        assert spy.metadata is not None
        assert spy.metadata["MOLAB_EXECUTION_ID"] == "e01"
        assert spy.argv is not None
        flag = spy.argv.index("--execution-id")
        assert spy.argv[flag : flag + 2] == ["--execution-id", "e01"]
        # The attempt is a workspace ``eNN`` and its job ids live on its record only.
        assert _execution_ids(run) == ["e01"]
        executor = run.execution("e01").executor
        assert executor["job_id"] == _JOB_ID
        assert executor["scheduler"] == "local"
        assert not (Path(run.run_dir) / "executions" / "e01" / "job.json").exists()

    def test_the_worker_interpreter_is_configurable(
        self, monkeypatch: pytest.MonkeyPatch, tmp_path: Path
    ) -> None:
        """An x86 login node submitting to aarch64 GPUs names the node's python."""
        _ws, project, experiment, run = _make_run(tmp_path)
        spy = _install_fake_molq(monkeypatch, run)
        handler = SubmitHandler(
            scheduler="local",
            cluster="local",
            job=JobRequest(python="/venvs/aarch64/bin/python"),
        )

        handler(None, run, experiment, project)

        assert spy.argv is not None
        assert spy.argv[0] == "/venvs/aarch64/bin/python"

    @pytest.mark.parametrize(
        ("written", "seconds"),
        [
            ("1h30m", 5400),
            ("2d", 172800),
            ("3600", 3600),
            ("12:00:00", 43200),
            ("1-12:00:00", 129600),
        ],
    )
    def test_the_time_limit_reaches_the_scheduler(
        self, monkeypatch: pytest.MonkeyPatch, tmp_path: Path, written: str, seconds: int
    ) -> None:
        _ws, project, experiment, run = _make_run(tmp_path)
        spy = _install_fake_molq(monkeypatch, run)
        handler = SubmitHandler(
            scheduler="local",
            cluster="local",
            job=JobRequest(time=written, mem="8GB"),
        )

        handler(None, run, experiment, project)

        assert spy.spec.resources.time_limit_seconds == seconds
        assert spy.spec.resources.memory_bytes == "8000000000"

    @pytest.mark.parametrize("option", [{"time": "12:00"}, {"time": ""}, {"mem": "8XB"}])
    def test_an_unreadable_option_is_no_request(self, option: dict[str, str]) -> None:
        """A limit molab cannot read must not become a job with the scheduler's default."""
        (value,) = option.values()

        with pytest.raises(ValueError, match=re.escape(repr(value))):
            JobRequest.model_validate(option)

    def test_second_submit_after_terminal_is_rerun(
        self, monkeypatch: pytest.MonkeyPatch, tmp_path: Path
    ) -> None:
        _ws, project, experiment, run = _make_run(tmp_path)
        run._create_execution()
        run.cancel("e01")
        spy = _install_fake_molq(monkeypatch, run)

        _handler()(None, run, experiment, project)

        record = _submitted_record(spy)
        assert record.id == "e02"
        assert record.mode.value == "rerun"
        assert record.based_on_execution_id == "e01"
        assert record.status.value == "queued"

    def test_explicit_non_queued_id_raises_before_submit(
        self, monkeypatch: pytest.MonkeyPatch, tmp_path: Path
    ) -> None:
        _ws, project, experiment, run = _make_run(tmp_path)
        run._create_execution()
        run.cancel("e01")
        spy = _install_fake_molq(monkeypatch, run)

        with pytest.raises(ValueError):
            _handler()(None, run, experiment, project, execution_id="e01")

        assert spy.submits == 0
        assert _execution_ids(run) == ["e01"]

    def test_explicit_unknown_id_raises_before_submit(
        self, monkeypatch: pytest.MonkeyPatch, tmp_path: Path
    ) -> None:
        _ws, project, experiment, run = _make_run(tmp_path)
        spy = _install_fake_molq(monkeypatch, run)

        with pytest.raises(KeyError):
            _handler()(None, run, experiment, project, execution_id="e09")

        assert spy.submits == 0
        assert not (Path(run.run_dir) / "executions" / "e09").exists()
        assert run.executions == []

    def test_active_predecessor_raises_before_submit(
        self, monkeypatch: pytest.MonkeyPatch, tmp_path: Path
    ) -> None:
        _ws, project, experiment, run = _make_run(tmp_path)
        run._create_execution()
        spy = _install_fake_molq(monkeypatch, run)

        with pytest.raises(ValueError):
            _handler()(None, run, experiment, project)

        assert spy.submits == 0
        assert _execution_ids(run) == ["e01"]

    def test_submit_error_seals_failed_and_reraises(
        self, monkeypatch: pytest.MonkeyPatch, tmp_path: Path
    ) -> None:
        ws, project, experiment, run = _make_run(tmp_path)
        _install_fake_molq(monkeypatch, run, submit_error=RuntimeError("boom"))

        with pytest.raises(RuntimeError, match="boom"):
            _handler()(None, run, experiment, project)

        e01 = run.execution("e01")
        assert e01.status.value == "failed"
        assert e01.sealed_at is not None
        assert e01.error == {"type": "RuntimeError", "message": "boom"}
        again = _repository(ws, project, run).seal(
            "e01", ExecutionStatus.FAILED, error={"type": "RuntimeError", "message": "boom"}
        )
        assert again.sealed_at == e01.sealed_at

    def test_stage_in_failure_seals_failed(
        self, monkeypatch: pytest.MonkeyPatch, tmp_path: Path
    ) -> None:
        _ws, project, experiment, run = _make_run(tmp_path)
        transport = RecordingTransport(upload_error=OSError("down"))
        monkeypatch.setattr("molab.workspace.targets.to_filesystem", lambda _t: transport)
        spy = _install_fake_molq(monkeypatch, run)

        with pytest.raises(OSError):
            _handler(_remote_target())(None, run, experiment, project)

        e01 = run.execution("e01")
        assert e01.status.value == "failed"
        assert e01.error is not None
        assert e01.error["type"] == "OSError"
        assert spy.submits == 0

    def test_error_after_submit_does_not_seal(
        self, monkeypatch: pytest.MonkeyPatch, tmp_path: Path
    ) -> None:
        _ws, project, experiment, run = _make_run(tmp_path)

        def fail_update(*_args: object, **_kwargs: object) -> None:
            raise RuntimeError("late")

        _install_fake_molq(
            monkeypatch,
            run,
            on_submit=lambda: monkeypatch.setattr(
                ExecutionRepository, "update_operational", fail_update
            ),
        )

        with pytest.raises(RuntimeError, match="late"):
            _handler()(None, run, experiment, project)

        e01 = run.execution("e01")
        assert e01.status.value == "queued"
        assert e01.sealed_at is None

    def test_fast_worker_keys_survive_submission(
        self, monkeypatch: pytest.MonkeyPatch, tmp_path: Path
    ) -> None:
        ws, project, experiment, run = _make_run(tmp_path)

        def worker_starts() -> None:
            _repository(ws, project, run).start(
                "e01", executor={"kind": "local", "host": "h", "pid": 9}
            )

        spy = _install_fake_molq(monkeypatch, run, on_submit=worker_starts)

        _handler()(None, run, experiment, project)

        _submitted_record(spy)
        executor = run.execution("e01").executor
        assert executor["kind"] == "local"
        assert executor["host"] == "h"
        assert executor["pid"] == 9
        assert executor["backend"] == "molq"
        assert "target" in executor
        assert executor["target"] is None
        assert executor["job_id"] == _JOB_ID
        assert executor["scheduler_job_id"] == "fake-sched-id"

    def test_fast_worker_sealed_before_submit_returns(
        self,
        monkeypatch: pytest.MonkeyPatch,
        tmp_path: Path,
        capsys: pytest.CaptureFixture[str],
    ) -> None:
        ws, project, experiment, run = _make_run(tmp_path)

        def worker_starts_and_seals() -> None:
            repo = _repository(ws, project, run)
            repo.start("e01", executor={"kind": "local", "host": "h", "pid": 9})
            repo.seal("e01", ExecutionStatus.SUCCEEDED)

        spy = _install_fake_molq(monkeypatch, run, on_submit=worker_starts_and_seals)
        handler = _handler()

        handler(None, run, experiment, project)

        _submitted_record(spy)
        assert run in handler.submitted_runs
        e01 = run.execution("e01")
        assert e01.status.value == "succeeded"
        assert e01.executor["kind"] == "local"
        assert e01.executor["host"] == "h"
        assert e01.executor["pid"] == 9
        assert "job_id" not in e01.executor
        err = capsys.readouterr().err
        assert "job fake-sched-id submitted for run" in err
        assert "attempt e01" in err
        assert "already succeeded" in err

    def test_interrupt_before_submit_returns_seals_failed(
        self, monkeypatch: pytest.MonkeyPatch, tmp_path: Path
    ) -> None:
        _ws, project, experiment, run = _make_run(tmp_path)

        def interrupted() -> None:
            raise KeyboardInterrupt

        _install_fake_molq(monkeypatch, run, on_submit=interrupted)

        with pytest.raises(KeyboardInterrupt):
            _handler()(None, run, experiment, project)

        e01 = run.execution("e01")
        assert e01.status.value == "failed"
        assert e01.sealed_at is not None
        assert e01.error is not None
        assert e01.error["type"] == "KeyboardInterrupt"


# ----------------------------------------------------------------------
# reconcile_submission — level-triggered terminal handling (spec §1e-prime)


_TERMINAL = frozenset({"failed", "succeeded", "cancelled", "timed_out"})
_TERMINAL_TO_STATUS = [
    ("failed", "failed"),
    ("succeeded", "failed"),
    ("cancelled", "cancelled"),
    ("timed_out", "failed"),
]


@dataclass
class RefreshSpy:
    """Job refs the scheduler was asked about."""

    queried: list[str] = field(default_factory=list)


def _install_refreshing_molq(
    monkeypatch: pytest.MonkeyPatch,
    *,
    state: str = "queued",
    refresh_error: Exception | None = None,
    logs: dict[str, str] | None = None,
    logs_error: Exception | None = None,
    source: str = "queue",
    snapshot: dict[str, object] | None = None,
) -> RefreshSpy:
    """Replace the application client with a fake whose ``status`` reports *state*.

    ``logs`` is the scheduler's own output per stream, served in 4-byte chunks.
    ``source`` is molq's snapshot source (``absent``: the scheduler forgot the job).
    ``snapshot`` adds what else the scheduler says of the job.
    """
    spy = RefreshSpy()
    served = logs or {}

    class _Job:
        def __init__(self, ref: dict[str, str]) -> None:
            self.ref = ref

        def logs(self, *, stream: str = "stdout", offset: int = 0) -> dict[str, object]:
            if logs_error is not None:
                raise logs_error
            text = served.get(stream, "")[offset : offset + 4]
            return {"text": text, "next_offset": offset + len(text), "bytes_read": len(text)}

    class _Jobs:
        def __init__(self, refs: list[dict[str, str]]) -> None:
            self.refs = refs

        def status(self, **_kw: object) -> dict[str, object]:
            if refresh_error is not None:
                raise refresh_error
            spy.queried.extend(encode_job_ref(ref) for ref in self.refs)
            said = {"state": state, "terminal": state in _TERMINAL, "source": source}
            return {"snapshots": [{"ref": ref, **said, **(snapshot or {})} for ref in self.refs]}

    class _Molq:
        def job(self, ref: dict[str, str]) -> _Job:
            return _Job(ref)

        def jobs(self, refs: list[dict[str, str]]) -> _Jobs:
            return _Jobs(refs)

    def _session(_registry_id=None) -> _Molq:
        return _Molq()

    monkeypatch.setattr("molab.workspace.connection.get_client", _session)
    monkeypatch.setattr(
        "molab.workspace.targets.target_definition", lambda _t: {"id": "hpc", "scheduler": "slurm"}
    )
    return spy


def _submit_local(
    monkeypatch: pytest.MonkeyPatch, tmp_path: Path
) -> tuple[Workspace, Project, Run]:
    """Submit e01 through the real handler (local target) and return the run."""
    ws, project, experiment, run = _make_run(tmp_path)
    spy = _install_fake_molq(monkeypatch, run)
    _handler()(None, run, experiment, project)
    assert _submitted_record(spy).id == "e01"
    assert run.execution("e01").executor["job_id"] == _JOB_ID
    return ws, project, run


def _submit_remote(
    monkeypatch: pytest.MonkeyPatch, tmp_path: Path
) -> tuple[Run, RecordingTransport]:
    """Submit e01 to the registered remote target ``hpc`` and return the run."""
    ws, project, experiment, run = _make_run(tmp_path)
    target = _remote_target()
    ws.add_target(target)
    transport = RecordingTransport()
    monkeypatch.setattr("molab.workspace.targets.to_filesystem", lambda _t: transport)
    spy = _install_fake_molq(monkeypatch, run)
    _handler(target)(None, run, experiment, project)
    assert _submitted_record(spy).id == "e01"
    assert run.execution("e01").executor["target"] == "hpc"
    return run, transport


class TestReconcileSubmission:
    @pytest.mark.parametrize(("state", "expected"), _TERMINAL_TO_STATUS)
    def test_terminal_job_seals_unstarted_record(
        self,
        monkeypatch: pytest.MonkeyPatch,
        tmp_path: Path,
        state: str,
        expected: str,
    ) -> None:
        from molab.plugins.submit_molq.submit import reconcile_submission

        _ws, _project, run = _submit_local(monkeypatch, tmp_path)
        spy = _install_refreshing_molq(monkeypatch, state=state)

        returned = reconcile_submission(run, "e01")

        assert spy.queried == [_JOB_ID]
        e01 = run.execution("e01")
        assert e01.status.value == expected
        assert e01.sealed_at is not None
        assert e01.error is not None
        assert e01.error["type"] == "SchedulerJobEndedBeforeStart"
        assert state in str(e01.error["message"]).lower()
        assert returned.record == e01
        assert returned.error is None

    def test_the_scheduler_output_of_an_ended_job_is_kept_in_jobs(
        self, monkeypatch: pytest.MonkeyPatch, tmp_path: Path
    ) -> None:
        """A worker that dies before it starts leaves only the scheduler's own output."""
        from molab.plugins.submit_molq.submit import reconcile_submission

        _ws, _project, run = _submit_local(monkeypatch, tmp_path)
        _install_refreshing_molq(
            monkeypatch,
            state="failed",
            logs={"stdout": "loading env\n", "stderr": "python: No such file or directory\n"},
        )

        reconcile_submission(run, "e01")

        jobs = run.execution_dir("e01") / "jobs"
        assert (jobs / "fake-sched-id.out").read_text() == "loading env\n"
        assert (jobs / "fake-sched-id.err").read_text() == "python: No such file or directory\n"
        assert run.execution("e01").status.value == "failed"

    def test_unreadable_scheduler_output_does_not_stop_the_seal(
        self, monkeypatch: pytest.MonkeyPatch, tmp_path: Path
    ) -> None:
        from molab.plugins.submit_molq.submit import reconcile_submission

        _ws, _project, run = _submit_local(monkeypatch, tmp_path)
        _install_refreshing_molq(
            monkeypatch,
            state="failed",
            logs_error=MolqError("FILE_UNAVAILABLE", "Native log location unavailable"),
        )

        returned = reconcile_submission(run, "e01")

        assert returned.record.status.value == "failed"
        assert not (run.execution_dir("e01") / "jobs" / "fake-sched-id.out").exists()

    def test_a_waiting_job_leaves_record_unchanged(
        self, monkeypatch: pytest.MonkeyPatch, tmp_path: Path
    ) -> None:
        from molab.plugins.submit_molq.submit import reconcile_submission

        _ws, _project, run = _submit_local(monkeypatch, tmp_path)
        before = _record_bytes(run, "e01")
        spy = _install_refreshing_molq(monkeypatch, state="queued")

        returned = reconcile_submission(run, "e01")

        assert spy.queried == [_JOB_ID]
        assert _record_bytes(run, "e01") == before
        assert returned.record.status.value == "queued"
        assert returned.record.sealed_at is None
        assert returned.error is None

    def test_running_record_is_left_to_the_reaper(
        self, monkeypatch: pytest.MonkeyPatch, tmp_path: Path
    ) -> None:
        from molab.plugins.submit_molq.submit import reconcile_submission

        ws, project, run = _submit_local(monkeypatch, tmp_path)
        _repository(ws, project, run).start("e01")
        before = _record_bytes(run, "e01")
        spy = _install_refreshing_molq(monkeypatch, state="failed")

        returned = reconcile_submission(run, "e01")

        assert spy.queried == []
        assert _record_bytes(run, "e01") == before
        e01 = run.execution("e01")
        assert e01.status.value == "running"
        assert e01.sealed_at is None
        assert returned.record.status.value == "running"
        assert returned.error is None

    def test_sealed_record_returned_without_querying_molq(
        self, monkeypatch: pytest.MonkeyPatch, tmp_path: Path
    ) -> None:
        from molab.plugins.submit_molq.submit import reconcile_submission

        _ws, _project, run = _submit_local(monkeypatch, tmp_path)
        run.cancel("e01")
        before = _record_bytes(run, "e01")
        spy = _install_refreshing_molq(monkeypatch, state="failed")

        returned = reconcile_submission(run, "e01")

        assert spy.queried == []
        assert _record_bytes(run, "e01") == before
        assert returned.record == run.execution("e01")
        assert returned.error is None
        assert returned.record.status.value == "cancelled"

    def test_molq_record_without_job_id_returned_unchanged(
        self, monkeypatch: pytest.MonkeyPatch, tmp_path: Path
    ) -> None:
        from molab.plugins.submit_molq.submit import reconcile_submission

        _ws, _project, _experiment, run = _make_run(tmp_path)
        run._create_execution(executor={"backend": "molq", "target": None})
        before = _record_bytes(run, "e01")
        spy = _install_refreshing_molq(monkeypatch, state="failed")

        returned = reconcile_submission(run, "e01")

        assert spy.queried == []
        assert _record_bytes(run, "e01") == before
        assert returned.record.status.value == "queued"
        assert returned.error is None

    def test_repeated_reconcile_is_idempotent(
        self, monkeypatch: pytest.MonkeyPatch, tmp_path: Path
    ) -> None:
        from molab.plugins.submit_molq.submit import reconcile_submission

        _ws, _project, run = _submit_local(monkeypatch, tmp_path)
        spy = _install_refreshing_molq(monkeypatch, state="failed")

        first = reconcile_submission(run, "e01")
        after_first = _record_bytes(run, "e01")
        second = reconcile_submission(run, "e01")

        assert first.record.sealed_at is not None
        assert second.record.sealed_at == first.record.sealed_at
        assert first.error is None
        assert second.error is None
        assert _record_bytes(run, "e01") == after_first
        assert spy.queried == [_JOB_ID]

    def test_remote_unreadable_record_stays_queued(
        self, monkeypatch: pytest.MonkeyPatch, tmp_path: Path
    ) -> None:
        from molab.plugins.submit_molq.submit import reconcile_submission

        run, transport = _submit_remote(monkeypatch, tmp_path)
        spy = _install_refreshing_molq(monkeypatch, state="failed")

        returned = reconcile_submission(run, "e01")

        assert spy.queried == [_JOB_ID]
        assert transport.downloads, "a terminal remote job still stages out"
        e01 = run.execution("e01")
        assert e01.status.value == "queued"
        assert e01.sealed_at is None
        assert returned.record.status.value == "queued"
        assert returned.error is None

    def test_remote_queued_record_sealed_after_merge(
        self, monkeypatch: pytest.MonkeyPatch, tmp_path: Path
    ) -> None:
        from molab.plugins.submit_molq.submit import reconcile_submission

        run, transport = _submit_remote(monkeypatch, tmp_path)
        transport.texts["/executions/e01/execution.json"] = json.dumps(
            run.execution("e01").model_dump(mode="json")
        )
        _install_refreshing_molq(monkeypatch, state="failed")

        returned = reconcile_submission(run, "e01")

        e01 = run.execution("e01")
        assert e01.status.value == "failed"
        assert e01.error is not None
        assert e01.error["type"] == "SchedulerJobEndedBeforeStart"
        assert e01.executor["job_id"] == _JOB_ID
        assert returned.record == e01
        assert returned.error is None

    @pytest.mark.parametrize(
        ("state", "sealed"),
        [("timed_out", "failed"), ("cancelled", "cancelled")],
    )
    def test_a_started_attempt_whose_job_ended_is_sealed_with_the_schedulers_word(
        self, monkeypatch: pytest.MonkeyPatch, tmp_path: Path, state: str, sealed: str
    ) -> None:
        """A job killed at its time limit leaves a worker record that says ``running``."""
        from molab.plugins.submit_molq.submit import reconcile_submission

        run, transport = _submit_remote(monkeypatch, tmp_path)
        local = run.execution("e01")
        transport.texts["/executions/e01/execution.json"] = json.dumps(
            {
                **local.model_dump(mode="json"),
                "status": "running",
                "started_at": "2026-01-01T00:00:01Z",
                "executor": {"backend": "molq", "kind": "local", "host": "node7", "pid": 42},
                "environment": {**local.environment, "host": "node7"},
            }
        )
        _install_refreshing_molq(monkeypatch, state=state)

        returned = reconcile_submission(run, "e01")

        e01 = run.execution("e01")
        assert e01.status.value == sealed
        assert e01.started_at is not None
        assert e01.error is not None
        assert e01.error["type"] == "SchedulerJobEnded"
        assert state in e01.error["message"]
        assert returned.record == e01
        assert returned.error is None

    def test_refresh_failure_reported_and_record_left_alone(
        self,
        monkeypatch: pytest.MonkeyPatch,
        tmp_path: Path,
        capsys: pytest.CaptureFixture[str],
    ) -> None:
        """The monitor runs in a full-screen view that overwrites stderr: the
        failure comes back as ``ReconcileOutcome.error`` and nothing is printed."""
        from molab.plugins.submit_molq.submit import reconcile_submission

        refresh_error = MolqError("JOB_NOT_FOUND", "missing")
        _ws, _project, run = _submit_local(monkeypatch, tmp_path)
        before = _record_bytes(run, "e01")
        _install_refreshing_molq(monkeypatch, refresh_error=refresh_error)
        capsys.readouterr()

        returned = reconcile_submission(run, "e01")

        assert capsys.readouterr() == ("", "")
        assert returned.error == (
            f"could not reconcile run {run.id} attempt e01: "
            f"{type(refresh_error).__name__}: {refresh_error}"
        )
        assert _record_bytes(run, "e01") == before
        assert returned.record.status.value == "queued"

    @pytest.mark.parametrize(
        ("cancel_requested", "sealed"), [(True, "cancelled"), (False, "queued")]
    )
    def test_a_job_the_scheduler_forgot_is_cancelled_only_if_its_cancel_was_accepted(
        self, monkeypatch: pytest.MonkeyPatch, tmp_path: Path, cancel_requested: bool, sealed: str
    ) -> None:
        """molq ``absent`` (no listing, no accounting) ends a job only after its cancel."""
        from molab.plugins.submit_molq.submit import reconcile_submission
        from molab.workspace.lifecycle_ops import CANCEL_REQUESTED

        ws, project, run = _submit_local(monkeypatch, tmp_path)
        if cancel_requested:
            _repository(ws, project, run).update_operational(
                "e01", executor={CANCEL_REQUESTED: "2026-01-01T00:00:00+00:00"}
            )
        _install_refreshing_molq(monkeypatch, state="unknown", source="absent")

        returned = reconcile_submission(run, "e01")

        assert (returned.error is None) is cancel_requested, "a job gone missing is said"
        e01 = run.execution("e01")
        assert e01.status.value == sealed
        if cancel_requested:
            assert e01.error is not None
            assert "no longer knows the job" in str(e01.error["message"])

    def test_a_scheduler_that_cannot_answer_is_said(
        self, monkeypatch: pytest.MonkeyPatch, tmp_path: Path
    ) -> None:
        """molq reports an expired login in the snapshot, not as an exception."""
        from molab.plugins.submit_molq.submit import reconcile_submission

        _ws, _project, run = _submit_local(monkeypatch, tmp_path)
        failure = {"kind": "AUTH_REQUIRED", "message": "log in to hpc first"}
        _install_refreshing_molq(
            monkeypatch, state="unknown", source="unavailable", snapshot={"error": failure}
        )

        returned = reconcile_submission(run, "e01")

        assert returned.error is not None
        assert "log in to hpc first" in returned.error
        assert returned.record.status is ExecutionStatus.QUEUED

    def test_output_molq_cannot_read_is_kept_from_the_jobs_files(
        self, monkeypatch: pytest.MonkeyPatch, tmp_path: Path
    ) -> None:
        from molq import MolqError

        from molab.plugins.submit_molq.submit import reconcile_submission

        _ws, _project, run = _submit_local(monkeypatch, tmp_path)
        jobs = Path(run.execution_dir("e01")) / "jobs"
        files = jobs / ".molq" / "jobs" / "r1"
        files.mkdir(parents=True)
        (files / "stdout").write_text("step 9 done")
        _install_refreshing_molq(
            monkeypatch, state="failed", logs_error=MolqError("AUTH_REQUIRED", "log in first")
        )

        assert reconcile_submission(run, "e01").error is None

        assert (jobs / "fake-sched-id.out").read_text() == "step 9 done"
        assert not (jobs / ".molq").exists()

    def test_programming_error_propagates(
        self, monkeypatch: pytest.MonkeyPatch, tmp_path: Path
    ) -> None:
        from molab.plugins.submit_molq.submit import reconcile_submission

        _ws, _project, run = _submit_local(monkeypatch, tmp_path)
        _install_refreshing_molq(monkeypatch, refresh_error=TypeError("a bug"))

        with pytest.raises(TypeError, match="a bug"):
            reconcile_submission(run, "e01")


def test_unknown_submission_is_not_sealed_or_automatically_repeated(monkeypatch, tmp_path):
    from molq import MolqError

    _, project, experiment, run = _make_run(tmp_path)
    spy = _install_fake_molq(
        monkeypatch,
        run,
        submit_error=MolqError("OUTCOME_UNKNOWN", "Lost response", outcome="unknown"),
    )
    with pytest.raises(MolqError):
        _handler()(None, run, experiment, project)
    assert spy.submits == 1
    record = run.execution("e01")
    assert record.status.value == "queued" and record.executor["submission_outcome"] == "unknown"


@pytest.mark.parametrize(
    ("kind", "outcome", "status"),
    [
        ("OUTCOME_UNKNOWN", "unknown", "queued"),
        ("RUNTIME_UNAVAILABLE", "not_applied", "queued"),
        ("SUBMIT_REJECTED", "not_applied", "failed"),
    ],
)
def test_an_unconfirmed_submission_is_sealed_only_when_it_was_refused(
    monkeypatch, tmp_path, kind, outcome, status
):
    from molq import MolqError

    from molab.plugins.submit_molq.submit import reconcile_submission

    _, project, experiment, run = _make_run(tmp_path)
    lost = MolqError("OUTCOME_UNKNOWN", "Lost response", outcome="unknown")
    _install_fake_molq(monkeypatch, run, submit_error=lost)
    with pytest.raises(MolqError):
        _handler()(None, run, experiment, project)

    class _Client:
        def rpc(self, _method: str, **_params: object) -> dict[str, object]:
            raise MolqError(kind, "what molq says now", outcome=outcome)

    monkeypatch.setattr("molab.workspace.connection.get_client", lambda _r=None: _Client())
    returned = reconcile_submission(run, "e01")

    assert returned.record.status.value == status
    said = returned.error or str((returned.record.error or {}).get("message"))
    assert "what molq says now" in said


def test_a_transfer_that_broke_off_is_pulled_again_from_the_recorded_destination(
    monkeypatch, tmp_path
):
    """An SSH session that drops must not strand a finished job's results."""
    from molq import MolqError

    from molab.plugins.submit_molq.submit import reconcile_submission

    run, transport = _submit_remote(monkeypatch, tmp_path)
    run.experiment.project.workspace.remove_target("hpc")
    _install_refreshing_molq(monkeypatch, state="failed")
    transport.texts["execution.json"] = _record_bytes(run, "e01").decode()
    works = transport.download

    def drops(*_args: object, **_kwargs: object) -> None:
        raise MolqError("OUTCOME_UNKNOWN", "Lost transfer response", outcome="unknown")

    transport.download = drops
    first = reconcile_submission(run, "e01")
    transport.download = works
    second = reconcile_submission(run, "e01")

    assert first.error is not None
    assert first.record.status is ExecutionStatus.QUEUED
    assert second.error is None
    assert second.record.status is ExecutionStatus.FAILED


class TestJobRequest:
    """What a job asks for: its target's defaults, what it continues from, what was given."""

    @staticmethod
    def _target(job: JobRequest) -> ComputeTarget:
        return _remote_target().model_copy(update={"job": job})

    def _submit(
        self,
        monkeypatch: pytest.MonkeyPatch,
        tmp_path: Path,
        target: ComputeTarget,
        job: JobRequest,
    ) -> tuple[SubmitSpy, Run]:
        ws, project, experiment, run = _make_run(tmp_path)
        ws.add_target(target)
        monkeypatch.setattr(
            "molab.workspace.targets.to_filesystem", lambda _t: RecordingTransport()
        )
        spy = _install_fake_molq(monkeypatch, run)
        SubmitHandler(scheduler="", cluster=None, job=job, target=target)(
            None, run, experiment, project
        )
        return spy, run

    def test_the_targets_defaults_reach_the_scheduler(
        self, monkeypatch: pytest.MonkeyPatch, tmp_path: Path
    ) -> None:
        target = self._target(
            JobRequest(
                time="12:00:00",
                partition="cpu",
                account="naiss",
                python="/venv/bin/python",
                preamble=("source env.sh",),
            )
        )

        spy, run = self._submit(monkeypatch, tmp_path, target, JobRequest(time="1h"))

        assert spy.spec.resources.time_limit_seconds == 3600, "what was given wins"
        assert (spy.spec.scheduling.partition, spy.spec.scheduling.account) == ("cpu", "naiss")
        script = str(spy.spec.execution.units[0].command)
        assert script.index("source env.sh") < script.index("/venv/bin/python")
        assert run.execution("e01").executor["job"] == {
            "time": "1h",
            "partition": "cpu",
            "account": "naiss",
            "python": "/venv/bin/python",
            "preamble": ["source env.sh"],
        }

    def test_the_next_attempt_asks_for_what_the_last_one_did(
        self, monkeypatch: pytest.MonkeyPatch, tmp_path: Path
    ) -> None:
        target = self._target(JobRequest(partition="cpu"))
        given = JobRequest(time="1h", account="naiss", mem="8GB")
        _spy, run = self._submit(monkeypatch, tmp_path, target, given)
        run.cancel("e01")
        spy = _install_fake_molq(monkeypatch, run)

        # A longer limit, and no memory option any more.
        again = JobRequest.model_validate({"time": "12h", "mem": None})
        SubmitHandler(scheduler="", cluster=None, job=again, target=target)(
            None, run, run.experiment, run.experiment.project
        )

        assert run.execution("e02").based_on_execution_id == "e01"
        assert run.execution("e02").executor["job"] == {
            "time": "12h",
            "partition": "cpu",
            "account": "naiss",
        }
        assert spy.spec.resources.memory_bytes is None

    def test_another_cluster_does_not_inherit_the_request(
        self, monkeypatch: pytest.MonkeyPatch, tmp_path: Path
    ) -> None:
        _ws, project, experiment, run = _make_run(tmp_path)
        _install_fake_molq(monkeypatch, run)
        given = JobRequest(partition="cpu", account="naiss")
        SubmitHandler(scheduler="slurm", cluster="a", job=given)(None, run, experiment, project)
        run.cancel("e01")

        SubmitHandler(scheduler="slurm", cluster="b")(None, run, experiment, project)

        assert run.execution("e02").executor["job"] == {}

    def test_another_target_does_not_inherit_the_request(
        self, monkeypatch: pytest.MonkeyPatch, tmp_path: Path
    ) -> None:
        """A partition name means nothing on another cluster."""
        first = self._target(JobRequest(partition="cpu"))
        _spy, run = self._submit(monkeypatch, tmp_path, first, JobRequest())
        run.cancel("e01")
        spy = _install_fake_molq(monkeypatch, run)
        other = first.model_copy(update={"name": "other", "job": JobRequest(partition="main")})

        SubmitHandler(scheduler="", cluster=None, target=other)(
            None, run, run.experiment, run.experiment.project
        )

        assert spy.spec.scheduling.partition == "main"


class TestFollowingARunningJob:
    def test_a_started_job_reads_running_before_it_comes_home(
        self, monkeypatch: pytest.MonkeyPatch, tmp_path: Path
    ) -> None:
        from molab.plugins.submit_molq.submit import reconcile_submission
        from molab.workspace.run_attention import execution_display_status, execution_started_at

        run, transport = _submit_remote(monkeypatch, tmp_path)
        before = execution_display_status(run.execution("e01"))
        _install_refreshing_molq(
            monkeypatch, state="running", snapshot={"started_at": "2026-12-24T08:00:00Z"}
        )

        returned = reconcile_submission(run, "e01", follow=True)

        assert returned.error is None
        assert returned.record.status is ExecutionStatus.QUEUED, "the worker's record is away"
        assert (before, execution_display_status(returned.record)) == ("queued", "running")
        assert execution_started_at(returned.record) == "2026-12-24T08:00:00Z"
        assert [Path(local).name for _remote, local in transport.downloads] == ["e01"]

    def test_what_ended_the_job_stays_on_the_attempt(
        self, monkeypatch: pytest.MonkeyPatch, tmp_path: Path
    ) -> None:
        from molab.plugins.submit_molq.submit import reconcile_submission

        _ws, _project, run = _submit_local(monkeypatch, tmp_path)
        _install_refreshing_molq(
            monkeypatch,
            state="failed",
            snapshot={
                "failure_reason": "out_of_memory",
                "raw_state": "OUT_OF_MEMORY",
                "native_diagnostic": {"reason": "OutOfMemory"},
            },
        )

        record = reconcile_submission(run, "e01").record

        assert record.executor["job_outcome"] == {
            "state": "failed",
            "raw_state": "OUT_OF_MEMORY",
            "failure_reason": "out_of_memory",
            "reason": "OutOfMemory",
        }
        assert record.error is not None
        assert "out_of_memory" in str(record.error["message"])
