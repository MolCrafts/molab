"""Submission logic using molq 0.9 types directly.

:class:`SubmitHandler` puts one attempt of a run on a scheduler queue and
records the job on ``execution.json``. :func:`reconcile_submission` is the
level-triggered terminal check a poller calls afterwards: it asks molq for the
job's current state and seals a QUEUED record the worker never started,
returning a :class:`ReconcileOutcome` rather than printing.

molq 0.9's public client is :class:`molq.Molq`. A job's identity is a
``JobRef`` (``registry_id``, ``cluster_id``, ``native_id``, ``incarnation``).
That object is stored as JSON in the attempt's ``executor["job_id"]``;
``scheduler_job_id`` is the native id. Clients are owned by the application composition root.
"""

from __future__ import annotations

import shlex
import sys
from collections.abc import Mapping, Sequence
from dataclasses import dataclass
from pathlib import Path
from typing import TYPE_CHECKING, Any, cast

from mollog import get_logger
from molq import MolqError

from molab.atomicio import FileLockTimeoutError, file_lock
from molab.workspace.execution_dirs import JOBS
from molab.workspace.execution_fields import JOB_STARTED
from molab.workspace.job_request import JobRequest, duration_seconds, memory_bytes
from molab.workspace.lifecycle_ops import CANCEL_REQUESTED
from molab.workspace.machine import lock_path
from molab.workspace.models import ComputeTarget

from . import confirm
from .job_output import keep_job_files, keep_scheduler_output, release_job_files
from .metadata import build_executor_info, decode_job_ref, encode_job_ref

if TYPE_CHECKING:
    from molq import Resources, Scheduling

    from molab.workspace.domain import Execution
    from molab.workspace.execution_repository import ExecutionRepository
    from molab.workspace.experiment import Experiment
    from molab.workspace.project import Project
    from molab.workspace.run import Run

__all__ = [
    "ReconcileOutcome",
    "SubmitHandler",
    "job_ref",
    "job_resources",
    "job_scheduling",
    "observe_jobs",
    "queued_submission",
    "reconcile_latest",
    "reconcile_submission",
    "recorded_request",
    "request_for",
    "waiting_reason",
]

logger = get_logger(__name__)

_EXECUTION_ENV = "MOLAB_EXECUTION_ID"
JOB_REQUEST = "job"
"""``executor`` key: the :class:`JobRequest` the attempt was submitted with."""
JOB_OUTCOME = "job_outcome"
"""``executor`` key: what the scheduler said of the job once it had ended."""
SNAPSHOT_MAX_AGE = 10.0
"""Seconds an answer about a job's state stays good enough to use again."""

RECONCILE_LOCK_STALE = 7200.0
"""Seconds after which a reconcile lock left by a killed process is broken; one
transfer may take an hour. Only filesystems without ``flock`` need it."""

_TERMINAL_STATES = frozenset({"succeeded", "failed", "cancelled", "timed_out"})


def job_resources(job: JobRequest) -> Resources | None:
    """The molq ``Resources`` *job* asks for; ``None`` when it asks for none."""
    from molq import Accelerator, Resources

    built = Resources(
        cpus_per_task=job.cpus,
        memory_bytes=None if job.mem is None else str(memory_bytes(job.mem)),
        time_limit_seconds=None if job.time is None else duration_seconds(job.time),
        accelerators=(
            (Accelerator(kind="gpu", quantity=job.gpus, model=job.gpu_type),) if job.gpus else None
        ),
    )
    return built if built.to_wire() else None


SHELL_SCHEDULER = "shell"
"""molq's Shell scheduler: commands run directly on the target. It takes no
allocation resources and no scheduling (molq refuses a job that carries
either), and it lists jobs only per project root."""


def job_scheduling(job: JobRequest, job_name: str, *, scheduler: str) -> Scheduling | None:
    """The molq ``Scheduling`` *job* asks for.

    *job_name* names the job on a scheduler's queue; a Shell destination has
    no queue, so it gets no name (a partition the user asked for still reaches
    molq, which refuses it).
    """
    from molq import Scheduling

    built = Scheduling(
        name=None if scheduler == SHELL_SCHEDULER else job_name,
        partition=job.partition,
        account=job.account,
        qos=job.qos,
    )
    return built if built.to_wire() else None


