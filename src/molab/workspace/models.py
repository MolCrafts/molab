"""Domain models for workspace entities.

This module is the single source of truth for workspace entity schemas.
The server, CLI, and Python API all derive from these models.
"""

from __future__ import annotations

from enum import StrEnum
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, field_serializer, model_validator

from molab._typing import JSONValue

from .job_request import JobRequest
from .timestamps import UtcDatetime, utc_now

# ── Shared value objects ────────────────────────────────────────────────────


class RunStatus(StrEnum):
    """Words a run's latest attempt can show, plus ``pending``.

    ``pending`` is the label when the run has no attempt yet. Every other
    value is an :class:`~molab.workspace.domain.ExecutionStatus`. The
    terminal and retryable sets live next to that enum; this list is not a
    second, shorter vocabulary.

    Lives here (the workspace schema source of truth) rather than in
    ``run.py`` so the run-lifecycle collaborators can import it without a
    circular ``run.py`` dependency.
    """

    PENDING = "pending"
    QUEUED = "queued"
    RUNNING = "running"
    FINALIZING = "finalizing"
    SUCCEEDED = "succeeded"
    FAILED = "failed"
    CANCELLED = "cancelled"
    INTERRUPTED = "interrupted"
    STOPPED = "stopped"


# A Run does not store a workflow. The workflow is the experiment's property
# (``ExperimentMetadata.workflow_entrypoint`` or ``workflow.ir.json``).

# ── Entity metadata ────────────────────────────────────────────────────────
#
# Design rules:
#   1. Every model is frozen.  Updates go through model_copy(update={...}).
#   2. Parents never store child lists.  ``list_projects()`` scans the
#      filesystem; directory presence is the only truth.
#   3. No ``updated_at``.  If you need "last modified", read the file mtime.
#      EXCEPTION: ``FolderMetadata`` (introduced by the
#      unify-folder-abstraction chain) carries an explicit ``updated_at``
#      because filesystem ``mtime`` is unreliable across rsync / git
#      checkout / cross-host copy and can't anchor the global folder
#      index. The deviation is scoped to ``FolderMetadata``; the entity
#      metadata above keeps the mtime-based design.


class FolderMetadata(BaseModel, frozen=True):
    """Lifecycle metadata for the unified ``Folder`` abstraction.

    Carries the minimum every folder needs regardless of business
    semantics: stable id (slugified ``name``), human-readable ``name``,
    dotted-ASCII ``kind`` for child filtering, and monotonic
    ``created_at``/``updated_at`` timestamps. The ``extra`` slot lets
    business subclasses
    stash custom fields without forking the schema.

    The ``updated_at`` field is a deliberate deviation from rule 3 above
    — see the comment block preceding this class for the rationale.
    """

    id: str
    name: str
    kind: str
    created_at: UtcDatetime = Field(default_factory=utc_now)
    updated_at: UtcDatetime = Field(default_factory=utc_now)
    extra: dict[str, JSONValue] = Field(default_factory=dict)


class ComputeTarget(BaseModel, frozen=True):
    """A semantic run destination referring to the molq-owned cluster."""

    model_config = ConfigDict(frozen=True, extra="forbid")
    name: str
    registry_id: str | None = None
    cluster_id: str | None = None
    scratch_root: str
    job: JobRequest = Field(default_factory=JobRequest)
    """What every job on this target asks for unless its submission says otherwise."""

    @field_serializer("job")
    def _written_options(self, job: JobRequest) -> dict[str, JSONValue]:
        return job.written()

    @model_validator(mode="after")
    def _validate_reference(self) -> ComputeTarget:
        if bool(self.registry_id) != bool(self.cluster_id):
            raise ValueError("registry_id and cluster_id must be supplied together")
        if not self.scratch_root:
            raise ValueError("scratch_root is required")
        return self

    @property
    def is_remote(self) -> bool:
        """Whether file access uses an explicitly registered molq destination."""
        return self.cluster_id is not None


class WorkspaceMetadata(BaseModel, frozen=True):
    """Top-level workspace.

    ``type`` is the OKF concept kind. It lives in the root ``index.md`` record.
    """

    model_config = ConfigDict(extra="forbid", frozen=True)

    id: str
    name: str
    type: str = "workspace.root"
    created_at: UtcDatetime = Field(default_factory=utc_now)
    targets: list[ComputeTarget] = Field(default_factory=list)
    data_remote: str | None = None
    """Where asset bytes too big for git are pushed and fetched (G14).

    An absolute local path or a molq destination ``cluster:/path``; a
    content-addressed store (:mod:`molab.workspace.data_store`). Kept in the
    record so a collaborator's clone knows where its bytes are.
    """


