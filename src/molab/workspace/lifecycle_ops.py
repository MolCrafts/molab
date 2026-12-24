"""Run-lifecycle operation cores shared by the CLI and the server.

Each op enforces the frozen verb law itself — a caller adds gating, never
semantics. ``molab runs cancel`` and ``POST …/executions/{id}/cancel`` both
call :func:`cancel_run`; ``molab runs delete`` calls :func:`delete_run`;
``molab runs resolve`` and ``POST|DELETE …/runs/{id}/resolve`` call
:func:`resolve_run`.

Schema v2: a :class:`Run` is immutable intent, so ``cancel`` intervenes on the
active physical :class:`~molab.workspace.domain.Execution` objects —
never on a scalar run status.
"""

from __future__ import annotations

from dataclasses import dataclass
from typing import TYPE_CHECKING

from mollog import get_logger

if TYPE_CHECKING:
    from collections.abc import Callable, Iterable

    from .domain import Asset, Execution
    from .experiment import Experiment
    from .history import AgentRef
    from .models import RunResolution
    from .run import Run

__all__ = [
    "CANCEL_REQUESTED",
    "DeletedRun",
    "cancel_run",
    "check_run_delete",
    "delete_run",
    "refuse_attempts_away",
    "resolve_run",
]

_logger = get_logger(__name__)

#: ``executor`` key on an attempt left open by a cancel the scheduler accepted.
#: Its reconcile reads it: a job the scheduler then no longer knows (not
#: listed, no accounting) ended by that cancel.
CANCEL_REQUESTED = "cancel_requested_at"


def cancel_run(
    run: Run,
    *,
    signal_executor: Callable[[Run], str | None] | None = None,
    allow_pending: bool = False,
    execution_id: str | None = None,
) -> str | None:
    """Cancel the actively-running Executions of *run* — the intervene verb.

    Called by ``molab runs cancel`` and by the server cancel route. Reaps
    first (every verb entry reaps — a stale active Execution with a dead
    owner flips to ``failed`` before the verb decides), then refuses anything
    outside the domain loudly: there is nothing to intervene on.

    Args:
        run: The run to cancel.
        signal_executor: Optional hook that signals the live executor
            (molq scheduler job / local worker pid) before the status flip.
            It returns ``None`` on success or a warning string (never raises
            for caller-actionable reasons). It must not seal the attempt;
            this function seals, except an attempt left to its stage-out
            (:func:`_seal_cancelled`). Workspace stays scheduler-agnostic;
            the shells inject the plugin hook.
        allow_pending: Also cancel a ``pending`` run — record a CANCELLED
            initial Execution so plain ``run`` never starts it (bulk-cancel
            CLI semantics). The default keeps the strict intervene domain:
            ``running`` only. Ignored when *execution_id* is set.
        execution_id: Cancel this attempt only. ``None`` cancels every active
            attempt of the run, which is the CLI's run-scoped cancel.

    Returns:
        ``None`` on a clean cancel, or the executor-signal warning (the
        workspace state is then flipped to ``cancelled`` regardless, so the
        recorded state always reflects the user's intent).

    Raises:
        KeyError: *execution_id* names no attempt of this run.
        ValueError: The run has no active Execution after reaping, or
            *execution_id* is not active. The message names the actual status
            and the verb that owns it (``resume`` / ``rerun`` for
            failed/cancelled; nothing for succeeded; plain ``run`` for pending
            unless ``allow_pending``).
    """
    from .domain import ACTIVE_EXECUTION_STATUSES
    from .history import AgentRef
    from .run_reaper import reap_zombie_run

    reap_zombie_run(run)
    if execution_id is not None:
        state = run.execution(execution_id)
        if state.status not in ACTIVE_EXECUTION_STATUSES:
            raise ValueError(
                f"execution {execution_id!r} of run {run.id} is {state.status.value!r}, not running"
            )
        warning = signal_executor(run) if signal_executor is not None else None
        _seal_cancelled(run, state, signalled=warning is None)
        return warning

    active = [state for state in run.executions if state.status in ACTIVE_EXECUTION_STATUSES]
    if not active:
        status = run.status_label
        if status == "pending" and allow_pending:
            state = run._create_execution(
                created_by=AgentRef(id="operator", type="person", name="operator")
            )
            run.cancel(state.id)
            return None
        owner = {
            "pending": "it has not started — `molab run` owns pending runs",
            "failed": "it already stopped — resume/rerun own failed runs",
            "cancelled": "it is already cancelled — resume/rerun own cancelled runs",
            "interrupted": "it is already interrupted — resume owns interrupted runs",
            "stopped": "it already stopped short of its goal — resume continues it",
            "succeeded": "it finished — read its results instead",
        }.get(status, "only a running run can be cancelled")
        raise ValueError(f"run {run.id} is {status!r}, not running; {owner}")

    warning = signal_executor(run) if signal_executor is not None else None
    for state in active:
        _seal_cancelled(run, state, signalled=warning is None)
    return warning