def recorded_request(record: Execution) -> JobRequest | None:
    """The job request an attempt was submitted with; ``None`` when it has none."""
    raw = record.executor.get(JOB_REQUEST)
    return JobRequest.model_validate(raw) if isinstance(raw, dict) else None


def request_for(
    mol_run: Run,
    target: ComputeTarget | None,
    based_on: str | None,
    overrides: JobRequest,
    *,
    cluster_id: str,
) -> JobRequest:
    """What a new attempt asks for: *overrides* on the request it continues from.

    An attempt based on one that ran on the same target and cluster asks for
    what that one asked for, so a resume after a time limit keeps its account
    and memory without repeating them. Any other attempt starts from the
    target's defaults: another cluster has other partitions and accounts.
    """
    base = target.job if target is not None else JobRequest()
    if based_on is not None:
        predecessor = mol_run.execution(based_on)
        ran_on = predecessor.executor
        same_cluster = (ran_on.get("cluster_id") or ran_on.get("cluster_name")) == cluster_id
        if same_cluster and ran_on.get("target") == (target.name if target is not None else None):
            base = recorded_request(predecessor) or base
    return base.overridden_by(overrides)


@dataclass(frozen=True)
class ReconcileOutcome:
    """What one :func:`reconcile_submission` call found.

    Attributes:
        record: The attempt's record after the check (unchanged unless it was
            sealed or merged).
        error: ``None`` when the check completed; otherwise one line naming
            the run, the attempt and the failure
            (``could not reconcile run <id> attempt eNN: <Type>: <message>``),
            with the record left as it was.
    """

    record: Execution
    error: str | None = None


