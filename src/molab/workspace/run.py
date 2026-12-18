"""Logical Run identity and its physical Execution factory.

A :class:`Run` is immutable scientific intent. :class:`ExecutionContext`
owns one real attempt and all mutable/runtime state beneath it.
"""

from __future__ import annotations

import contextlib
import json
from collections.abc import Generator, Mapping, Sequence
from datetime import datetime
from os import PathLike, environ
from pathlib import Path  # local-FS path for RunContext (LLM/worker-local I/O)
from typing import TYPE_CHECKING, Protocol, cast

from mollog import get_logger

from molab._typing import (
    JSONValue,
    TaskOutput,
)
from molab.ids import compute_definition_hash, generate_uuid7
from molab.path import Path as MolabPath
from molab.profile import ProfileConfig

from .base import (
    _load_metadata,
    _reconstruct,
    _record_payload,
)
from .entity_record import read_record
from .errors import RunExistsError, RunNotFoundError
from .folder import WORKSPACE_EXPERIMENT_KIND, WORKSPACE_RUN_KIND, Folder, register_entity_class
from .fs import PathArg
from .fs_local import LocalFS
from .models import FolderMetadata, RunMetadata, RunStatus
from .naming import RUN_CONTAINER, VALUE_CONTAINER, run_slug

if TYPE_CHECKING:
    from .domain import Asset
    from .experiment import Experiment

from .domain import (
    ACTIVE_EXECUTION_STATUSES,
    FAILED_EXECUTION_STATUSES,
    TERMINAL_EXECUTION_STATUSES,
    EvidenceCheck,
    Execution,
    ExecutionMode,
    ExecutionStatus,
    InputPin,
    RunStatusSummary,
)
from .execution_context import RunContext
from .execution_dirs import JOBS, OUT, SOURCE
from .execution_environment import _PROFILE_KEYS, _creation_environment, _system_agent
from .execution_fields import _START_TIME_KEYS
from .execution_repository import ExecutionRepository
from .history import AgentRef
from .source_snapshot import SourceCaptureError, copy_sources, source_manifest

_logger = get_logger(__name__)

__all__ = [
    "RETRYABLE_STATUSES",
    "TERMINAL_STATUSES",
    "Run",
    "RunContext",
    "RunWorkflowExecutor",
    "set_run_executor",
]

#: Statuses ``resume`` may open another attempt from: every failed outcome,
#: plus ``stopped`` (finished without meeting its goal; continuing it is a
#: resume). Built from the execution enum so ``interrupted`` is not a third
#: outcome that the exported set forgets. ``pending`` is not an execution
#: status: it is the label of a run that has no attempt yet, and plain
#: ``run`` owns it.
RETRYABLE_STATUSES: frozenset[str] = frozenset(
    status.value for status in (*FAILED_EXECUTION_STATUSES, ExecutionStatus.STOPPED)
)

#: Statuses of a finished attempt. A run whose latest attempt is one of
#: these has a ``finished_at``. ``queued`` and ``finalizing`` are not here.
TERMINAL_STATUSES: frozenset[str] = frozenset(
    status.value for status in TERMINAL_EXECUTION_STATUSES
)


def _submission_executor(executor: dict[str, JSONValue] | None) -> dict[str, JSONValue]:
    """Keep the submitting DSH session on this attempt, including queue submissions."""
    facts = dict(executor or {})
    session = environ.get("DSH_SESSION_ID")
    if session:
        facts["dsh_session_id"] = session
    return facts


# ── Cross-layer run-execution seam ──────────────────────────────────────────
#
# Workspace MUST NOT import the workflow layer (hard layer-DAG invariant), yet
# ``run.execute(workflow)`` should read fluently and ``run.get_result`` must
# reach node outputs whose journal only the workflow layer parses. Same
# inversion pattern as ``experiment.set_workflow_executor``: the composition
# root ``molab/__init__`` registers a lazy proxy at ``import molab`` time, and
# ``molab.workflow`` is only loaded on the proxy's first call. The workflow
# layer may also register its own implementation directly (replacing the
# proxy; the behaviour is identical).


class RunWorkflowExecutor(Protocol):
    """One-step tracked execution of a workflow against a :class:`Run`.

    The implementation is whatever ``molab.workflow.execute.workspace_run_executor()``
    returns, registered via :func:`set_run_executor`. ``workflow`` is opaque
    to workspace (a ``CompiledWorkflow`` / ``Workflow``, or ``None`` to
    resolve the experiment's bound workflow); the return value is an opaque
    ``molab.workflow.WorkflowResult``.

    **``_LazyRunExecutor`` in ``molab/__init__.py`` mirrors this Protocol
    member by member (the signatures and keywords of ``execute`` /
    ``aexecute`` / ``read_outputs``); changing any member here must change
    that proxy too.** The proxy is bound through the annotation
    ``_RUN_EXECUTOR: RunWorkflowExecutor``, so ``ty check src/`` checks it
    structurally, and ``tests/test_init.py`` compares the signatures.
    """

    def execute(
        self,
        run: Run,
        workflow: object | None,
        *,
        resume: bool = False,
        rerun: bool = False,
        fresh: bool = False,
        execution_id: str | None = None,
        resume_from: Run | None = None,
        only: Sequence[str] = (),
        executor: str | None = None,
        max_workers: int | None = None,
    ) -> object: ...

    async def aexecute(
        self,
        run: Run,
        workflow: object | None,
        *,
        resume: bool = False,
        rerun: bool = False,
        fresh: bool = False,
        execution_id: str | None = None,
        resume_from: Run | None = None,
        only: Sequence[str] = (),
        executor: str | None = None,
        max_workers: int | None = None,
    ) -> object: ...

    def read_outputs(self, run: Run, execution_id: str) -> dict[str, TaskOutput]:
        """Return the outputs of the attempt's completed workflow nodes.

        The node journal's schema belongs to the workflow layer; workspace
        never parses it. Dropping lossy records is the implementation's job.

        Args:
            run: The run the attempt belongs to.
            execution_id: The attempt id (``e01``).

        Returns:
            ``{task_name: output}``; empty when the attempt recorded none.
        """
        ...


_run_executor: RunWorkflowExecutor | None = None


def set_run_executor(executor: RunWorkflowExecutor) -> None:
    """Register the implementation backing :meth:`Run.execute` and friends.

    The composition root ``molab/__init__`` registers a lazy proxy at
    ``import molab`` time, which loads ``molab.workflow`` on its first call.
    The workflow layer may also register its own implementation directly
    (replacing the proxy; the behaviour is identical).

    Args:
        executor: The seam implementation.
    """
    global _run_executor
    _run_executor = executor


def require_run_executor() -> RunWorkflowExecutor:
    """Return the registered executor, or fail fast.

    Returns:
        The registered seam implementation.

    Raises:
        RuntimeError: Nothing is registered — never a silent fallback.
    """
    if _run_executor is None:
        raise RuntimeError(
            "no run executor registered — `molab/__init__` registers one lazily; "
            "something replaced it with nothing"
        )
    return _run_executor


# ── Run ─────────────────────────────────────────────────────────────────────


