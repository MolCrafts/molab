"""API schema of the scheduler job behind one attempt."""

from __future__ import annotations

from collections.abc import Mapping
from typing import Any

from pydantic import Field

from molab.plugins.submit_molq.submit import waiting_reason

from ._wire import ApiModel


class ExecutionJobResponse(ApiModel):
    """What the scheduler says of an attempt's job: now while it is open, else at its end."""

    state: str = Field(description="queued, running, succeeded, failed, cancelled, …")
    raw_state: str | None = Field(default=None, description="The scheduler's own state word")
    reason: str | None = Field(default=None, description="Why the job waits or ended")
    failure_reason: str | None = Field(
        default=None, description="out_of_memory, timeout, node_failure, preempted, …"
    )
    exit_code: int | None = None
    submitted_at: str | None = None
    started_at: str | None = None
    ended_at: str | None = None
    estimated_start_at: str | None = None
    partition: str | None = None
    account: str | None = None
    qos: str | None = None
    error: str | None = Field(
        default=None, description="Why the scheduler could not be asked; the state is then unknown"
    )

    @classmethod
    def from_snapshot(cls, snapshot: Mapping[str, Any]) -> ExecutionJobResponse:
        """From a molq snapshot, or from the outcome an attempt's record keeps."""
        failure = snapshot.get("error")
        known = {name: snapshot[name] for name in cls.model_fields if name in snapshot}
        return cls.model_validate(
            {
                **known,
                "reason": snapshot.get("reason") or waiting_reason(snapshot),
                "error": failure.get("message") if isinstance(failure, Mapping) else None,
            }
        )
