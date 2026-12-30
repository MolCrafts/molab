"""Which runs need a person: display status, attention and supersession, derived on read.

Three answers about a run, each rebuilt from the files every time it is asked
(nothing here is stored):

* **display status** — the latest attempt's status, except that an attempt
  the reaper sealed ``failed`` because its owner stopped answering
  (``error.type == "ZombieRun"``) reads ``interrupted``: molab lost contact,
  the code may have been fine. One word, so a client never inspects error
  types.
* **attention** — a run whose display status is ``failed`` or ``interrupted``
  is ``open`` until someone resolves that exact attempt (``molab runs
  resolve``; the resolution lives in the experiment's record), then
  ``resolved``. A newer failed or interrupted attempt is open again. Any
  other run has no attention (``None``).
* **superseded by** — for a run that needs attention, the other run of the
  same experiment whose parameters are equal once the identifier keys
  (:data:`IDENTIFIER_PARAMETER_KEYS`: the scheduler job ids a run is named
  by) are ignored, whose latest attempt ``succeeded`` or ``stopped`` and was
  created after this run's failed one; the newest such attempt wins. The
  attempt, not the run record, is what is compared: a run recorded earlier
  and retried after the failure redid it. A rerun that superseded a run does
  not resolve it: resolving stays a person's act.
"""

from __future__ import annotations

from collections.abc import Iterable, Mapping, Sequence
from dataclasses import dataclass
from typing import TYPE_CHECKING, Literal

from .domain import Execution, ExecutionStatus
from .execution_fields import JOB_STARTED

if TYPE_CHECKING:
    from molab._typing import JSONValue

    from .experiment import Experiment
    from .models import RunResolution
    from .run import Run

__all__ = [
    "ATTENTION_STATUSES",
    "IDENTIFIER_PARAMETER_KEYS",
    "Attention",
    "RunState",
    "SupersededBy",
    "display_status",
    "execution_display_status",
    "execution_started_at",
    "run_state",
    "run_states",
]

#: Parameter keys that name a run rather than define it: the scheduler job
#: ids a hand-launched or adopted run carries (``job=6843335``,
#: ``jobs=6835190-6835191``). Two runs that differ only in these are the
#: same science run twice.
IDENTIFIER_PARAMETER_KEYS: frozenset[str] = frozenset({"job", "jobs"})

#: Display statuses that put a run in the attention set.
ATTENTION_STATUSES: frozenset[str] = frozenset({"failed", "interrupted"})

#: Latest-attempt statuses a superseding run may have: it finished.
_FINISHED: frozenset[ExecutionStatus] = frozenset(
    {ExecutionStatus.SUCCEEDED, ExecutionStatus.STOPPED}
)

#: ``error.type`` the reaper writes when it seals a dead owner's attempt.
_LOST_CONTACT = "ZombieRun"

Attention = Literal["open", "resolved"]


@dataclass(frozen=True, slots=True)
class SupersededBy:
    """The finished run that redid a run needing attention."""

    run_id: str
    job_label: str | None
    """The value of the superseding run's identifier key (``6853500``), if any."""
    status: str
    """Its latest attempt's display status: ``succeeded`` or ``stopped``."""


@dataclass(frozen=True, slots=True)
class RunState:
    """What a status reader adds to a run: one word, attention, supersession."""

    display_status: str
    attention: Attention | None = None
    resolution: RunResolution | None = None
    """The resolution that closed the latest attempt, when ``attention`` is ``resolved``."""
    superseded_by: SupersededBy | None = None


def execution_display_status(execution: Execution) -> str:
    """One attempt's status as a person reads it.

    A lost owner reads ``interrupted``. An attempt whose job has left the
    scheduler's queue reads ``running``, though its record here stays QUEUED
    until it comes home from its target.
    """
    if execution.status is ExecutionStatus.QUEUED and JOB_STARTED in execution.executor:
        return ExecutionStatus.RUNNING.value
    if (
        execution.status is ExecutionStatus.FAILED
        and (execution.error or {}).get("type") == _LOST_CONTACT
    ):
        return ExecutionStatus.INTERRUPTED.value
    return execution.status.value


def execution_started_at(execution: Execution) -> str | None:
    """When the attempt started (ISO 8601): the worker's word, else the scheduler's."""
    if execution.started_at is not None:
        return execution.started_at.isoformat()
    started = execution.executor.get(JOB_STARTED)
    return started if isinstance(started, str) else None


def display_status(executions: Sequence[Execution]) -> str:
    """A run's display status from its attempts (``pending`` when there is none)."""
    return execution_display_status(executions[-1]) if executions else "pending"


def _science(parameters: Mapping[str, JSONValue]) -> dict[str, JSONValue]:
    return {k: v for k, v in parameters.items() if k not in IDENTIFIER_PARAMETER_KEYS}


def _job_label(parameters: Mapping[str, JSONValue]) -> str | None:
    for key in sorted(IDENTIFIER_PARAMETER_KEYS):
        value = parameters.get(key)
        if isinstance(value, list):
            return ",".join(str(item) for item in value) or None
        if value is not None and value != "":
            return str(value)
    return None


def _state(
    run: Run,
    attempts: Sequence[Execution],
    siblings: Iterable[tuple[Run, Sequence[Execution]]],
    resolutions: Mapping[str, RunResolution],
) -> RunState:
    word = display_status(attempts)
    if word not in ATTENTION_STATUSES:
        return RunState(display_status=word)
    resolution = resolutions.get(run.id)
    closed = resolution is not None and resolution.execution_id == attempts[-1].id
    science = _science(run.parameters)
    newest: tuple[Run, Sequence[Execution]] | None = None
    failed_at = attempts[-1].created_at
    for other, other_attempts in siblings:
        if other.id == run.id or not other_attempts:
            continue
        rerun = other_attempts[-1]
        if rerun.status not in _FINISHED or rerun.created_at <= failed_at:
            continue
        if _science(other.parameters) != science:
            continue
        if newest is None or rerun.created_at > newest[1][-1].created_at:
            newest = (other, other_attempts)
    superseded = (
        None
        if newest is None
        else SupersededBy(
            run_id=newest[0].id,
            job_label=_job_label(newest[0].parameters),
            status=display_status(newest[1]),
        )
    )
    return RunState(
        display_status=word,
        attention="resolved" if closed else "open",
        resolution=resolution if closed else None,
        superseded_by=superseded,
    )


def run_states(experiment: Experiment, runs: Sequence[Run] | None = None) -> dict[str, RunState]:
    """The :class:`RunState` of every run of *experiment*, by run id.

    Each run's attempts are read once.

    Args:
        experiment: The experiment whose runs are judged together (a run is
            superseded only by a sibling).
        runs: All of its runs, when the caller already listed them; listed
            otherwise.
    """
    listed = list(runs) if runs is not None else experiment.list_runs()
    pairs = [(run, run.executions) for run in listed]
    resolutions = experiment.metadata.resolved_runs
    return {run.id: _state(run, mine, pairs, resolutions) for run, mine in pairs}


def run_state(run: Run, attempts: Sequence[Execution] | None = None) -> RunState:
    """One run's :class:`RunState`; its siblings are read only when it needs attention."""
    mine = list(attempts) if attempts is not None else run.executions
    if display_status(mine) not in ATTENTION_STATUSES:
        return RunState(display_status=display_status(mine))
    experiment = run.experiment
    siblings = experiment.list_runs()
    pairs = [(other, mine if other.id == run.id else other.executions) for other in siblings]
    return _state(run, mine, pairs, experiment.metadata.resolved_runs)
