"""Molab v2 scientific, execution, and data domain records."""

from __future__ import annotations

from collections.abc import Sequence
from datetime import datetime
from enum import StrEnum
from pathlib import Path
from typing import Annotated, Final, Literal, Self

from pydantic import BaseModel, ConfigDict, Field, PrivateAttr, field_validator, model_validator

from molab._typing import JSONValue

from .history import AgentRef
from .refs import MolabRef
from .timestamps import as_utc as _as_utc


class ContentRef(BaseModel):
    """Location-independent identity and shape of stored bytes."""

    model_config = ConfigDict(frozen=True)

    digest: str
    size: int
    kind: Literal["file", "directory"] = "file"


class ExecutionMode(StrEnum):
    """How an attempt relates to the attempts of its run before it."""

    INITIAL = "initial"
    RERUN = "rerun"
    RESUME = "resume"
    REPRODUCE = "reproduce"


class ExecutionStatus(StrEnum):
    QUEUED = "queued"
    RUNNING = "running"
    FINALIZING = "finalizing"
    SUCCEEDED = "succeeded"
    FAILED = "failed"
    CANCELLED = "cancelled"
    INTERRUPTED = "interrupted"
    STOPPED = "stopped"
    """Finished without meeting its goal: a step limit or a stop rule ended it.

    Terminal and not a failure: nothing went wrong, the attempt simply did
    not converge. It is resumable like a failed attempt (a resume is a new
    derived attempt). Only a claimed attempt can stop (running/finalizing →
    stopped); ``Execution.outcome_reason`` says why.
    """


ACTIVE_EXECUTION_STATUSES = frozenset(
    {ExecutionStatus.QUEUED, ExecutionStatus.RUNNING, ExecutionStatus.FINALIZING}
)
TERMINAL_EXECUTION_STATUSES = frozenset(set(ExecutionStatus) - ACTIVE_EXECUTION_STATUSES)
#: Terminal outcomes that count as a failed attempt. ``succeeded`` and
#: ``stopped`` (finished, goal not met) are not failures.
FAILED_EXECUTION_STATUSES = frozenset(
    {ExecutionStatus.FAILED, ExecutionStatus.CANCELLED, ExecutionStatus.INTERRUPTED}
)


class RunStatusSummary(BaseModel):
    """Derived aggregate over all Executions realizing a Run."""

    model_config = ConfigDict(frozen=True)

    total: int
    active: int
    not_started: bool
    by_status: dict[str, int] = Field(default_factory=dict)

    @classmethod
    def from_executions(cls, executions: Sequence[Execution]) -> RunStatusSummary:
        counts: dict[str, int] = {}
        for execution in executions:
            key = execution.status.value
            counts[key] = counts.get(key, 0) + 1
        active = sum(counts.get(status.value, 0) for status in ACTIVE_EXECUTION_STATUSES)
        return cls(
            total=len(executions),
            active=active,
            not_started=not executions,
            by_status=counts,
        )


#: The ``EvidenceRef.kind`` of a file ``adopt`` moved into an attempt.
ADOPTED_EVIDENCE_KIND: Final = "adopted"


class EvidenceRef(BaseModel):
    """Integrity descriptor for execution evidence that is not an Artifact."""

    model_config = ConfigDict(frozen=True, extra="forbid")

    kind: str
    rel_path: str
    digest: str
    size: int


class InputPin(BaseModel):
    """Which bytes of one input asset an attempt started with.

    A run names its inputs by asset id, and an asset's bytes can be replaced
    in place under the same id. The pin is the asset's digest at the moment
    the attempt started, so a later replacement shows the attempt consumed
    other bytes than the asset now holds (``molab history status``).
    """

    model_config = ConfigDict(frozen=True, extra="forbid")

    asset_id: str
    digest: str


EvidenceState = Literal["intact", "late_output", "changed", "missing"]