class SubmitHandler:
    """Stateful run handler that submits jobs via molq.

    Accumulates all submitted :class:`~molab.workspace.run.Run` objects in
    :attr:`submitted_runs` so the caller can pass them to a monitor after
    dispatch completes.

    Args:
        scheduler: Scheduler name recorded on the attempt. Ignored when
            *target* is set (the target carries its own scheduler choice).
            molq 0.9 reads the scheduler from the registered cluster, not
            from this string.
        cluster: Explicit registered molq destination when no target is supplied.
        job: The options given for this submission. They override the request
            the attempt continues from, else the target's defaults
            (:func:`request_for`); the result is recorded on the attempt.
        target: When provided, the run dir is staged in before submit and
            staged out by :func:`reconcile_submission` once the job has ended.
            When ``None`` the handler submits against the named cluster with
            the local run directory as the working directory.
        env: Environment variables exported into the job. ``None`` values
            stripped. ``MOLAB_EXECUTION_ID`` is always set.
    """

    def __init__(
        self,
        *,
        scheduler: str,
        cluster: str | None,
        job: JobRequest | None = None,
        target: ComputeTarget | None = None,
        env: dict[str, str] | None = None,
    ) -> None:
        self._scheduler = scheduler
        destination = target.cluster_id if target is not None else cluster
        if not destination:
            raise ValueError("Submission requires an explicit molq destination")
        self._cluster: str = destination
        self._overrides = job or JobRequest()
        self._target = target
        self._env = {k: v for k, v in (env or {}).items() if v is not None}
        self.submitted_runs: list[Run] = []

    def __call__(
        self,
        _script: str | Path | None,
        mol_run: Run,
        experiment: Experiment,  # noqa: ARG002
        project: Project,
        *,
        execution_id: str | None = None,
    ) -> None:
        """Submit one attempt of *mol_run* to the scheduler.

        The attempt is resolved before any transport or scheduler call. With
        no *execution_id* a new QUEUED ``eNN`` is created through
        ``Run._create_execution`` (``initial`` for the first attempt, else
        ``rerun`` based on the latest one); with an id, that attempt must
        already exist and still be QUEUED — ids are allocated only by the
        workspace, never here.

        Anything raised before ``Cluster.submit`` returns seals the attempt
        FAILED and is re-raised. After submission the job ref is merged into
        the record's ``executor``; if a fast worker has already sealed the
        attempt, the job id is reported on stderr instead.

        Args:
            _script: Accepted for dispatcher uniformity; ignored.
            mol_run: The run to submit.
            experiment: The run's experiment; unused.
            project: The run's project (workspace root, filesystem, id).
            execution_id: An existing QUEUED attempt to submit (``e01``);
                ``None`` creates a new one.

        Raises:
            KeyError: *execution_id* names no attempt of *mol_run*.
            ValueError: *execution_id* is not QUEUED, or (no id given) the
                latest attempt is still active so no new one can be created.
            BaseException: Whatever stage-in or the scheduler raised; raised
                before ``submit`` returned, the attempt is sealed FAILED first.
        """
        from molq import Execution, ExecutionUnit, JobSpec

        from molab.workspace.domain import ExecutionMode, ExecutionStatus
        from molab.workspace.execution_repository import ExecutionRepository
        from molab.workspace.targets import target_definition, target_run_dir, to_filesystem

        target = self._target

        job_name = f"{project.name[:20]}-{mol_run.id[:8]}"
        run_dir = Path(mol_run.run_dir)

        if execution_id is None:
            prior = mol_run.executions
            record = mol_run._create_execution(
                mode=ExecutionMode.RERUN if prior else ExecutionMode.INITIAL,
                predecessor=prior[-1].id if prior else None,
                executor={"backend": "molq", "target": target.name if target else None},
                environment={"submit_cwd": str(Path.cwd().resolve())},
            )
        else:
            record = mol_run.execution(execution_id)
            if record.status is not ExecutionStatus.QUEUED:
                raise ValueError(
                    f"attempt {record.id!r} of run {mol_run.id!r} is {record.status.value}, "
                    "not queued"
                )
        attempt_id = record.id
        local_exec_dir = run_dir / "executions" / attempt_id
        local_exec_dir.mkdir(parents=True, exist_ok=True)

        repo = ExecutionRepository(
            project.workspace.root,
            mol_run.run_dir,
            run_id=mol_run.id,
            project_id=project.id,
            fs=project.workspace.fs,
        )

        submitting = False
        cluster_id = self._cluster
        try:
            if target is not None:
                definition = target_definition(target)
                cluster_id = str(definition["id"])
                target = target.model_copy(update={"cluster_id": cluster_id})
            request = request_for(
                mol_run,
                target,
                record.based_on_execution_id,
                self._overrides,
                cluster_id=cluster_id,
            )
            repo.update_operational(attempt_id, executor={JOB_REQUEST: request.written()})
            if target is None:
                scheduler_name = self._scheduler
                target_run_dir_ = str(run_dir)
                target_exec_dir = str(local_exec_dir)
                project_root = local_exec_dir / JOBS.name
                project_root.mkdir(exist_ok=True)
            else:
                from .staging import StagingFiles, stage_in

                repo.update_operational(
                    attempt_id,
                    executor={
                        "backend": "molq",
                        "target": target.name,
                        "registry_id": target.registry_id,
                        "cluster_id": cluster_id,
                        "scratch_root": target.scratch_root,
                    },
                )
                remote_transport = cast(StagingFiles, to_filesystem(target))
                scheduler_name = str(definition["scheduler"])
                target_run_dir_ = target_run_dir(target, project.workspace, mol_run)
                repo.update_operational(attempt_id, executor={"remote_run_dir": target_run_dir_})
                target_exec_dir = f"{target_run_dir_}/executions/{attempt_id}"
                stage_in(remote_transport, mol_run, target, attempt_id, destination=target_run_dir_)
                project_root = f"{target_exec_dir}/{JOBS.name}"
                remote_transport.mkdir(project_root, parents=True, exist_ok=True)

            worker_argv = [
                request.python or sys.executable,
                "-m",
                "molab.cli",
                "execute",
                target_run_dir_,
                "--execution-id",
                attempt_id,
            ]
            env = dict(self._env)
            env[_EXECUTION_ENV] = attempt_id
            if request.preamble:
                worker_cmd = " ".join(shlex.quote(a) for a in worker_argv)
                script_text = "\n".join([*request.preamble, f"exec {worker_cmd}"])
                unit = ExecutionUnit.script("main", script_text, cwd=target_exec_dir, env=env)
            else:
                unit = ExecutionUnit.argv("main", worker_argv, cwd=target_exec_dir, env=env)
            spec = JobSpec(
                execution=Execution(units=(unit,), cwd=target_exec_dir, env=env),
                resources=job_resources(request),
                scheduling=job_scheduling(request, job_name, scheduler=scheduler_name),
            )
            from molab.workspace.connection import get_client

            # The attempt's jobs/ owns molq's files for this job (MOLQ_JOB_FILES).
            client = get_client(target.registry_id if target is not None else None)
            # Known before the job is: a submission confirmed later needs both.
            repo.update_operational(
                attempt_id, executor={"scheduler": scheduler_name, "cluster_name": cluster_id}
            )
            submitting = True
            job = confirm.submit_once(
                client,
                mol_run,
                attempt_id,
                cluster=cluster_id,
                spec=spec,
                project_root=str(project_root),
            )
        except BaseException as exc:
            if submitting and isinstance(exc, MolqError) and exc.outcome == "unknown":
                repo.update_operational(
                    attempt_id, executor={confirm.SUBMISSION_OUTCOME: "unknown"}
                )
            else:
                repo.seal(
                    attempt_id,
                    ExecutionStatus.FAILED,
                    error={"type": type(exc).__name__, "message": str(exc)},
                )
                confirm.forget(mol_run, attempt_id)
            raise

        _record_job(repo, mol_run, repo.get(attempt_id), dict(job.ref))
        self.submitted_runs.append(mol_run)