def compute_run_definition_hash(
    *,
    experiment_revision_id: str | None,
    parameters: Mapping[str, object] | None,
    input_asset_ids: tuple[str, ...] = (),
    config_hash: str | None = None,
) -> str:
    """The ONE definition-hash for a Run — every seeding path calls this.

    A Run's reproducibility identity is *what varies between the runs of one
    experiment*: the experiment revision it belongs to, its parameter cell,
    and its declared inputs. Nothing else.

    ``workflow_snapshot`` is pinned to ``None`` on purpose. A run's workflow
    is its **experiment's** property — reached through
    ``experiment_revision_id`` — and a workflow snapshot carries a *locator*
    (``entrypoint`` / ``source`` are file paths), so folding it in would
    violate "identity is never the path": moving the defining script would
    silently change what a run *is*. The key stays in the digest input so
    hashes computed before this rule remain stable.

    ``parameters`` is typed loosely on purpose: a sweep cell is a
    ``Params`` (``Mapping[str, Any]``) and the JSON-value contract is enforced
    where it belongs — at the ``RunMetadata`` model boundary. Restating it
    here would be a promise nothing checks.

    Before this function existed there were three call sites with two
    different digest shapes (``Run.__init__`` omitted ``input_asset_ids``),
    and the server folded a synthesized snapshot in while ``Experiment.define``
    did not — so the same experiment + params got a different identity
    depending on whether a script or the HTTP API created it.

    ``config_hash`` is the profile configuration's content hash. It folds
    into the digest **only when given**: with ``None`` the ``"config_hash"``
    key is absent from the digest input, so the input is byte-identical to
    the one hashed before the key existed and every existing
    ``definition_hash`` stays stable. Two runs of the same parameters under
    different profiles are therefore two runs.

    Args:
        experiment_revision_id: The owning experiment revision.
        parameters: The run's parameter cell.
        input_asset_ids: Declared input asset ids.
        config_hash: Profile configuration hash, or ``None`` for none.

    Returns:
        The ``"sha256:…"`` definition hash.
    """
    definition: dict[str, object] = {
        "experiment_revision_id": experiment_revision_id,
        "parameters": dict(parameters or {}),
        "workflow_snapshot": None,
        "input_asset_ids": tuple(input_asset_ids),
    }
    if config_hash is not None:
        definition["config_hash"] = config_hash
    return compute_definition_hash(definition)


def _non_empty(directory: Path) -> bool:
    """Whether *directory* exists and holds at least one entry (a cache hit leaves it empty)."""
    return directory.is_dir() and any(directory.iterdir())