class ProjectMetadata(BaseModel, frozen=True):
    """Research project container.

    ``type`` lives in the project's ``index.md`` record.
    """

    model_config = ConfigDict(extra="forbid", frozen=True)

    id: str
    name: str
    type: str = "workspace.project"
    description: str = ""
    owner: str = ""
    tags: list[str] = Field(default_factory=list)
    config: dict[str, JSONValue] = Field(default_factory=dict)
    created_at: UtcDatetime = Field(default_factory=utc_now)


WorkflowKind = Literal["code", "document"]


class RunResolution(BaseModel, frozen=True):
    """Someone looked at a run's failed or interrupted attempt and closed it.

    A resolution names the exact attempt it closes: a newer failed or
    interrupted attempt of the same run is open again. Kept in the
    experiment's record (the run record is immutable intent).
    """

    model_config = ConfigDict(extra="forbid", frozen=True)

    execution_id: str
    resolved_at: UtcDatetime = Field(default_factory=utc_now)
    resolved_by: str


class ExperimentMetadata(BaseModel, frozen=True):
    """Repeatable experiment definition — a parameter-space container.

    An Experiment carries a concrete parameter dict (``parameter_space``)
    plus replica configuration (``n_replicas``, ``seeds``). Parameter
    combinations are expanded by the user at script level (e.g. via
    ``for p in GridSpace(...)``); each combination becomes a distinct
    Experiment. Replicas under a single Experiment share parameters but
    differ in random seed.

    The Experiment owns its workflow association: ``workflow_kind`` plus
    exactly one reference, either the ``workflow_entrypoint`` locator or
    the opaque IR in ``workflow.ir.json``.

    An unknown key is refused (a record an older molab wrote does not load,
    there is no version stamp: the shape is the format).
    """

    model_config = ConfigDict(extra="forbid", frozen=True)

    id: str
    name: str
    type: str = "workspace.experiment"
    description: str = ""
    tags: list[str] = Field(default_factory=list)
    created_at: UtcDatetime = Field(default_factory=utc_now)
    revision_id: str
    revision: int = 1
    revision_created_at: UtcDatetime = Field(default_factory=utc_now)
    definition_hash: str

    # Association record. ``None`` is unbound. The IR itself stays opaque.
    workflow_kind: WorkflowKind | None = None
    # THE workflow locator for every Run of this experiment: the
    # ``"<file>:<qualname>"`` coordinate a worker re-imports to rebuild the
    # graph. Written once by the cross-layer workflow-executor seam when a
    # workflow is bound (``Experiment.define`` / ``sweep`` / ``run(wf)``), so
    # a Run never carries its own copy — the workflow belongs to the
    # experiment, and duplicating it on every run is what let the CLI and the
    # HTTP API drift apart. ``None`` when the bound spec has no module-level
    # name to re-import (a promoted callable, a fixture).
    workflow_entrypoint: str | None = None
    parameter_space: dict[str, JSONValue] = Field(default_factory=dict)

    # Replica configuration
    n_replicas: int = 1
    seeds: list[int] | None = None

    # Default compute target for runs created under this experiment.
    # Validated against ``WorkspaceMetadata.targets`` at write time.
    default_target: str | None = None

    # Run id -> the resolution of that run's failed or interrupted attempt
    # (``molab runs resolve``). Not part of the definition: it is not hashed
    # and never stamps a revision. A run absent here, or whose latest attempt
    # is not the one named, needs attention.
    resolved_runs: dict[str, RunResolution] = Field(default_factory=dict)


class RunMetadata(BaseModel, frozen=True):
    """Logical definition of a Run.

    Attempt status, ownership, time, and error live only on
    ``executions/eNN/execution.json`` (:class:`Execution`). The workflow
    belongs to the experiment. An attempt's compiled digest lives on that
    Execution.
    """

    model_config = ConfigDict(extra="forbid", frozen=True)

    id: str
    type: str = "workspace.run"
    parameters: dict[str, JSONValue] = Field(default_factory=dict)
    created_at: UtcDatetime = Field(default_factory=utc_now)
    definition_hash: str
    experiment_revision_id: str
    inputs: tuple[str, ...] = ()

    # Intended compute target name (matches a ComputeTarget in the workspace
    # registry).  Captured at run-creation time so the UI can filter and the
    # actual submitter can pick the right SubmitHandler later.  Distinct from
    # the Execution's ``executor``, which is populated post-submit by molq.
    target: str | None = None