def _record_job(
    repo: ExecutionRepository, mol_run: Run, record: Execution, ref: dict[str, Any]
) -> None:
    """Record the job a submission made; a fast worker may have sealed the attempt already."""
    native_id = str(ref.get("native_id") or "")
    info = build_executor_info(
        scheduler=str(record.executor.get("scheduler") or ""),
        cluster_name=str(record.executor.get("cluster_name") or ""),
        job_id=encode_job_ref(ref),
        scheduler_job_id=native_id or None,
    )
    try:
        repo.update_operational(record.id, executor=info)
    except ValueError:
        current = repo.get(record.id)
        if current.sealed_at is None:
            raise
        print(
            f"molab: job {native_id or encode_job_ref(ref)} submitted for run {mol_run.id} "
            f"attempt {record.id}, which was already {current.status.value}; "
            "job id not recorded",
            file=sys.stderr,
        )
    confirm.forget(mol_run, record.id)


_NOTHING_SAID = frozenset({"RUNTIME_UNAVAILABLE", "REGISTRY_MISMATCH", "CONFLICT"})
"""molq failures that do not say whether an earlier submission made a job."""


def _confirm_submission(repo: ExecutionRepository, mol_run: Run, record: Execution) -> None:
    """Find the job of a submission whose answer was lost, or learn that there is none.

    One still in progress in another process is left to it.

    Raises:
        MolqError: molq still cannot say; the attempt stays QUEUED and is asked for again.
    """
    from molab.workspace.connection import get_client
    from molab.workspace.domain import ExecutionStatus

    if not confirm.submission_unconfirmed(record) and not confirm.abandoned(mol_run, record.id):
        return
    registry_id = record.executor.get("registry_id")
    client = get_client(registry_id if isinstance(registry_id, str) else None)
    try:
        ref = confirm.ask_again(client, mol_run, record.id)
    except MolqError as exc:
        if exc.outcome != "not_applied" or exc.kind in _NOTHING_SAID:
            raise
        repo.seal(
            record.id,
            ExecutionStatus.FAILED,
            error={"type": type(exc).__name__, "message": str(exc)},
        )
        confirm.forget(mol_run, record.id)
        return
    if ref is not None:
        _record_job(repo, mol_run, record, ref)


def job_ref(record: Execution) -> dict[str, str] | None:
    """The molq ``JobRef`` of an attempt submitted through molq, else ``None``.

    Raises:
        ValueError: The attempt records a job id that is not a ``JobRef``.
    """
    job_id = record.executor.get("job_id")
    if record.executor.get("backend") != "molq" or not isinstance(job_id, str) or not job_id:
        return None
    ref = decode_job_ref(job_id)
    if ref is None:
        raise ValueError("executor job_id is not a molq JobRef")
    return ref