@register_entity_class
class Run(Folder):
    """Single execution instance within an experiment.

    Inherits :class:`Folder` (sub-spec 02): ``kind`` is
    :data:`WORKSPACE_RUN_KIND`, ``parent`` is the owning
    :class:`Experiment`. The directory name is the run's parameters
    (a digest of ``definition_hash`` when there are none) — see
    :meth:`child_dir`.

    Example::

        run = experiment.add_run(params={"lr": 0.001})
        with run.start() as ctx:
            result = my_workflow(ctx)
            ctx.set_result("output", result)
    """

    _exists_error_cls = RunExistsError
    _not_found_error_cls = RunNotFoundError
    _entity_kind = WORKSPACE_RUN_KIND

    def __init__(
        self,
        *,
        parent: Experiment | None = None,
        name: str | None = None,
        kind: str = WORKSPACE_RUN_KIND,
        experiment: Experiment | None = None,
        parameters: dict[str, JSONValue] | None = None,
        id: str | None = None,
        target: str | None = None,
        definition_hash: str | None = None,
        experiment_revision_id: str | None = None,
        inputs: tuple[str, ...] = (),
        _entity_metadata: RunMetadata | None = None,
    ) -> None:
        resolved_parent = parent if parent is not None else experiment
        if resolved_parent is None:
            raise ValueError("Run: parent (or experiment) is required")
        # ``name`` (Folder convention) is the Run's *directory*: its parameters.
        # Identity is the UUIDv7 in ``id`` and never leaks into the path.
        meta = (
            _entity_metadata
            if _entity_metadata is not None
            else RunMetadata(
                id=id or generate_uuid7(),
                parameters=parameters or {},
                target=target,
                definition_hash=definition_hash
                or compute_run_definition_hash(
                    experiment_revision_id=experiment_revision_id,
                    parameters=parameters,
                    input_asset_ids=inputs,
                ),
                experiment_revision_id=experiment_revision_id
                or resolved_parent.metadata.revision_id,
                inputs=inputs,
            )
        )

        self._parent = resolved_parent
        self._name = name or run_slug(meta.parameters, fallback=meta.definition_hash)
        self._kind = kind
        self._root_path = None
        # Disk is resolved via the parent chain (:meth:`Folder._disk`).
        self._metadata = FolderMetadata(
            id=meta.id,
            name=name or run_slug(meta.parameters, fallback=meta.definition_hash),
            kind=kind,
            created_at=meta.created_at,
            updated_at=meta.created_at,
        )
        self._children_cache = {}

        # Entity-specific state
        self._entity_metadata: RunMetadata = meta

    # ── Folder hooks ─────────────────────────────────────────────────────

    def resolve(self) -> MolabPath:
        if self._parent is None:
            if self._root_path is None:
                raise RuntimeError("Run is unmounted")
            return MolabPath(self._root_path)
        return MolabPath(
            self._disk().join(self.experiment.experiment_dir, RUN_CONTAINER, self._name)
        )

    @classmethod
    def child_dir(cls, parent: Folder, derived_id: str) -> MolabPath:
        """Folder hook — runs live under ``runs/<params>/``."""
        # resolve() not path() — pure layout math must not mkdir on remote.
        return MolabPath(parent._disk().join(parent.resolve(), RUN_CONTAINER, derived_id))

    @classmethod
    def from_disk(cls, child_dir: PathArg, parent: Folder) -> Run:
        """Load the ``index.md`` record and rebuild entity state. See Folder.from_disk hook docs."""
        return cls.from_record(child_dir, parent, cls._require_record(child_dir, parent))

    @classmethod
    def from_record(
        cls, child_dir: PathArg, parent: Folder, canonical: Mapping[str, JSONValue]
    ) -> Run:
        """Rebuild a Run from the canonical zone its caller already read (one read per run)."""
        meta = _load_metadata(RunMetadata, canonical, where=child_dir)
        # Runs have no separate human name — ``RunMetadata`` only carries ``id``.
        folder_meta = FolderMetadata(
            id=meta.id,
            name=meta.id,
            kind=WORKSPACE_RUN_KIND,
            created_at=meta.created_at,
            updated_at=meta.created_at,
        )
        attrs = cls.base_from_disk_attrs(
            parent, folder_meta, slug=parent._disk().basename(child_dir)
        ) | {
            "_entity_metadata": meta,
        }
        return _reconstruct(cls, attrs)

    def children(self, kind: str | None = None) -> list[Folder]:  # noqa: ARG002
        """Run has no entity children — executions live under ``executions/``
        but are not Folder-tracked (sub-spec 03 may revisit)."""
        return []

    # ── Properties ──────────────────────────────────────────────────────

    @property
    def experiment(self) -> Experiment:
        """The owning :class:`Experiment` (alias for :attr:`Folder.parent`)."""
        if self._parent is None:  # pragma: no cover — Run always has a parent
            raise RuntimeError("Run has no parent experiment")
        return cast("Experiment", self._parent)

    @property
    def metadata(self) -> RunMetadata:  # type: ignore[override]
        return self._entity_metadata

    @metadata.setter
    def metadata(self, value: RunMetadata) -> None:
        self._entity_metadata = value

    @property
    def id(self) -> str:
        return self._entity_metadata.id

    @property
    def parameters(self) -> dict[str, JSONValue]:
        return self._entity_metadata.parameters

    @property
    def created_at(self) -> datetime:
        return self._entity_metadata.created_at

    @property
    def inputs(self) -> tuple[str, ...]:
        """Asset ids this run declares as inputs."""
        return self._entity_metadata.inputs

    def input_pins(self) -> tuple[InputPin, ...]:
        """The current digest of each input asset, in ``inputs`` order.

        What an attempt records as it starts (``Execution.inputs``). An id
        that names no asset is left out: the workflow fails on it with its
        own error, and nothing here guesses.
        """
        if not self.inputs:
            return ()
        from .asset_repository import asset_by_id, check_external

        workspace = self.experiment.project.workspace
        pins: list[InputPin] = []
        for asset_id in self.inputs:
            asset = asset_by_id(workspace, asset_id)
            if asset is not None:
                check_external(asset, workspace.fs)
                pins.append(InputPin(asset_id=asset_id, digest=asset.content.digest))
        return tuple(pins)

    @property
    def target(self) -> str | None:
        return self._entity_metadata.target

    @property
    def status(self) -> str:
        """Deprecated scalar spelling; use :attr:`status_summary`."""
        raise AttributeError(
            "Run has no scalar status in schema v2; use run.status_summary or "
            "inspect run.executions"
        )

    @property
    def status_summary(self) -> RunStatusSummary:
        """Derived counts across every Execution realizing this Run."""
        return self._execution_repository().summary()

    @property
    def status_label(self) -> str:
        """The latest attempt's status, as the one word a person reads.

        A Run has no scalar status (that is :attr:`status`, which raises on
        purpose). This label is the status of the most recent Execution —
        the state the run is in *now* — derived on every read, never stored.
        ``queued`` and ``finalizing`` are reported as themselves.

        History is not folded in: an earlier failed attempt followed by a
        successful one reads ``succeeded``. Ask :attr:`has_failures` whether
        any attempt ever failed.

        Returns:
            The latest Execution's ``status.value``, or ``"pending"`` when
            the run has no Execution at all.
        """
        executions = self.executions
        if executions:
            return executions[-1].status.value
        return RunStatus.PENDING.value

    @property
    def has_failures(self) -> bool:
        """Whether any attempt of this run ended without succeeding.

        Returns:
            True when at least one Execution is ``failed``, ``cancelled`` or
            ``interrupted``, regardless of what later attempts did.
        """
        return any(item.status in FAILED_EXECUTION_STATUSES for item in self.executions)

    @property
    def is_retryable(self) -> bool:
        """Whether resume/rerun may open a new attempt.

        A live Execution (queued/running/finalizing) must not get a concurrent
        sibling. Otherwise any attempt whose status is in
        :data:`RETRYABLE_STATUSES` (a failed outcome, or ``stopped``) makes
        the run retryable.
        """
        if self.status_summary.active != 0:
            return False
        return any(item.status.value in RETRYABLE_STATUSES for item in self.executions)

    @property
    def executions(self) -> list[Execution]:
        """Every physical Execution, ordered by creation time."""
        return [self._bound(item) for item in self._execution_repository().list()]

    @property
    def finished_at(self) -> datetime | None:
        """When the latest attempt ended — the timestamp beside :attr:`status_label`.

        Returns:
            The newest Execution's ``finished_at``; ``None`` when there is no
            attempt yet or the newest one is still active.
        """
        executions = self.executions
        if not executions or executions[-1].status in ACTIVE_EXECUTION_STATUSES:
            return None
        return executions[-1].finished_at

    @property
    def execution_id(self) -> str | None:
        """Id of the newest still-active attempt, if any."""
        active = [item for item in self.executions if item.status in ACTIVE_EXECUTION_STATUSES]
        return active[-1].id if active else None

    @property
    def run_dir(self) -> Path:
        """Alias of :attr:`Folder.path` — the run directory as ``pathlib.Path``."""
        return self.path

    def produced_assets(self, execution_id: str | None = None) -> list[Asset]:
        """The assets one attempt of this run registered: *execution_id*, else the latest.

        Attempt ids are run-local, so a sibling run's ``e01`` is not this
        run's. A run with no attempt has produced nothing.

        Raises:
            ValueError: *execution_id* names no attempt of this run.
        """
        from .asset_repository import assets_produced_by

        attempts = [item.id for item in self.executions]
        if execution_id is None:
            if not attempts:
                return []
            execution_id = attempts[-1]
        elif execution_id not in attempts:
            raise ValueError(f"run {self.id} has no execution {execution_id!r}")
        workspace = self.experiment.project.workspace
        return assets_produced_by(workspace, execution_id, run_id=self.id)

    def results(self, execution_id: str) -> dict[str, TaskOutput]:
        """Return the driver-side results one attempt recorded.

        These are the values ``ctx.set_result`` persisted as the asset titled
        ``results`` produced by that attempt. Every call reads the bytes
        again and returns a fresh copy. An unknown attempt, or one that
        registered no such asset, is an empty mapping.

        Args:
            execution_id: The attempt id (``e01``).

        Returns:
            A fresh ``{key: value}`` dict.

        Raises:
            ValueError: The attempt registered more than one ``results``
                asset, or its bytes are unreadable, not valid JSON, or not
                an object.
        """
        from .asset_repository import assets_produced_by
        from .domain import ExecutionOrigin

        try:
            self.execution(execution_id)
        except KeyError:
            return {}
        workspace = self.experiment.project.workspace
        produced = [
            asset
            for asset in assets_produced_by(workspace, execution_id, run_id=self.id)
            if asset.title == "results"
            and isinstance(asset.origin, ExecutionOrigin)
            and asset.origin.run_id == self.id
        ]
        if not produced:
            return {}
        if len(produced) > 1:
            listed = ", ".join(asset.id for asset in produced)
            raise ValueError(
                f"Execution {execution_id!r} registered more than one results asset: {listed}"
            )
        asset = produced[0]
        try:
            path = workspace.assets_at(asset.scope).payload_path(asset.id)
            parsed = json.loads(workspace.fs.read_text(path))
        except (OSError, ValueError) as exc:
            raise ValueError(
                f"results asset {asset.id} of Execution {execution_id!r} is unreadable: {exc}"
            ) from exc
        if not isinstance(parsed, dict):
            raise ValueError(
                f"results asset {asset.id} of Execution {execution_id!r} is not an object"
            )
        return dict(parsed)

    def get_result(self, key: str, *, execution_id: str) -> TaskOutput:
        """Read a result value for *key* from one attempt.

        Resolution order:

        1. The attempt's driver-side results (:meth:`results`) — the
           Execution's result Artifact. A present key always wins, even
           with a ``None`` value.
        2. Otherwise the output of the completed workflow node named *key*,
           asked of the run-executor seam. The workflow layer owns the node
           journal and its lossy policy: a node whose output could not be
           persisted faithfully is not returned.

        Args:
            key: The result key or workflow node name.
            execution_id: The attempt id (``e01``).

        Returns:
            The value, or ``None`` when neither source has *key*.

        Raises:
            ValueError: The attempt's result Artifact is unreadable or not
                an object (see :meth:`results`).
        """
        results = self.results(execution_id)
        if key in results:
            return results[key]
        return require_run_executor().read_outputs(self, execution_id).get(key)

    # ── Persistence ─────────────────────────────────────────────────────

    def materialize(self) -> None:
        d = self.run_dir
        self._disk().mkdir(d, parents=True, exist_ok=True)
        self.save()
        from .scaffold import sync_level_scaffold
        from .scientific_repository import ScientificRepository

        sync_level_scaffold(self)  # before the commit, so it carries the guide
        ScientificRepository(self.asset_host().resolve(), fs=self._disk()).record_run(
            self._definition_record(),
            experiment_id=self.ancestor_id(WORKSPACE_EXPERIMENT_KIND),
            path=self.run_dir,
        )

    def _move_target_id(self, new_name: str | None) -> str:
        """A Run keeps its UUID id across a move; it has no human name to change."""
        del new_name
        return self._name

    def _sync_entity_identity(self) -> None:
        # A Run's id is immutable and it has no separate human name, so a move
        # changes nothing about its persisted identity.
        return None

    def save(self) -> None:
        with self._metadata_lock():
            self._write_run_record()

    def persist_driver_context(self, context: dict[str, object]) -> None:
        """Reject the removed Run-level runtime state channel.

        Results and workflow runtime state belong to a selected Execution.
        Keeping this method as a loud tombstone prevents an older caller from
        silently putting mutable history back into the run record.
        """
        del context
        raise RuntimeError(
            "Run-level driver context was removed in schema v2; write through "
            "ExecutionContext.set_result()"
        )

    @classmethod
    def load(cls, run_dir: PathArg) -> Run:
        """Load a :class:`Run` from its on-disk directory.

        The directory name is the run's parameters; identity is the ``id``
        in its ``index.md`` record. Renaming the directory still loads the
        same run.

        Args:
            run_dir: Path to the run directory (holds the run's ``index.md``).

        Returns:
            Reconstructed :class:`Run` bound to its parent experiment.

        Raises:
            FileNotFoundError: No workspace root above *run_dir*, or no run
                record in it.
            WorkspaceFormatError: *run_dir* holds a record file an older molab wrote.
            RunNotFoundError: No experiment in that workspace owns this run,
                or the loaded run's directory is not *run_dir*.
        """
        from .workspace import Workspace

        run_path = Path(str(run_dir)).resolve()
        root = Workspace.enclosing_root(run_path)
        if root is None:
            raise FileNotFoundError(f"no workspace root above {run_path}")
        record = read_record(LocalFS(), str(run_path))
        if record is None or record.type != WORKSPACE_RUN_KIND:
            raise FileNotFoundError(f"no run record in {run_path}")
        meta = _load_metadata(RunMetadata, record.canonical, where=run_path)
        ws = Workspace.load(root)
        for project in ws.list_projects():
            for experiment in project.list_experiments():
                experiment_dir = Path(str(experiment.experiment_dir)).resolve()
                if not run_path.is_relative_to(experiment_dir):
                    continue
                try:
                    run = experiment.get_run(meta.id)
                except RunNotFoundError:
                    continue
                if Path(str(run.run_dir)).resolve() != run_path:
                    raise RunNotFoundError(meta.id)
                return run
        raise RunNotFoundError(meta.id)

    # ── Execution ───────────────────────────────────────────────────────

    def start(
        self,
        profile_config: ProfileConfig | None = None,
        *,
        execution_id: str | None = None,
        mode: ExecutionMode = ExecutionMode.INITIAL,
        predecessor: str | None = None,
        bypass_cache: bool = False,
        workflow_hash: str | None = None,
    ) -> RunContext:
        """Return a context manager for executing this run.

        The returned :class:`RunContext` supports both ``with`` and
        ``async with`` — choose whichever matches the caller's body.
        For the no-arg case, ``Run`` itself is also a context manager
        (sugar that calls ``self.start()`` internally); see
        :meth:`__enter__` / :meth:`__aenter__`.

        Args:
            profile_config: The active molcfg profile. When omitted, an
                ``initial`` attempt runs with an empty (defaults-only)
                :class:`ProfileConfig` and any other mode inherits its
                predecessor's recorded config; either way ``ctx.config`` is
                the config the record holds.
            execution_id: Start a pre-allocated attempt — a QUEUED record
                already queued for this attempt (a scheduler needs the
                per-attempt directory ahead of worker startup). Raises
                ``ValueError`` when the record does
                not exist, is not QUEUED, or when ``mode``,
                ``predecessor`` or
                ``bypass_cache`` is passed with it. ``profile_config`` may be
                omitted (the recorded config runs) or equal the recorded one;
                a different one raises ``ValueError``.
            mode: How a newly created attempt relates to earlier ones.
            predecessor: The predecessor of a newly created attempt.
            bypass_cache: Record that a newly created attempt ignores the
                workflow node cache — the per-task result store that lets an
                unchanged task reuse its earlier output instead of running
                again. Read back as ``ctx.bypass_cache``.
            workflow_hash: An opaque digest of the workflow this attempt
                runs (``sha256:...``), recorded by the start transition before
                any task runs. A start-time fact, so unlike the creation
                arguments it may be passed with ``execution_id``.

        Returns:
            An un-entered :class:`RunContext`; entering it creates (without
            ``execution_id``) and starts the attempt.
        """
        return RunContext(
            self,
            profile_config=profile_config,
            execution_id=execution_id,
            mode=mode,
            predecessor=predecessor,
            bypass_cache=bypass_cache,
            workflow_hash=workflow_hash,
        )

    def create_execution(
        self,
        *,
        mode: ExecutionMode = ExecutionMode.INITIAL,
        based_on_execution_id: str | None = None,
        bypass_cache: bool = False,
        profile_config: ProfileConfig | None = None,
        environment: dict[str, JSONValue] | None = None,
        executor: dict[str, JSONValue] | None = None,
        created_by: AgentRef | None = None,
        selected_tasks: Sequence[str] = (),
    ) -> Execution:
        """Record a new QUEUED attempt carrying its creation-time facts only.

        A scheduler queues an attempt before its worker starts. A *profile*
        is the named configuration the run executes under (a
        :class:`ProfileConfig`). The record's ``environment`` always holds
        ``profile`` / ``config`` / ``config_hash``, built from
        *profile_config* (``config_hash`` is ``None`` for an empty, unnamed
        profile); the caller's *environment* is merged in beside them.
        Start-time facts are added later, once, by whoever starts the attempt.

        Mode rules live in ``ExecutionRepository.create``: a non-initial mode
        defaults its predecessor to the latest attempt, and no attempt is
        created while one is active.
        ``reproduce`` always records ``bypass_cache``.

        Args:
            mode: How this attempt relates to earlier ones.
            based_on_execution_id: The predecessor, when *mode* needs one.
            bypass_cache: Whether the attempt ignores the workflow node cache.
                Recorded once and never changed.
            profile_config: The active profile. ``None`` means empty and
                unnamed for ``initial``; for any other mode it means the
                predecessor's recorded profile is copied. An explicit profile,
                even an empty one, is never replaced.
            environment: Extra creation-time environment facts. Naming
                ``profile``, ``config``, ``config_hash``, or a start-time key
                is refused.
            executor: Creation-time executor facts (backend, target).
                Start-time keys are refused.
            created_by: Who creates the attempt; defaults to this process.
            selected_tasks: The tasks a partial ``rerun`` re-executes; empty
                means every task. Only valid with ``rerun``.

        Returns:
            The QUEUED record as written.

        Raises:
            ValueError: *environment* names a profile key, *environment* or
                *executor* names a start-time key, *mode* and the predecessor
                or the predecessor disagree, or an attempt is active.
            KeyError: The named predecessor does not exist.
            FileNotFoundError: The bound entrypoint file is missing; no record
                is created.
            SourceCaptureError: A source file cannot be read, or the copy
                failed or did not match the manifest.
        """
        return self._create_execution(
            mode=mode,
            predecessor=based_on_execution_id,
            bypass_cache=bypass_cache,
            profile_config=profile_config,
            environment=environment,
            executor=executor,
            created_by=created_by,
            selected_tasks=selected_tasks,
        )

    def adopt_execution(
        self,
        *,
        status: ExecutionStatus | str = ExecutionStatus.SUCCEEDED,
        started_at: datetime,
        finished_at: datetime,
        products: Mapping[str, PathArg | Sequence[PathArg]] | None = None,
        jobs: Sequence[PathArg] = (),
        log: PathArg | None = None,
        source: Sequence[PathArg] = (),
        mode: ExecutionMode = ExecutionMode.INITIAL,
        based_on_execution_id: str | None = None,
        executor: dict[str, JSONValue] | None = None,
        environment: dict[str, JSONValue] | None = None,
        error: dict[str, JSONValue] | None = None,
        outcome_reason: str | None = None,
        created_by: AgentRef | None = None,
        digest: bool = True,
        tracked: PathArg | None = None,
    ) -> Execution:
        """Record a finished attempt that ran outside molab, moving its bytes in.

        For a job that already ran — a scheduler chain, a hand-launched
        script — before its run was part of a workspace. Its products, job
        files and log are moved into the next ``eNN`` (renamed on one
        filesystem; copied and then removed from another one, such as
        ``/tmp``). Its source files are copied, so a working script stays
        where it is:

        - ``products={"nve": "old/out"}`` — a directory becomes
          ``out/nve/``; a file, or each item of a sequence, lands inside
          ``out/nve/`` under its own name.
        - ``jobs`` — scheduler stdout/stderr and submit scripts, flat in
          ``jobs/``.
        - ``log`` — the attempt's own log, as ``run.log``.
        - ``source`` — the script(s) the job ran, copied flat into
          ``source/``, so an adopted attempt still points at its code and
          the originals stay in place.
        - ``tracked`` — a ``molab.track()`` offline directory (D94): its
          ``stdout.log`` / ``stderr.log`` land at the attempt root, each
          ``*.mlp.jsonl`` lands beside them as evidence, and each staged
          file is registered as an asset produced by this attempt. The rest
          of the directory stays where it is. Its ``track.json`` times are
          only read by ``molab runs adopt --from``; here *started_at* /
          *finished_at* are always the caller's.

        The record is written once, sealed, with the real start and finish
        times; with *digest* each moved path's content digest is in its
        evidence. A refused adoption moves everything back and writes nothing.

        Args:
            status: How the attempt ended (terminal).
            started_at: When the attempt started.
            finished_at: When it ended.
            products: Task name -> what that task wrote.
            jobs: Scheduler evidence files.
            log: The attempt's log file.
            source: Source files the job ran (copied into ``source/``).
            mode: How this attempt relates to earlier ones (``create``'s rules).
            based_on_execution_id: The predecessor, when *mode* needs one.
            executor: Executor facts, e.g. ``{"scheduler": "slurm", "job_ids": [...]}``.
            environment: Environment facts.
            error: The failure, for a failed attempt.
            outcome_reason: Why a ``stopped`` attempt stopped (only with
                ``status="stopped"``).
            created_by: Who adopts it; defaults to this process.
            digest: Whether to hash every moved path into the record.
            tracked: A ``molab.track()`` offline directory to fold in.

        Returns:
            The sealed record.

        Raises:
            ValueError: *status* is not terminal, the mode rules refuse, or
                *tracked* has a malformed manifest line.
            FileExistsError: Two sources land on the same destination.
            FileNotFoundError: A source does not exist.
        """
        moves: list[tuple[PathArg, str]] = []
        for task, value in (products or {}).items():
            if not task or "/" in task or task in {".", ".."}:
                raise ValueError(f"not a task name: {task!r}")
            if isinstance(value, (str, PathLike)) and Path(str(value)).is_dir():
                moves.append((str(value), f"{OUT.name}/{task}"))
                continue
            items = [value] if isinstance(value, (str, PathLike)) else list(value)
            moves.extend((str(item), f"{OUT.name}/{task}/{Path(str(item)).name}") for item in items)
        moves.extend((item, f"{JOBS.name}/{Path(item).name}") for item in jobs)
        if log is not None:
            moves.append((log, "run.log"))
        copies = [(item, f"{SOURCE.name}/{Path(str(item)).name}") for item in source]
        from .domain import ExecutionOrigin
        from .execution_fields import STDIO_FILES
        from .tracking_staging import read_tracked

        staged: list[tuple[str, str, str | None, dict[str, str]]] = []
        if tracked is not None:
            layout = read_tracked(tracked)
            moves.extend((str(path), STDIO_FILES[stream]) for stream, path in layout.stdio.items())
            moves.extend((str(path), path.name) for path in layout.metrics)
            staged.extend(
                (str(layout.root / entry.staged), entry.name, entry.media_type, dict(entry.tags))
                for entry in layout.staged
            )
        agent = created_by or _system_agent()
        state = self._execution_repository().adopt(
            status=ExecutionStatus(status),
            created_by=agent,
            started_at=started_at,
            finished_at=finished_at,
            moves=moves,
            copies=copies,
            mode=mode,
            based_on_execution_id=based_on_execution_id,
            executor=_submission_executor(executor),
            environment=environment,
            error=error,
            outcome_reason=outcome_reason,
            digest=digest,
        )
        if staged:
            origin = ExecutionOrigin(
                project_id=self.experiment.project.id,
                experiment_id=self.experiment.id,
                run_id=self.id,
                execution_id=state.id,
                task=None,
            )
            for source, title, media_type, tags in staged:
                self.experiment.assets.register(
                    source,
                    title=title,
                    created_by=agent,
                    origin=origin,
                    media_type=media_type,
                    tags=tags,
                )
                Path(source).unlink(missing_ok=True)
        return self._bound(state)

    def _create_execution(
        self,
        *,
        mode: ExecutionMode = ExecutionMode.INITIAL,
        predecessor: str | None = None,
        bypass_cache: bool = False,
        profile_config: ProfileConfig | None = None,
        environment: dict[str, JSONValue] | None = None,
        executor: dict[str, JSONValue] | None = None,
        created_by: AgentRef | None = None,
        selected_tasks: Sequence[str] = (),
    ) -> Execution:
        """Record a new QUEUED attempt carrying its creation-time facts only.

        Internal. ``run.execute`` and ``run.start`` allocate through here.
        A scheduler queues an attempt before its worker starts. A *profile*
        is the named configuration the run
        executes under (a :class:`ProfileConfig`). The record's
        ``environment`` always holds the three profile keys ``profile`` (its
        name) / ``config`` (its contents) / ``config_hash`` (a digest of it)
        built from *profile_config* (``config_hash`` is ``None`` for an
        empty, unnamed profile); the caller's *environment* (e.g. ``script``,
        ``submit_cwd``) is merged in beside them. Start-time facts (host,
        python, platform, pid) are added later, once, by whoever starts the
        attempt.

        Key rules, checked before anything is written:

        - ``profile`` / ``config`` / ``config_hash`` come only from
          *profile_config*; naming one in *environment* is refused.
        - The start-time keys ``host`` / ``pid`` / ``python`` / ``platform``
          are refused in *environment* **and** *executor*. Starting never
          overwrites an existing key, and the zombie reaper (``run_reaper``,
          which marks a ``running`` attempt failed once its owning process on
          the recorded host is gone) trusts the recorded host, so a
          creator-written host would pin it to a machine the attempt never
          ran on.

        Every attempt captures its source by one rule, whoever creates it
        (``molab run``, the server, ``run.execute``): the file the
        experiment's code workflow is imported from
        (:attr:`Experiment.entrypoint_file`) and its first-party imports.
        A document or unbound experiment has no such file and captures
        nothing. Capture runs in this order, after the key rules:

        1. Build the :class:`SourceManifest` (the entrypoint and its
           first-party imports, with digests and VCS state) from the
           originals. A missing entrypoint or an unreadable file raises
           here, before any record exists.
        2. Create the QUEUED record with ``source=`` that manifest.
        3. Copy the files into this attempt's ``executions/eNN/source/`` and
           verify each copy against the manifest. If that fails — or is
           interrupted (``KeyboardInterrupt`` / ``SystemExit``) — the attempt
           is sealed ``failed`` with error type ``SourceCaptureError`` (the
           record keeps the manifest it tried to capture) and the error is
           raised, so no QUEUED record claims source it does not hold. An
           interrupt is re-raised as itself, not wrapped.

        The ``ExecutionCreated`` history commit therefore precedes the
        ``source/`` files; history is a soft dependency, and the later
        Started / Sealed commits carry the files. Nothing is written to a
        run-level ``runs/<slug>/source/``: source belongs to the attempt.

        Args:
            mode: How this attempt relates to earlier ones.
            predecessor: The predecessor, when *mode* needs one.
            bypass_cache: Whether the attempt ignores the workflow node cache;
                recorded once and never changed (always ``True`` for
                ``reproduce``).
            profile_config: The active profile. ``None`` means empty and
                unnamed for ``initial``; for any other mode it means the
                predecessor's recorded ``profile`` / ``config`` /
                ``config_hash`` are copied (a key it lacks is ``None``). An
                explicit profile, even an empty one, is never replaced.
            environment: Extra creation-time environment facts.
            executor: Creation-time executor facts (backend, target).
            created_by: Who creates the attempt; defaults to this process.
            selected_tasks: The tasks a partial ``rerun`` re-executes; empty
                means every task. Only valid with ``rerun``.

        Returns:
            The QUEUED record as written.

        Mode rules are ``ExecutionRepository.create``'s: a non-initial mode
        defaults its predecessor to the latest attempt, and no attempt is
        created while one is active.

        Raises:
            ValueError: *environment* names a profile key, *environment* or
                *executor* names a start-time key, *mode* and the
                predecessor disagree, or an attempt is active.
            KeyError: The named predecessor does not exist.
            FileNotFoundError: The bound entrypoint file is missing; no record
                is created.
            SourceCaptureError: A file in the source closure exists but
                cannot be read (raised before any record exists), or the
                source copy failed or did not match the manifest (the attempt
                was sealed ``failed``).
        """
        extra = dict(environment or {})
        profile_conflicts = sorted(_PROFILE_KEYS & extra.keys())
        if profile_conflicts:
            raise ValueError(f"environment keys {profile_conflicts} come only from profile_config")
        start_conflicts = sorted(_START_TIME_KEYS & (extra.keys() | (executor or {}).keys()))
        if start_conflicts:
            raise ValueError(
                f"start-time keys {start_conflicts} cannot be recorded at creation; "
                "they are added when the Execution starts"
            )
        repo = self._execution_repository()
        # D57: a non-initial attempt without a profile inherits its
        # predecessor's; ``create`` re-checks the predecessor under its lock.
        inherited = repo.resolve_predecessor(mode, predecessor) if profile_config is None else None
        if inherited is not None:
            predecessor = inherited.id
        profile_environment = _creation_environment(profile_config, inherit_from=inherited)
        entrypoint = self.experiment.entrypoint_file
        manifest = source_manifest(entrypoint, fs=repo.fs) if entrypoint is not None else None
        state = repo.create(
            mode=mode,
            created_by=created_by or _system_agent(),
            based_on_execution_id=predecessor,
            executor=_submission_executor(executor),
            environment={**profile_environment, **extra},
            bypass_cache=bypass_cache,
            source=manifest,
            selected_tasks=selected_tasks,
        )
        if manifest is None:
            return self._bound(state)
        try:
            copy_sources(manifest, repo.execution_dir(state.id), fs=repo.fs)
        except BaseException as exc:
            # BaseException too: an interrupt between create and copy must not
            # leave a QUEUED record naming source files that are not on disk.
            message = (
                str(exc)
                if isinstance(exc, Exception)
                else f"source capture interrupted by {type(exc).__name__}"
            )
            repo.seal(
                state.id,
                ExecutionStatus.FAILED,
                error={"type": "SourceCaptureError", "message": message},
            )
            if isinstance(exc, SourceCaptureError) or not isinstance(exc, Exception):
                raise
            raise SourceCaptureError(str(exc)) from exc
        return self._bound(state)

    def _bound(self, record: Execution) -> Execution:
        """Attach this Run so ``execution.execute`` can start the attempt."""
        record._run = self
        return record

    def execution(self, execution_id: str) -> Execution:
        """Read one attempt of this run.

        Args:
            execution_id: The attempt id (``e01``).

        Returns:
            The attempt's current record.

        Raises:
            KeyError: No attempt ``execution_id`` exists under this run.
        """
        return self._bound(self._execution_repository().get(execution_id))

    def figure(self, name: str, spec: dict) -> Path:
        """Atomically keep a Vega-Lite figure under this run, replacing its name."""
        import json

        from .history import EntityRef
        from .metrics_seam import figure_suffix

        if (
            not name.strip()
            or name.startswith(".")
            or "/" in name
            or "\\" in name
            or name.endswith(figure_suffix())
        ):
            raise ValueError("Expected a figure name without a path or suffix")
        _validate_figure(spec)
        payload = json.dumps(spec, ensure_ascii=False, allow_nan=False)
        path = self.files.put(name + figure_suffix(), payload)
        self._execution_repository().history.record(
            "RunFigureWritten",
            subject=EntityRef(id=self.id, type="run"),
            summary=name,
            paths=(path,),
        )
        return path

    def check_evidence(self, execution_id: str) -> list[EvidenceCheck]:
        """Check one sealed attempt's evidence files against its seal.

        See :meth:`ExecutionRepository.check_evidence`: ``intact``,
        ``late_output`` (written after the seal; the sealed prefix is
        unchanged), ``changed`` or ``missing`` per file.

        Raises:
            KeyError: No attempt ``execution_id`` exists under this run.
        """
        return self._execution_repository().check_evidence(execution_id)

    def execution_dir(self, execution_id: str) -> Path:
        """The directory of one attempt of this run: ``executions/<id>``.

        Pure path arithmetic delegated to the repository's layout, so the
        layout is defined once; nothing is created.

        Args:
            execution_id: The attempt id (``e01``).

        Returns:
            The attempt's directory as a :class:`pathlib.Path`.

        Raises:
            ValueError: *execution_id* is empty, ``.`` or ``..``, or contains
                a path separator, so it could name a path outside the
                attempts directory.
        """
        if execution_id in {"", ".", ".."} or "/" in execution_id or "\\" in execution_id:
            raise ValueError(f"not an execution id: {execution_id!r}")
        return Path(self._execution_repository().execution_dir(execution_id))

    def values_dir(self) -> Path:
        """This run's recorded-value store: ``<run_dir>/values``.

        Shared by every attempt of the run. The workflow engine writes each
        task's inputs and outputs there once, content-addressed
        (``<sha256-hex>.json`` / ``.pkl``), and the node journals cite them
        by ref. A record, tracked in git like the journals. Pure path
        arithmetic; nothing is created.

        Returns:
            The directory as a :class:`pathlib.Path`.
        """
        return Path(self._disk().join(str(self.run_dir), VALUE_CONTAINER))

    def products_dir(self, task: str, *, execution_id: str | None = None) -> Path:
        """Where *task* wrote its products: ``executions/<id>/out/<task>``.

        The read side of a finished run. Without *execution_id* it is the
        newest **succeeded** attempt that holds ``out/<task>``, so neither a
        failed or cancelled attempt nor a rerun served entirely from the node
        cache (which writes no ``out/``; its outputs name the attempt that
        computed them) shadows the data a figure was drawn from.

        Args:
            task: The task name (``nve``).
            execution_id: A specific attempt; ``None`` means the newest
                succeeded one.

        Returns:
            The directory as a :class:`pathlib.Path` (not checked for existence).

        Raises:
            LookupError: No attempt of this run has succeeded.
        """
        if execution_id is None:
            done = [item for item in self.executions if item.status is ExecutionStatus.SUCCEEDED]
            if not done:
                raise LookupError(f"run {self.name!r} has no succeeded attempt")
            holding = [
                item for item in done if _non_empty(self.execution_dir(item.id) / OUT.name / task)
            ]
            execution_id = (holding or done)[-1].id
        return self.execution_dir(execution_id) / OUT.name / task

    def asset_path(self, asset_id: str) -> str:
        """Return the path after checking managed bytes or external file metadata.

        Args:
            asset_id: The asset id (the same id ``molab:asset/<id>`` names).

        Returns:
            A path string on the filesystem this workspace lives on.

        Raises:
            KeyError: No asset has that id.
            ValueError: The bytes are missing or no longer match the digest.
        """
        from .asset_repository import payload_path_for

        return payload_path_for(self.experiment.project.workspace, asset_id)

    def machine_dir(self) -> Path:
        """This run's machine-state directory: ``<run>/.molab``.

        Machine state a person never opens: the run's locks and the workflow
        node cache (``cache/``). It moves with the run's directory and can be
        deleted whole. Nothing is created here (nor is the run directory); a
        user creates it when it first writes.

        The node cache under it is content-addressed: its key is
        ``snapshot.key`` + ``inputs_hash``, so one key always means one
        computed result. Attempt facts stay in ``executions/eNN/execution.json``.

        Returns:
            The directory as a :class:`pathlib.Path`.
        """
        from .machine import machine_dir

        return machine_dir(self.run_dir)

    def execute(
        self,
        workflow: object | None = None,
        /,
        *,
        resume: bool = False,
        rerun: bool = False,
        fresh: bool = False,
        resume_from: Run | None = None,
        only: Sequence[str] = (),
        executor: str | None = None,
        max_workers: int | None = None,
    ) -> object:
        """Execute *workflow* against this run in one step and return the result.

        Allocates the attempt, then runs it the same way
        ``execution.execute(workflow)`` runs one that is already queued
        (``run.execution(execution_id)``). Folds the driver dance —
        ``run.start()`` context, workflow-runtime dispatch, asyncio plumbing —
        into a single synchronous call on the same execution path ``molab run``
        uses (RunContext lifecycle: status machine, directory heartbeat).
        *workflow* is a ``CompiledWorkflow``, an uncompiled ``Workflow``
        (auto-compiled), or ``None`` to resolve the experiment's bound
        workflow through the run-executor seam. Returns a
        ``molab.workflow.WorkflowResult`` whose ``.outputs`` maps task name
        → output.

        Verbs mirror the CLI: a ``pending`` run executes (first attempt); a
        ``failed`` / ``cancelled`` run *resumes* its last execution, or opens
        a fresh attempt with ``rerun=True`` (``--rerun``); ``fresh=True``
        additionally bypasses the cache read and requires ``rerun=True``
        (``--rerun --fresh``); a ``succeeded`` run and a live ``running`` run
        always refuse (done is done; cancel first). A task failure raises
        ``molab.workflow.RunFailedError`` (the failed state is persisted;
        never silent). ``only=("task",)`` with ``rerun=True`` re-executes just
        those tasks with the inputs their predecessor recorded
        (``--rerun --task``); their downstream tasks are skipped.
        ``executor`` (``"thread"`` / ``"process"`` / ``"inline"``) and
        ``max_workers`` choose how task bodies run for this attempt
        (``molab run --executor`` / ``--max-workers``); the run's choice wins
        over the task's and the workflow's.

        Must be called from sync code; inside a running event loop use
        :meth:`aexecute`. Delegates through the :func:`set_run_executor`
        seam so workspace never imports the workflow layer.
        """
        return require_run_executor().execute(
            self,
            workflow,
            resume=resume,
            rerun=rerun,
            fresh=fresh,
            resume_from=resume_from,
            only=only,
            executor=executor,
            max_workers=max_workers,
        )

    async def aexecute(
        self,
        workflow: object | None = None,
        /,
        *,
        resume: bool = False,
        rerun: bool = False,
        fresh: bool = False,
        resume_from: Run | None = None,
        only: Sequence[str] = (),
        executor: str | None = None,
        max_workers: int | None = None,
    ) -> object:
        """Async variant of :meth:`execute` — same semantics, awaitable.

        *workflow* is a ``CompiledWorkflow``, an uncompiled ``Workflow``
        (auto-compiled), or ``None`` to resolve the experiment's bound
        workflow through the run-executor seam.
        """
        return await require_run_executor().aexecute(
            self,
            workflow,
            resume=resume,
            rerun=rerun,
            fresh=fresh,
            resume_from=resume_from,
            only=only,
            executor=executor,
            max_workers=max_workers,
        )

    # ── Sugar: ``with run as ctx:`` / ``async with run as ctx:`` ────────
    #
    # Equivalent to ``with run.start() as ctx:`` / ``async with``. Sugar
    # form does not accept ``profile_config`` / ``execution_id``; for
    # those, call ``run.start(...)`` explicitly. Internally we cache the
    # ``RunContext`` on first ``__enter__`` so ``__exit__`` sees the
    # same instance.

    def __enter__(self) -> RunContext:
        self._sugar_ctx = self.start()
        return self._sugar_ctx.__enter__()

    def __exit__(self, exc_type, exc_val, exc_tb) -> bool:  # noqa: ANN001
        ctx = self._sugar_ctx
        del self._sugar_ctx
        return ctx.__exit__(exc_type, exc_val, exc_tb)

    async def __aenter__(self) -> RunContext:
        self._sugar_ctx = self.start()
        return await self._sugar_ctx.__aenter__()

    async def __aexit__(self, exc_type, exc_val, exc_tb) -> bool:  # noqa: ANN001
        ctx = self._sugar_ctx
        del self._sugar_ctx
        return await ctx.__aexit__(exc_type, exc_val, exc_tb)

    def cancel(self, execution_id: str) -> None:
        """Cancel one selected active Execution; a Run itself is not cancellable."""
        self._execution_repository().seal(execution_id, ExecutionStatus.CANCELLED)

    def _execution_repository(self) -> ExecutionRepository:
        host = self.asset_host()
        # ``resolve``, not ``run_dir``: path math only. ``run_dir`` stats (and
        # lazily creates) the directory on every call, and the repository
        # creates ``executions/`` itself before it writes.
        return ExecutionRepository(
            host.resolve(),
            self.resolve(),
            run_id=self.id,
            project_id=self.experiment.project.id,
            fs=self._disk(),
        )

    # ── Internal (frozen-metadata mutation helpers) ──────────────────────

    @contextlib.contextmanager
    def _metadata_lock(self) -> Generator[None]:
        """Advisory inter-process lock guarding the run record's read-modify-write.

        The lock is ``run.lock`` in the run's own ``.molab/`` (:mod:`.machine`),
        beside the record lock the write itself takes inside it.
        """
        from .machine import level_lock

        with level_lock(self._disk(), self.run_dir, "run.lock"):
            yield

    def _reload_metadata_from_disk(self) -> None:
        """Refresh in-memory metadata from the ``index.md`` record when it exists.

        Called under :meth:`_metadata_lock` before applying a partial
        update, so concurrent writers (server, CLI, detached workers)
        layering updates onto *distinct* fields don't drop each other's
        writes. Missing or unreadable files keep the in-memory copy
        (first write before ``materialize()``, remote filesystems).
        """
        try:
            record = read_record(self._disk(), self.run_dir)
            if record is None or record.type != WORKSPACE_RUN_KIND:
                return
            self._entity_metadata = _load_metadata(
                RunMetadata, record.canonical, where=self.run_dir
            )
        except Exception:
            _logger.debug(f"run {self.id}: could not reload its record; keeping in-memory copy")

    def _canonical_record(self) -> dict[str, JSONValue]:
        return _record_payload(self._definition_record())

    def _write_run_record(self) -> None:
        """Write only logical Run definition fields to the ``index.md`` record.

        Operational state and results are persisted by an Execution, not here.
        The narrative body is kept.
        """
        self._write_record(self._canonical_record())

    def _definition_record(self) -> dict[str, JSONValue]:
        """Return the portable logical definition shared by view + provenance."""
        return self.metadata.model_dump(
            mode="json",
            include={
                "id",
                "type",
                "parameters",
                "created_at",
                "definition_hash",
                "experiment_revision_id",
                "inputs",
                "target",
            },
        )

    def _update_metadata(self, **updates: object) -> None:
        """Forward field updates into ``RunMetadata.model_copy`` and persist.

        Values flow through pydantic's per-field validators; the parameter
        type is the true Python top-type ``object`` (not ``Any`` — the
        function does not interact with the values, it only forwards
        them, and pydantic owns the per-field type contract).

        The read-modify-write cycle (reload from disk → apply updates →
        atomic save) runs under :meth:`_metadata_lock` so concurrent
        processes updating different fields cannot drop each other's
        writes (lost-update protection). Only logical-definition fields
        may be updated here; attempt status belongs to the Execution.
        """
        with self._metadata_lock():
            self._reload_metadata_from_disk()
            self.metadata = self.metadata.model_copy(update=updates)
            self._write_run_record()