class EvidenceCheck(BaseModel):
    """What one sealed evidence file looks like now, against its :class:`EvidenceRef`.

    The seal's digest covers the file's first ``size`` bytes, so integrity is
    a property of that prefix:

    * ``intact`` — the prefix matches and nothing follows it;
    * ``late_output`` — the prefix matches and ``late_bytes`` were appended
      after the seal (a body that printed on after a ``cancel`` or the reaper
      sealed its attempt, or a child inside its seal-check window); the
      sealed evidence is unchanged;
    * ``changed`` — the prefix no longer matches: the evidence was rewritten;
    * ``missing`` — the file is gone or shorter than the sealed prefix.
    """

    model_config = ConfigDict(frozen=True, extra="forbid")

    kind: str
    rel_path: str
    state: EvidenceState
    late_bytes: int = 0


class SourceFile(BaseModel):
    """One source file captured for an Execution, identified by its digest.

    A *digest* is a short fixed-length fingerprint computed from a file's
    bytes (here with the SHA-256 hash function): any change to the bytes
    changes it, so it identifies the content independently of where the file
    lives.

    Attributes:
        name: The file's name inside the captured source set (``wf.py``).
        sha256: The content digest of the file's bytes, prefixed with the
            algorithm name (``sha256:<hex>``).
    """

    model_config = ConfigDict(frozen=True, extra="forbid")

    name: str
    sha256: str


class SourceManifest(BaseModel):
    """The workflow source an Execution was created from.

    This is the value type of :attr:`Execution.source`, not a provenance
    sub-object: it records which files were captured and where they came from.
    It carries no directory key, because the directory the files are copied to
    is derived from the declared execution directories, not stored (the
    ``source/`` directory, declared by arch-own-02b, which also adds the
    capture that fills this manifest).

    Attributes:
        entrypoint: Basename of the entry script (``wf.py``).
        locator: Absolute path of the entry script at capture time. It records
            where the source came from and is never used as identity.
        files: The captured files with their digests.
        vcs_commit: The commit of the version-control system (VCS, e.g. git)
            the source was checked out at, if known.
        vcs_dirty: Whether the working tree had uncommitted changes, if known.
        captured_at: When the source was captured; a naive value (one with no
            time zone) is read as UTC.
    """

    model_config = ConfigDict(frozen=True, extra="forbid")

    entrypoint: str
    locator: str
    files: tuple[SourceFile, ...] = ()
    vcs_commit: str | None = None
    vcs_dirty: bool | None = None
    captured_at: datetime

    @field_validator("captured_at", mode="after")
    @classmethod
    def _utc(cls, value: datetime) -> datetime:
        return _as_utc(value)