def observe_jobs(refs: Sequence[dict[str, str]]) -> dict[str, dict[str, Any]]:
    """What the scheduler says of each job now, by encoded ref.

    One molq call per registry, however many jobs there are, so following
    fifty queued runs is one query of the queue and not fifty. An answer molq
    got within the last :data:`SNAPSHOT_MAX_AGE` seconds is used again.

    Raises:
        MolqError: molq could not be reached.
    """
    from molab.workspace.connection import get_client

    by_registry: dict[str, list[dict[str, str]]] = {}
    for ref in refs:
        by_registry.setdefault(ref["registry_id"], []).append(ref)
    seen: dict[str, dict[str, Any]] = {}
    for registry_id, group in by_registry.items():
        answer = (
            get_client(registry_id)
            .jobs(group)
            .status(consistency="bounded", max_age=SNAPSHOT_MAX_AGE)
        )
        for snapshot in answer.get("snapshots") or []:
            seen[encode_job_ref(snapshot["ref"])] = snapshot
    return seen


def waiting_reason(snapshot: Mapping[str, Any]) -> str | None:
    """The scheduler's own word for why a job waits or ended (``Resources``, ``TimeLimit``)."""
    reason = (snapshot.get("native_diagnostic") or {}).get("reason")
    return reason if isinstance(reason, str) and reason not in {"", "None"} else None


def _job_outcome(snapshot: Mapping[str, Any]) -> dict[str, object]:
    """What an ended job's record keeps: the scheduler forgets a job, the attempt does not."""
    kept = {
        key: snapshot.get(key)
        for key in (
            "state",
            "raw_state",
            "failure_reason",
            "exit_code",
            "submitted_at",
            "started_at",
            "ended_at",
            "partition",
            "account",
            "qos",
        )
    }
    return {
        key: value
        for key, value in {**kept, "reason": waiting_reason(snapshot)}.items()
        if value is not None and value != ""
    }


def reconcile_submission(
    mol_run: Run, execution_id: str, *, cancelled_away: bool = False, follow: bool = False
) -> ReconcileOutcome:
    """Check a QUEUED molq-submitted attempt against its job and seal it if it never started.

    Level-triggered: every call asks molq for the job's state now
    (:func:`observe_jobs`) instead of waiting for an event. Only a record that
    is QUEUED here is checked; one a local worker is RUNNING is left to the
    reaper. One process checks an attempt at a time: a second caller leaves
    the record to the first and returns it as it is.

    The stored ``job_id`` is a JSON ``JobRef``. While the job runs, its start
    is recorded once (``executor["job_started_at"]``) and, with *follow*, what
    a remote attempt has written so far comes home
    (:func:`~molab.plugins.submit_molq.staging.mirror`). Once it has ended,
    the scheduler's last word is kept (``executor["job_outcome"]``) and a
    remote attempt is staged out
    first; a record the worker did not seal is then sealed CANCELLED for a
    cancelled job and FAILED otherwise: ``SchedulerJobEndedBeforeStart`` when
    it is still QUEUED, ``SchedulerJobEnded`` when the worker had claimed it
    (the job hit its time limit, say). A remote record that cannot be read is
    left QUEUED. A molq ``succeeded`` snapshot still seals an unsealed
    attempt FAILED: the worker never finished the record. Once an ended job's
    attempt is home and sealed, molq's own files for the job (in the
    attempt's ``jobs/``, :data:`~molab.plugins.submit_molq.staging.MOLQ_JOB_FILES`)
    are removed; its stdout / stderr were kept as ``jobs/<job>.out`` / ``.err``.
    A remote attempt that succeeded also releases the run's staged namespace
    (:func:`~molab.plugins.submit_molq.staging.release_staged_run`); a failed
    one keeps it, since its bulk output stays only there.

    With *cancelled_away*, a remote attempt ``Run.cancel`` sealed before it came
    home takes the same path once its job has ended: its files come
    home, its job files go, its record stays. No status reader can tell it
    from one already home, so only ``molab runs reconcile`` asks for it.

    Idempotent. An expected failure — ``MolqError``, staging
    ``TransportError``, ``ValueError``, ``OSError``, ``KeyError`` — comes
    back as :attr:`ReconcileOutcome.error`. Anything else propagates.

    Args:
        mol_run: The run the attempt belongs to.
        execution_id: The attempt to check (``e01``).
        cancelled_away: Also bring home a sealed CANCELLED remote attempt.
        follow: Also mirror a running remote attempt's records and logs.

    Returns:
        The attempt's record after the check, and the failure, if any (for a
        *cancelled_away* attempt, a job that has not ended).

    Raises:
        KeyError: No attempt ``execution_id`` exists under *mol_run*.
    """
    from molab.workspace.domain import ExecutionStatus
    from molab.workspace.execution_repository import ExecutionRepository

    project = mol_run.experiment.project
    workspace = project.workspace
    repo = ExecutionRepository(
        workspace.root,
        mol_run.run_dir,
        run_id=mol_run.id,
        project_id=project.id,
        fs=workspace.fs,
    )
    record = repo.get(execution_id)
    executor = record.executor
    remote = isinstance(executor.get("target"), str)
    away = cancelled_away and remote and record.status is ExecutionStatus.CANCELLED
    if record.status is not ExecutionStatus.QUEUED and not away:
        return ReconcileOutcome(record=record)
    try:
        ref = job_ref(record)
        with file_lock(
            lock_path(workspace.fs, mol_run.run_dir, f"{execution_id}.reconcile.lock"),
            timeout=0,
            stale_after=RECONCILE_LOCK_STALE,
        ):
            if ref is not None:
                _check_job(mol_run, repo, record, ref, away=away, follow=follow)
            elif not away and executor.get("backend") == "molq":
                _confirm_submission(repo, mol_run, record)
    except FileLockTimeoutError:
        return ReconcileOutcome(
            record=record,
            error=(
                f"run {mol_run.id} attempt {execution_id} is being brought home by another process"
                if away
                else None
            ),
        )
    except (MolqError, ValueError, OSError, KeyError) as exc:
        return ReconcileOutcome(
            record=repo.get(execution_id),
            error=(
                f"could not reconcile run {mol_run.id} attempt {execution_id}: "
                f"{type(exc).__name__}: {exc}"
            ),
        )
    return ReconcileOutcome(record=repo.get(execution_id))