def _seal_cancelled(run: Run, state: Execution, *, signalled: bool) -> None:
    """Seal *state* CANCELLED, unless its job was signalled on a compute target.

    An attempt dispatched to a compute target (``executor["target"]``) is a
    local copy of the record its worker writes there. It is sealed where it
    comes home: the reconcile every status reader runs stages the attempt out
    once the scheduler reports the job ended, merges the worker's record and
    seals it CANCELLED, so a cancelled attempt's records, logs and job files
    take the path of every other ended job. A local seal now would make that
    merge a no-op and leave the attempt on the target. The open record says
    the cancel was accepted (:data:`CANCEL_REQUESTED`), so a job the scheduler
    then forgets is still sealed CANCELLED. When the signal failed nothing
    will end the job, and the local seal records the user's intent.
    """
    from .timestamps import utc_now

    if signalled and state.executor.get("target") is not None:
        run._execution_repository().update_operational(
            state.id, executor={CANCEL_REQUESTED: utc_now().isoformat()}
        )
        return
    run.cancel(state.id)


def refuse_attempts_away(runs: Iterable[Run]) -> None:
    """Refuse to delete *runs* while one of their attempts is still away.

    The one delete rule, for a run and for the experiment or project that
    holds it: an attempt dispatched to a compute target and still open here
    has not come home (its job is running, or ended and not yet reconciled).
    A caller that can bring it home (the reconcile every status read runs)
    does so first.

    Raises:
        AttemptNotHomeError: An attempt of one of *runs* is still away.
    """
    from .domain import ACTIVE_EXECUTION_STATUSES
    from .errors import AttemptNotHomeError

    for run in runs:
        for state in run.executions:
            target = state.executor.get("target")
            if target is not None and state.status in ACTIVE_EXECUTION_STATUSES:
                raise AttemptNotHomeError(
                    f"run {run.id} is not deleted: attempt {state.id} is not home from "
                    f"compute target {target!r} yet ({state.status.value}). It comes home "
                    "once its job has ended (any status read brings it); delete it then."
                )


@dataclass(frozen=True)
class DeletedRun:
    """What :func:`delete_run` removed."""

    run_id: str
    name: str
    """The run's directory name."""
    path: str
    """The removed run directory."""
    assets: tuple[str, ...] = ()
    """The removed asset slot directories (``assets/<run>--<title>/``)."""


def check_run_delete(run: Run, *, with_assets: bool = False) -> tuple[tuple[str, Asset], ...]:
    """Refuse a delete of *run* that would lose something; return the products that go with it.

    Each product is ``(slot directory, asset)``.

    Reaps first, like every verb. An active attempt (queued, running,
    finalizing) is refused: cancel it first. So is an attempt still away
    on a compute target. A run that registered products is refused unless
    *with_assets*: those products are what a citation names.

    Raises:
        RunDeleteRefusedError: An attempt is active, or the run has products
            and *with_assets* is false.
        AttemptNotHomeError: An attempt is still away on a compute target.
    """
    from .domain import ACTIVE_EXECUTION_STATUSES
    from .errors import RunDeleteRefusedError
    from .run_reaper import reap_zombie_run

    reap_zombie_run(run)
    states = run.executions
    active = tuple(state.id for state in states if state.status in ACTIVE_EXECUTION_STATUSES)
    if active:
        raise RunDeleteRefusedError(
            f"run {run._name} has an active attempt ({', '.join(active)}); "
            f"cancel it first: molab runs cancel {run.id}",
            active=active,
        )
    refuse_attempts_away([run])
    products = tuple(run.experiment.assets.run_products(run.id))
    if products and not with_assets:
        raise RunDeleteRefusedError(
            f"run {run._name} registered {len(products)} asset(s); "
            "delete them with it (--with-assets) or keep the run",
            assets=tuple(slot for slot, _asset in products),
        )
    return products