class Execution(BaseModel):
    """One physical attempt at a Run — the whole of it, in one file.

    There is no second "sealed record" living somewhere else: sealing sets
    :attr:`sealed_at` (and the history commit that recorded it) and freezes
    the terminal fields in place. ``executions/e01/execution.json`` is the
    complete, authoritative account of attempt 1.
    """

    model_config = ConfigDict(frozen=True, extra="forbid")

    id: str
    seq: int
    run_id: str
    project_id: str
    mode: ExecutionMode
    status: ExecutionStatus = ExecutionStatus.QUEUED
    created_at: datetime
    started_at: datetime | None = None
    finished_at: datetime | None = None
    created_by: AgentRef
    based_on_execution_id: str | None = None
    executor: dict[str, JSONValue] = Field(default_factory=dict)
    environment: dict[str, JSONValue] = Field(default_factory=dict)
    bypass_cache: bool = False
    """Whether this attempt was created to ignore the workflow node cache.

    The workflow node cache stores each task's output under a key built from
    the task's code and inputs, so an unchanged task can reuse its earlier
    output instead of running again. ``True`` means this attempt recomputes
    every task. A creation-time fact: it is written when the record is
    created and never changed afterwards.
    """
    selected_tasks: tuple[str, ...] = ()
    """The tasks a partial ``rerun`` attempt re-executes; empty means every task.

    A creation-time fact (``molab run --rerun --task NAME``). A non-empty
    selection runs exactly these tasks with the inputs their predecessor
    recorded: every other completed task is seeded from that record and every
    task downstream of a selected one is skipped. Only valid with ``rerun``.
    """
    source: SourceManifest | None = None
    """The workflow source this attempt was created from, if it was captured.

    A creation-time fact. ``None`` on records that captured no source; no
    production creator captures one until arch-own-02b.
    """
    workflow_hash: str | None = None
    """Content hash of the compiled workflow this attempt ran, recorded at start.

    ``sha256:...`` over the task code and the edges. It changes when that
    graph changes. A start-time fact written by ``ExecutionRepository.start``;
    always ``None`` on a QUEUED record.
    """
    inputs: tuple[InputPin, ...] = ()
    """The digest of each of the run's input assets when this attempt started.

    A start-time fact written by ``ExecutionRepository.start``, in the order
    of the run's ``inputs``. An input that did not resolve to an asset is not
    pinned (the workflow then fails on it). Empty, and left out of
    ``execution.json``, when the run names no inputs and for an adopted
    attempt, which molab did not see start.
    """

    evidence: tuple[EvidenceRef, ...] = ()
    observed: bool = True
    """Whether molab ran this attempt itself.

    ``False`` for an attempt ``adopt`` recorded: the job ran outside molab,
    and the record holds what a person handed over, not what molab saw run.
    Only ``False`` is written to ``execution.json``, so a record of an
    attempt molab ran stays readable by a molab that predates the field. A
    record without the key is read as adopted when it holds adopted evidence
    or has the shape ``adopt`` writes: sealed, created at the moment it
    started, with no environment and no workflow. A creation-time fact.
    """
    declaration_diff: dict[str, JSONValue] = Field(default_factory=dict)
    error: dict[str, JSONValue] | None = None
    outcome_reason: str | None = None
    """Why a ``stopped`` attempt stopped, in one sentence (``ctx.mark_stopped``).

    A seal-time fact, set only together with ``status: stopped``; a failure's
    reason is ``error``. Left out of ``execution.json`` when ``None``.
    """
    sealed_at: datetime | None = None
    pruned_at: datetime | None = None
    """When bulk directories were last pruned from this sealed attempt (UTC).

    A *prune* deletes an attempt's reproducible bulk directories to free disk
    space and keeps this record. ``pruned_at`` is half of the post-seal prune
    stamp, the one field set written after ``sealed_at``. Only
    ``ExecutionRepository.mark_pruned`` writes it. ``None`` means the attempt
    was never pruned.
    """
    pruned_dirs: tuple[str, ...] = ()
    """Sorted names of the execution directories pruned so far (``("out", "work")``).

    The other half of the post-seal prune stamp. Every name is a directory
    declared prunable (``molab.workspace.execution_dirs.prunable_dirs``), so
    ``execution.json``, ``workflow.json`` and ``run.log`` are never among them.
    """

    @property
    def sealed(self) -> bool:
        return self.sealed_at is not None

    # Set by Run when it hands the record out. Absent on a bare load from disk.
    # Not part of the record: two attempts compare equal with or without it.
    _run: object | None = PrivateAttr(default=None)

    def __eq__(self, other: object) -> bool:
        if type(other) is not Execution:
            return NotImplemented
        return self.model_dump() == other.model_dump()

    def __hash__(self) -> int:
        return hash(self.model_dump_json())

    def execute(self, workflow: object, /) -> object:
        """Run *workflow* as this queued attempt.

        Starts the record and returns the workflow result. ``run.execute``
        allocates an attempt and then runs it the same way; a scheduler that
        already queued one calls this on ``run.execution(execution_id)``.

        Args:
            workflow: A compiled workflow, or one to compile.

        Returns:
            The workflow result. ``.outputs`` maps task name to output.

        Raises:
            RuntimeError: This record was not read from its Run, or the call
                is inside a running event loop (await :meth:`aexecute`).
        """
        run = self._run
        if run is None:
            raise RuntimeError(
                "execution.execute() needs the Run this attempt belongs to; "
                "read it with run.execution(id)"
            )
        from molab.workspace.run import require_run_executor

        return require_run_executor().execute(run, workflow, execution_id=self.id)  # ty: ignore[invalid-argument-type]

    async def aexecute(self, workflow: object, /) -> object:
        """Async variant of :meth:`execute` — same attempt, awaitable.

        Args:
            workflow: A compiled workflow, or one to compile.

        Returns:
            The workflow result. ``.outputs`` maps task name to output.

        Raises:
            RuntimeError: This record was not read from its Run.
        """
        run = self._run
        if run is None:
            raise RuntimeError(
                "execution.aexecute() needs the Run this attempt belongs to; "
                "read it with run.execution(id)"
            )
        from molab.workspace.run import require_run_executor

        return await require_run_executor().aexecute(run, workflow, execution_id=self.id)  # ty: ignore[invalid-argument-type]

    @field_validator(
        "created_at", "started_at", "finished_at", "sealed_at", "pruned_at", mode="after"
    )
    @classmethod
    def _utc(cls, value: datetime | None) -> datetime | None:
        return _as_utc(value)


