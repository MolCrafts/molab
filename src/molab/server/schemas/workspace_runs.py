"""Workspace Run projection with physical Executions nested below intent.

This is deliberately not a flattened job model. A Run contributes immutable
scientific definition fields and an aggregate status summary; every scheduler,
runtime, timing, and terminal-status field belongs to an Execution row.
"""

from __future__ import annotations

from pydantic import Field

from molab._typing import JSONValue
from molab.server.activity import last_activity
from molab.workspace import Run
from molab.workspace.domain import ACTIVE_EXECUTION_STATUSES, Execution, RunStatusSummary
from molab.workspace.folder import WORKSPACE_EXPERIMENT_KIND, WORKSPACE_PROJECT_KIND
from molab.workspace.models import RunStatus
from molab.workspace.run_attention import (
    RunState,
    execution_display_status,
    execution_started_at,
    run_state,
)

from ._wire import ApiModel
from .responses import RunAttentionFields, RunStatusSummaryResponse, workspace_relative


class WorkspaceExecutionRow(ApiModel):
    """One physical attempt that realizes a logical Run."""

    executionId: str
    runId: str
    mode: str
    status: str
    displayStatus: RunStatus | None = None
    """The status a person reads (the reaper's lost owner reads ``interrupted``); always set."""
    createdAt: str
    startedAt: str | None = None
    finishedAt: str | None = None
    errorMessage: str | None = None
    outcomeReason: str | None = None
    """Why a stopped attempt stopped (finished, goal not met); null otherwise."""
    durationSeconds: float | None = None
    basedOnExecutionId: str | None = None
    schedulerJobId: str | None = None
    backend: str | None = None
    backendMetadata: dict[str, str] = Field(default_factory=dict)
    lastActivityAt: str | None = None
    """A live attempt's newest task event or metric record; null once sealed."""


class WorkspaceRunRow(RunAttentionFields):
    """Logical Run definition plus a derived summary of its Executions."""

    id: str
    """UUIDv7 — what other records cite."""

    name: str
    """What the run is called: its parameters. This is what a person reads."""

    path: str
    """Workspace-relative directory — the server's answer, never the client's
    guess: every segment is a name, not an id."""

    projectId: str
    projectName: str
    experimentId: str
    experimentName: str
    definitionHash: str
    experimentRevisionId: str
    inputs: list[str] = Field(default_factory=list)
    targetHint: str | None = None
    statusSummary: RunStatusSummaryResponse
    parameters: dict[str, JSONValue] = Field(default_factory=dict)
    createdAt: str
    executions: list[WorkspaceExecutionRow] = Field(default_factory=list)

    @classmethod
    def from_run(
        cls,
        run: Run,
        *,
        project_name: str,
        experiment_name: str,
        state: RunState | None = None,
    ) -> WorkspaceRunRow:
        # One read of the attempts serves both the rows and the counts (G9:
        # ``run.status_summary`` would list and parse them a second time).
        records = run.executions
        executions = [_build_execution_row(run, record) for record in records]
        summary = RunStatusSummary.from_executions(records)
        return cls(
            id=run.id,
            name=run.name,
            path=workspace_relative(run.scope_root_path(), run.resolve()),
            projectId=run.ancestor_id(WORKSPACE_PROJECT_KIND),
            projectName=project_name,
            experimentId=run.ancestor_id(WORKSPACE_EXPERIMENT_KIND),
            experimentName=experiment_name,
            definitionHash=run.metadata.definition_hash,
            experimentRevisionId=run.metadata.experiment_revision_id,
            inputs=list(run.metadata.inputs),
            targetHint=run.metadata.target,
            statusSummary=RunStatusSummaryResponse(
                total=summary.total,
                active=summary.active,
                notStarted=summary.not_started,
                byStatus=summary.by_status,
            ),
            parameters=dict(run.parameters),
            createdAt=run.metadata.created_at.isoformat(),
            executions=executions,
            **RunAttentionFields.values(state if state is not None else run_state(run, records)),
        )


def _string_metadata(values: dict[str, JSONValue]) -> dict[str, str]:
    """Expose small executor facets without moving them onto the Run."""
    metadata: dict[str, str] = {}
    for key, value in values.items():
        if isinstance(value, str):
            metadata[str(key)] = value
        elif isinstance(value, bool):
            metadata[str(key)] = str(value).lower()
        elif isinstance(value, int | float):
            metadata[str(key)] = str(value)
    return metadata


def _build_execution_row(run: Run, record: Execution) -> WorkspaceExecutionRow:
    started = record.started_at
    finished = record.finished_at
    duration: float | None = None
    if started is not None and finished is not None:
        duration = max(0.0, (finished - started).total_seconds())

    executor = _string_metadata(record.executor)
    scheduler_job_id = executor.get("scheduler_job_id") or executor.get("job_id")
    backend = executor.get("backend") or executor.get("kind")

    message = (record.error or {}).get("message")
    return WorkspaceExecutionRow(
        executionId=record.id,
        runId=run.id,
        mode=record.mode.value,
        status=record.status.value,
        displayStatus=execution_display_status(record),
        createdAt=record.created_at.isoformat(),
        startedAt=execution_started_at(record),
        finishedAt=finished.isoformat() if finished else None,
        errorMessage=message if isinstance(message, str) else None,
        outcomeReason=record.outcome_reason,
        durationSeconds=duration,
        basedOnExecutionId=record.based_on_execution_id,
        schedulerJobId=scheduler_job_id,
        backend=backend,
        backendMetadata=executor,
        lastActivityAt=last_activity(run, record),
    )


class WorkspaceRunsStats(ApiModel):
    """Execution aggregates for the complete (unpaginated) Run result set."""

    totalRuns: int = 0
    totalExecutions: int = 0
    activeExecutions: int = 0
    byStatus: dict[str, int] = Field(default_factory=dict)


class WorkspaceRunsResponse(ApiModel):
    runs: list[WorkspaceRunRow]
    stats: WorkspaceRunsStats
    total: int
    truncated: bool = False


def compute_workspace_runs_stats(rows: list[WorkspaceRunRow]) -> WorkspaceRunsStats:
    counts: dict[str, int] = {}
    for row in rows:
        for status, count in row.statusSummary.byStatus.items():
            counts[status] = counts.get(status, 0) + count
    return WorkspaceRunsStats(
        totalRuns=len(rows),
        totalExecutions=sum(row.statusSummary.total for row in rows),
        activeExecutions=sum(counts.get(status.value, 0) for status in ACTIVE_EXECUTION_STATUSES),
        byStatus=counts,
    )


__all__ = [
    "WorkspaceExecutionRow",
    "WorkspaceRunRow",
    "WorkspaceRunsResponse",
    "WorkspaceRunsStats",
    "compute_workspace_runs_stats",
]