def delete_run(
    run: Run,
    *,
    with_assets: bool = False,
    agent: AgentRef | None = None,
    reason: str = "",
) -> DeletedRun:
    """Remove *run*: its directory, its products (with *with_assets*) and its catalog row.

    The run directory carries everything molab keeps of the run (its
    record, every attempt, its values and its node cache under
    ``.molab/``), so removing it removes them. The run's products, its
    asset slots in the experiment, go only with *with_assets*. The catalog
    rows that listed the run are refreshed, and the removal is one
    ``RunDeleted`` history commit.

    Args:
        run: The run to delete.
        with_assets: Also delete the assets the run registered.
        agent: Who deletes it; the system by default.
        reason: The commit summary's note (``adopt failed``).

    Returns:
        What was removed.

    Raises:
        RunDeleteRefusedError: See :func:`check_run_delete`; nothing is removed.
        AttemptNotHomeError: See :func:`check_run_delete`; nothing is removed.
    """
    from .history import SYSTEM_AGENT
    from .scientific_repository import ScientificRepository

    products = check_run_delete(run, with_assets=with_assets)
    experiment = run.experiment
    name = run._name
    run_dir = str(run.resolve())
    slots = tuple(
        removed
        for _slot, asset in products
        if (removed := experiment.assets.remove(asset.id)) is not None
    )
    experiment.remove_folder(name, cls=type(run))
    _refresh_catalogs(experiment)
    summary = name if not reason else f"{name} ({reason})"
    ScientificRepository(
        experiment.asset_host().resolve(), fs=experiment._disk()
    ).record_run_deleted(
        run.id,
        experiment_id=experiment.id,
        name=name,
        paths=(run_dir, *slots),
        agent=agent or SYSTEM_AGENT,
        summary=summary,
    )
    return DeletedRun(run_id=run.id, name=name, path=run_dir, assets=slots)


def _refresh_catalogs(experiment: Experiment) -> None:
    """Drop a removed run from the catalogs that list it, where they exist.

    The experiment's ``runs.jsonl`` has the run's row and its project's
    ``experiments.jsonl`` its counts; refreshing the project refreshes the
    experiment. A catalog is a cache, so a failure is logged, never raised.
    """
    from .catalog import catalog_path, refresh_catalog
    from .errors import WorkspaceFormatError

    fs = experiment._disk()
    project = experiment.project
    for directory, level in (
        (str(project.resolve()), "workspace.project"),
        (str(experiment.resolve()), "workspace.experiment"),
    ):
        if not fs.exists(catalog_path(directory, level)):
            continue
        try:
            refresh_catalog(fs, directory)
        except (OSError, ValueError, WorkspaceFormatError) as exc:
            _logger.warning(f"catalog {directory} not refreshed: {exc}")
        return


def resolve_run(run: Run, *, agent: AgentRef, undo: bool = False) -> RunResolution | None:
    """Mark the run's failed or interrupted latest attempt resolved, or (*undo*) open again.

    The resolution names that exact attempt and lives in the experiment's
    record (``resolved_runs``); a newer failed or interrupted attempt is open
    again without anyone undoing anything. Resolving keeps the run's status:
    it only takes the run out of the attention set. One ``RunResolved`` /
    ``RunReopened`` history commit.

    Args:
        run: The run.
        agent: Who resolves it (``resolved_by`` is its name).
        undo: Drop the resolution instead.

    Returns:
        The resolution (the one already there when the attempt was resolved
        before); ``None`` for *undo*.

    Raises:
        ValueError: Nothing to do — the latest attempt is not failed or
            interrupted, or (*undo*) the run holds no resolution of it.
    """
    from .models import RunResolution
    from .run_attention import ATTENTION_STATUSES, display_status
    from .scientific_repository import ScientificRepository

    attempts = run.executions
    word = display_status(attempts)
    if word not in ATTENTION_STATUSES:
        raise ValueError(
            f"run {run.id} is {word!r}; only a failed or interrupted run needs resolving"
        )
    latest = attempts[-1].id
    experiment = run.experiment
    current = experiment.metadata.resolved_runs.get(run.id)
    if undo:
        if current is None or current.execution_id != latest:
            raise ValueError(f"run {run.id} {latest} is not resolved")
        experiment.set_run_resolution(run.id, None)
        resolution = None
    elif current is not None and current.execution_id == latest:
        return current  # already resolved: nothing to write, nothing to commit
    else:
        resolution = RunResolution(execution_id=latest, resolved_by=agent.name or agent.id)
        experiment.set_run_resolution(run.id, resolution)
    ScientificRepository(
        experiment.asset_host().resolve(), fs=experiment._disk()
    ).record_run_resolution(
        run.id,
        experiment_id=experiment.id,
        execution_id=latest,
        resolved=not undo,
        path=experiment._disk().join(str(experiment.resolve()), "index.md"),
        agent=agent,
        summary=f"{run.name} {latest}",
    )
    return resolution