class AssetScope(BaseModel):
    """Identifies which scope (workspace/project/experiment/run) owns an asset.

    ``ids`` is the chain of parent IDs ending with the leaf scope's own id.
    Empty for workspace scope.

    Examples::

        AssetScope(kind="workspace", ids=())
        AssetScope(kind="project", ids=("qm9",))
        AssetScope(kind="experiment", ids=("qm9", "baseline"))
    """

    model_config = ConfigDict(frozen=True)

    kind: Literal["workspace", "project", "experiment"]
    ids: tuple[str, ...] = ()

    @property
    def urn(self) -> str:
        """URN fragment: ``workspace`` or ``run/proj/exp/run-id``."""
        if not self.ids:
            return self.kind
        return f"{self.kind}/{'/'.join(self.ids)}"

    @property
    def scope_id(self) -> str:
        """Flat identifier used as catalog key.

        For workspace: the constant ``workspace``.  Otherwise the last
        segment of ``ids`` (the leaf scope's own id).
        """
        return self.ids[-1] if self.ids else "workspace"

    @property
    def project_id(self) -> str | None:
        """Owning project id, or ``None`` when ``kind`` is ``workspace``.

        Every other kind stores the project as the first id in the chain.
        """
        if self.kind == "workspace":
            return None
        return self.ids[0]


class ExecutionOrigin(BaseModel):
    """Bytes produced by one task of one attempt.

    Attributes:
        kind: Discriminator, always ``execution``.
        project_id: Project that owns the attempt.
        experiment_id: Experiment that owns the attempt.
        run_id: Run the attempt belongs to.
        execution_id: Attempt that produced the file.
        task: Task name, when the file was registered from a task.
    """

    model_config = ConfigDict(frozen=True, extra="forbid")

    kind: Literal["execution"] = "execution"
    project_id: str
    experiment_id: str
    run_id: str
    execution_id: str
    task: str | None = None


class ImportOrigin(BaseModel):
    """Bytes brought in from outside a run.

    Attributes:
        kind: Discriminator, always ``import``.
        uri: Where the bytes were copied from. Provenance only.
    """

    model_config = ConfigDict(frozen=True, extra="forbid")

    kind: Literal["import"] = "import"
    uri: str


class ExternalFile(BaseModel):
    """Stat snapshot of one linked file."""

    model_config = ConfigDict(frozen=True, extra="forbid")
    size: int = Field(ge=0)
    mtime_ns: int