def _check_job(
    mol_run: Run,
    repo: ExecutionRepository,
    record: Execution,
    ref: dict[str, str],
    *,
    away: bool,
    follow: bool,
) -> None:
    """Act on what the scheduler says of one attempt's job now (:func:`reconcile_submission`).

    Every step can be repeated: a transfer that broke off (a dropped SSH
    session) leaves the record open, and the next check pulls again.
    """
    from molab.workspace import targets
    from molab.workspace.connection import get_client
    from molab.workspace.domain import ExecutionStatus

    from . import staging

    execution_id = record.id
    executor = record.executor
    target = staging.staged_target(executor)
    if target is not None and (
        target.cluster_id != ref["cluster_id"] or target.registry_id != ref["registry_id"]
    ):
        raise ValueError("Execution destination differs from its molq job reference")

    snapshot = observe_jobs([ref]).get(encode_job_ref(ref))
    if snapshot is None:
        raise MolqError("JOB_NOT_FOUND", f"job {ref['native_id']} returned no snapshot")
    state = str(snapshot.get("state") or "unknown")
    # molq ``absent`` (not listed, no accounting) ends a cancelled job only.
    forgotten = snapshot.get("source") == "absent" and (CANCEL_REQUESTED in executor or away)
    ended = bool(snapshot.get("terminal")) or state in _TERMINAL_STATES
    if not ended and not forgotten:
        failure = snapshot.get("error")
        if failure:
            raise MolqError(
                str(failure.get("kind") or "UNAVAILABLE"),
                str(failure.get("message") or "the scheduler did not answer"),
            )
        if snapshot.get("source") == "absent":
            raise MolqError(
                "JOB_NOT_FOUND", f"the scheduler does not list job {ref['native_id']} any more"
            )
        if away:
            raise ValueError(f"its job is still {state}; cancel it before bringing it home")
        if state == "running":
            _record_start(repo, record, snapshot)
            if follow and target is not None:
                files = cast(staging.StagingFiles, targets.to_filesystem(target))
                staging.mirror(files, mol_run, target, execution_id)
        return

    if forgotten:
        state = "cancelled"
    elif not record.sealed:
        repo.update_operational(execution_id, executor={JOB_OUTCOME: _job_outcome(snapshot)})
    kept = keep_scheduler_output(
        get_client(ref["registry_id"]).job(ref), mol_run, execution_id, ref
    )
    local_fs = mol_run.experiment.project.workspace.fs
    local_dir = str(mol_run.execution_dir(execution_id))
    if target is None:
        job_fs, attempt_dir = local_fs, local_dir
    else:
        job_fs = targets.to_filesystem(target)
        attempt_dir = (
            f"{staging.remote_run_dir(mol_run, target, execution_id)}/executions/{execution_id}"
        )
        if not staging.stage_out(
            cast(staging.StagingFiles, job_fs), mol_run, target, execution_id, job_files=not kept
        ):
            return
    if not kept:
        keep_job_files(local_fs, local_dir, ref)
    why = snapshot.get("failure_reason") or waiting_reason(snapshot)
    _seal_if_open(
        repo,
        execution_id,
        state,
        observed=(
            "the scheduler no longer knows the job after its cancel (not listed, no accounting)"
            if forgotten
            else f"scheduler reported {state}{f' ({why})' if why and why != state else ''}"
        ),
    )
    release_job_files(job_fs, f"{attempt_dir}/{JOBS.name}", mol_run, execution_id)
    if target is not None:  # the copy mirrored while the job ran
        release_job_files(local_fs, f"{local_dir}/{JOBS.name}", mol_run, execution_id)
    if target is not None and repo.get(execution_id).status is ExecutionStatus.SUCCEEDED:
        # Its files, values and assets are home: the namespace holds only copies.
        staging.release_staged_run(job_fs, mol_run, target, execution_id)