def _validate_figure(spec: object) -> None:
    """Check the Vega-Lite view grammar before committing any bytes."""
    if isinstance(spec, dict):
        schema = spec.get("$schema")
        if schema is not None and (not isinstance(schema, str) or "/vega-lite/" not in schema):
            raise ValueError("Expected a Vega-Lite schema")
        forms = [
            k
            for k in ("mark", "layer", "concat", "hconcat", "vconcat", "facet", "repeat")
            if k in spec
        ]
        if len(forms) == 1:
            form = forms[0]
            value = spec[form]
            if form == "mark":
                kind = value.get("type") if isinstance(value, dict) else value
                if isinstance(kind, str) and kind in {
                    "arc",
                    "area",
                    "bar",
                    "boxplot",
                    "circle",
                    "errorband",
                    "errorbar",
                    "geoshape",
                    "image",
                    "line",
                    "point",
                    "rect",
                    "rule",
                    "square",
                    "text",
                    "tick",
                    "trail",
                }:
                    return
            elif form in {"facet", "repeat"} and isinstance(value, (dict, list)):
                _validate_figure(spec.get("spec"))
                return
            elif isinstance(value, list) and value:
                for child in value:
                    _validate_figure(child)
                return
    raise ValueError("Expected a Vega-Lite object with a mark or composition")