class ExternalOrigin(BaseModel):
    """Absolute location and file stats keyed by relative path, or "." for a file."""

    model_config = ConfigDict(frozen=True, extra="forbid")
    kind: Literal["external"] = "external"
    location: str
    files: dict[str, ExternalFile]

    @field_validator("location")
    @classmethod
    def _absolute(cls, value: str) -> str:
        if not Path(value).is_absolute():
            raise ValueError(f"external location must be absolute: {value}")
        return value


AssetOrigin = Annotated[
    ExecutionOrigin | ImportOrigin | ExternalOrigin, Field(discriminator="kind")
]
"""Where an :class:`Asset`'s bytes came from."""


class Asset(BaseModel):
    """One registered file: one id, one content, one ``molab:asset/<id>`` ref.

    The record and any managed payload live under the owning scope's
    ``assets/`` directory. ``scope`` is not persisted. The directory is the
    owner, and the repository injects it on read. The same bytes registered
    again return this id. One asset per slot (its title, plus its run for an
    attempt's product): new bytes in the slot replace the old and keep the id.

    Attributes:
        id: Stable identity.
        scope: Owning scope. Excluded from serialization.
        title: Display label.
        content: Digest and size of the bytes.
        media_type: Optional media type.
        origin: Producing attempt, import or external location.
        file: Managed payload name, absent for external assets.
        created_at: When the asset was registered. A naive value is read as UTC.
        created_by: Who registered it.
        tags: Free-form string tags.
        replaced_at: When ``replace_bytes`` put bytes here that *origin* did
            not produce; ``None`` while the bytes are the origin's own. Written
            to ``asset.json`` only when set.
    """

    model_config = ConfigDict(frozen=True, extra="forbid")

    id: str
    scope: AssetScope = Field(exclude=True)
    title: str
    content: ContentRef
    media_type: str | None = None
    origin: AssetOrigin
    file: str | None = Field(default=None, min_length=1)
    created_at: datetime
    created_by: AgentRef
    tags: dict[str, str] = Field(default_factory=dict)
    replaced_at: datetime | None = None

    @model_validator(mode="after")
    def _storage(self) -> Self:
        if isinstance(self.origin, ExternalOrigin):
            if "file" in self.model_fields_set:
                raise ValueError("an external asset has no payload file")
            files = self.origin.files
            if (
                (self.content.kind == "file" and set(files) != {"."})
                or (self.content.kind == "directory" and "." in files)
                or sum(item.size for item in files.values()) != self.content.size
            ):
                raise ValueError("external file snapshot does not match content")
        elif self.file is None:
            raise ValueError("a managed asset requires a payload file")
        return self

    @property
    def project_id(self) -> str | None:
        """Project id derived from :attr:`scope`, or ``None`` at workspace scope."""
        return self.scope.project_id

    @property
    def ref(self) -> str:
        """``molab:asset/<id>``, composed by :mod:`molab.workspace.refs`."""
        return str(MolabRef(asset_id=self.id))

    @field_validator("created_at", "replaced_at", mode="after")
    @classmethod
    def _utc(cls, value: datetime | None) -> datetime | None:
        return _as_utc(value)


__all__ = [
    "ACTIVE_EXECUTION_STATUSES",
    "ADOPTED_EVIDENCE_KIND",
    "FAILED_EXECUTION_STATUSES",
    "TERMINAL_EXECUTION_STATUSES",
    "Asset",
    "AssetOrigin",
    "AssetScope",
    "ContentRef",
    "EvidenceCheck",
    "EvidenceRef",
    "EvidenceState",
    "Execution",
    "ExecutionMode",
    "ExecutionOrigin",
    "ExecutionStatus",
    "ExternalFile",
    "ExternalOrigin",
    "ImportOrigin",
    "InputPin",
    "RunStatusSummary",
    "SourceFile",
    "SourceManifest",
]