def _record_start(
    repo: ExecutionRepository, record: Execution, snapshot: Mapping[str, Any]
) -> None:
    """Note once that the job left the queue; the worker's own record is still on the target."""
    if JOB_STARTED in record.executor:
        return
    started = snapshot.get("started_at") or snapshot.get("observed_at")
    repo.update_operational(record.id, executor={JOB_STARTED: started})


def reconcile_latest(mol_run: Run, *, follow: bool = False) -> ReconcileOutcome | None:
    """Reconcile *mol_run*'s newest attempt when it is a QUEUED molq submission.

    A command that reads a run's status calls this first (``molab runs list``,
    the monitor), and the server's job watch calls it for every attempt a page
    has shown, so an attempt whose job ended elsewhere is staged out and
    sealed. *follow* also mirrors a running one (:func:`reconcile_submission`).

    Returns:
        ``None`` when the newest attempt is not a QUEUED molq submission;
        otherwise what :func:`reconcile_submission` found.
    """
    latest = queued_submission(mol_run)
    return None if latest is None else reconcile_submission(mol_run, latest.id, follow=follow)


def queued_submission(mol_run: Run) -> Execution | None:
    """*mol_run*'s newest attempt when it is a molq submission still QUEUED here."""
    from molab.workspace.domain import ExecutionStatus

    executions = mol_run.executions
    if not executions:
        return None
    latest = executions[-1]
    if latest.status is not ExecutionStatus.QUEUED or latest.executor.get("backend") != "molq":
        return None
    return latest


def _seal_if_open(
    repo: ExecutionRepository, execution_id: str, state: str, *, observed: str
) -> None:
    """Seal an attempt whose job has ended while its record is still open.

    Still QUEUED, the worker never claimed it (``SchedulerJobEndedBeforeStart``).
    Claimed and not sealed, the scheduler ended the job under the worker — a
    time limit, a cancel, a lost node (``SchedulerJobEnded``). *observed*
    says how the end was seen and leads the error message.
    """
    from molab.workspace.domain import ACTIVE_EXECUTION_STATUSES, ExecutionStatus

    current = repo.get(execution_id)
    if current.status not in ACTIVE_EXECUTION_STATUSES:
        return
    if current.status is ExecutionStatus.QUEUED:
        kind, when = "SchedulerJobEndedBeforeStart", "before the worker started"
    else:
        kind, when = "SchedulerJobEnded", f"while the worker was {current.status.value}"
    repo.seal(
        execution_id,
        ExecutionStatus.CANCELLED if state == "cancelled" else ExecutionStatus.FAILED,
        error={"type": kind, "message": f"{observed} {when}"},
    )
