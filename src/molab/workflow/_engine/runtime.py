"""WorkflowRuntime: the workflow execution facade over the structural engine.

The single concrete runtime; molab does not abstract over runtime
backends because there is only one.  Execution modes:

- ``execute()`` — run to completion, return :class:`WorkflowResult`.
- ``start()`` — launch in background, return :class:`WorkflowExecution`.

No per-frame snapshots are written. The node journal (``workflow.json``) is
opened via :func:`.journal_writer.open_execution_document` in the directory the
run context names (``run_context.execution_dir``); node completions and
failures flush synchronously, ``running`` marks are coalesced, and a
``finally``-path :func:`.journal_writer.close_execution_document` guarantees the
last write even when the engine raises. The journal cites task inputs and
outputs by ref into the run's value store, ``run_context.values_dir``.
Resume and partial rerun are caller-driven via ``execute(attempt_seeds=…)``
(built by :func:`.persistence.read_attempt_seeds`, the one seeding path);
programmatic ``execute(seed_outputs=…)`` seeds are verified against the
predecessor attempt's journal by the one seed gate.

Each ``CompiledWorkflow`` carries a frozen
:class:`~molab.workflow._engine.plan.ExecutionPlan` (see
:mod:`.compiler`). The runtime builds fresh state + deps per execution and
drives :func:`.engine.run_plan` — the values-on-edges scheduler; final
outputs are read from the shared, mutated ``state.results``.
"""

from __future__ import annotations

import asyncio
import contextlib
import traceback
from collections.abc import Mapping
from dataclasses import dataclass
from pathlib import Path
from typing import TYPE_CHECKING, Any, cast

import anyio
from mollog import get_logger

from molab.workspace.machine import NODE_CACHE

from ..protocols import JSONMapping, JSONValue, RunContextLike, TaskOutput, UserDeps
from ..types import WorkflowError, WorkflowExecution, WorkflowResult
from .engine import run_plan
from .node import _workdir_for
from .state import WorkflowDeps, WorkflowState

if TYPE_CHECKING:
    from molab.workspace.run import Run

    from ..cache import Caching
    from ..compiled import CompiledWorkflow, _ExperimentLike
    from .executors import SyncCaller
    from .persistence import AttemptSeeds
    from .plan import ExecutionPlan
    from .process_pool import ProcessPool
    from .values import ValueStore


# Sentinel for ``execute(root_input=…)``: distinguishes "no forwarding" from a
# legitimately-``None`` forwarded value (a fan-out element may itself be ``None``).
_NO_ROOT_INPUT: Any = object()


def _resolve_single_root(compiled: CompiledWorkflow) -> str:
    """Return the inner spec's single entry task (the one fed a forwarded input).

    Used when a :class:`~molab.workflow.SubWorkflow` forwards its node input into
    the inner workflow: that value becomes the entry task's ``ctx.inputs``. Prefers
    an explicit single ``entries`` declaration; otherwise computes the single
    dependency-root (a task with no upstream deps that is not a ``wf.parallel``
    body). Raises :class:`ValueError` when the entry is ambiguous, mirroring
    :meth:`SubWorkflow._resolve_output_name`.
    """
    entries = tuple(compiled._entries)
    if len(entries) == 1:
        return entries[0]
    body_names = {par.body for par in compiled._parallels}
    roots = sorted(
        reg.name for reg in compiled._tasks if not reg.depends_on and reg.name not in body_names
    )
    if len(roots) == 1:
        return roots[0]
    raise ValueError(
        f"SubWorkflow forwards an input into inner workflow {compiled.name!r}, "
        f"but it has {len(roots)} entry task(s) {roots!r}; give the inner spec a "
        f"single entry (one root task, or Workflow(entry='<task>')) so the "
        f"forwarded input has an unambiguous destination."
    )


def _resolve_cache(
    explicit: Caching | None,
    instance_cache: Caching | None,
    run_context: RunContextLike | None,
) -> Caching | None:
    """Pick the effective :class:`Caching` for one execution.

    Resolution order (spec workflow-refactor-04 §Plumbing):

    1. an explicit ``cache=`` kwarg passed to ``execute`` / ``start`` / …;
    2. the runtime's flat ``self.cache`` instance attribute;
    3. auto-derived from ``run_context.run.machine_dir() / "cache"`` — a
       :class:`FileCacheStore` in the run's machine-state directory, keyed by
       run identity (see :func:`_auto_cache_from_run_context`);
    4. ``None`` (caching off).
    """
    if explicit is not None:
        return explicit
    if instance_cache is not None:
        return instance_cache
    return _auto_cache_from_run_context(run_context)


# The node cache's own subdirectory inside the machine dir the workspace hands
# out — workflow-owned content naming, not a workspace layout literal.


def _auto_cache_from_run_context(run_context: RunContextLike | None) -> Caching | None:
    """Best-effort: build the run's node cache from a run_context.

    The cache is auto-derived from ``run_context.run.machine_dir() / "cache"``:
    the workspace hands out the run's machine-state directory and the workflow
    names its own content inside it, so the workflow composes no workspace
    path. The directory is created by the store on its first put.

    The ``machine_dir`` probe is deliberately duck-typed: the node cache is an
    optional acceleration, so a run context whose run has no callable
    ``machine_dir`` (or whose ``machine_dir()`` raises ``TypeError`` /
    ``OSError``) disables caching altogether — every task recomputes and the
    result is still correct. Never raises.
    """
    if run_context is None:
        return None
    run = getattr(run_context, "run", None)
    machine_dir = getattr(run, "machine_dir", None)
    if not callable(machine_dir):
        return None
    try:
        store_dir = Path(machine_dir()) / NODE_CACHE
    except (TypeError, OSError):
        return None
    from ..cache import Caching
    from ..cache_store import FileCacheStore

    return Caching(store=FileCacheStore(store_dir))


def _apply_resume_from(
    compiled: CompiledWorkflow,
    *,
    resume_from: Run | None,
    seed_outputs: Mapping[str, TaskOutput] | None,
    cache: Caching | None,
    run_context: RunContextLike | None,
) -> tuple[Mapping[str, TaskOutput] | None, Caching | None, dict[str, str]]:
    """Merge an earlier run's outputs under *seed_outputs*, and layer its cache.

    Explicit seeds win. The earlier run's outputs pass the same seed gate as
    a ``RESUME`` before they are trusted. The earlier run's cache is consulted
    only when this call did not pass its own ``cache``.
    """
    if resume_from is None:
        return seed_outputs, cache, {}
    from ..handoff import handoff_cache, handoff_seeds
    from .persistence import _records, _verify_seeds, apply_resume_policy, read_journal

    merged, source_id = handoff_seeds(resume_from, compiled)
    routes: dict[str, str] = {}
    if merged and source_id is not None:
        document = read_journal(resume_from, source_id)
        verified = _verify_seeds(document, merged, compiled, execution_id=source_id)
        merged, routes = apply_resume_policy(
            verified, _records(document) if document is not None else {}, compiled
        )
    if seed_outputs:
        merged.update(seed_outputs)
    layered = cache if cache is not None else handoff_cache(resume_from, run_context)
    return (merged or None), layered, routes


logger = get_logger(__name__)


async def _run_compiled(
    plan: ExecutionPlan,
    state: WorkflowState,
    deps: WorkflowDeps,
) -> WorkflowState:
    """Drive a compiled :class:`ExecutionPlan` to completion and return the final state.

    The engine mutates *state* in place (each completed node records into
    ``state.results``), so the returned object is the same *state* instance
    carrying the final outputs.
    """
    await run_plan(plan, state, deps)
    return state


def _get_run_id(run_context: RunContextLike | None) -> str | None:
    """Extract a stable run identifier from a duck-typed run_context."""
    if run_context is None:
        return None
    run = getattr(run_context, "run", None)
    if run is None:
        return None
    return getattr(run, "id", getattr(run, "run_id", None))


#: ``TypeError`` message for a ``run_context`` that does not name its attempt.
_CONTEXT_CONTRACT = (
    "run_context must provide id / execution_dir / predecessor "
    "(RunContextLike); open one with run.start()"
)

#: ``ValueError`` message for journal-shaped kwargs without a ``run_context``.
_NO_CONTEXT = (
    "the node journal belongs to an Execution; open one with run.start() and pass run_context="
)


def _read_context(
    run_context: RunContextLike | None,
    *,
    execution_id: str | None,
) -> tuple[str | None, Path | None, str | None]:
    """Read the attempt a ``run_context`` names: ``(id, execution_dir, based_on)``.

    The runtime composes no path: the journal goes to the directory the
    workspace hands out, ``run_context.execution_dir``.

    Raises:
        TypeError: *run_context* lacks ``id`` / ``execution_dir`` /
            ``predecessor``.
        ValueError: ``execution_id=`` without a *run_context*, or an
            ``execution_id=`` that is not the context's.
    """
    if run_context is None:
        if execution_id is not None:
            raise ValueError(_NO_CONTEXT)
        return None, None, None
    try:
        context_id = run_context.id
        execution_dir = Path(run_context.execution_dir)
        based_on = run_context.predecessor
    except AttributeError as exc:
        raise TypeError(_CONTEXT_CONTRACT) from exc
    if execution_id is not None and execution_id != context_id:
        raise ValueError(
            f"execution_id={execution_id!r} is not the run_context's attempt "
            f"{context_id!r}; the run_context names the Execution"
        )
    return context_id, execution_dir, based_on


def _record_run_failure(
    run_context: RunContextLike | None,
    error: str | None,
    traceback_text: str | None = None,
) -> None:
    """Mark task-failure on a duck-typed run_context via its typed
    :meth:`RunContextLike.mark_failed`.

    A task body can fail without the exception propagating out of ``execute()``
    (e.g. a ``wf.parallel`` element capturing its error). The workspace's
    ``RunContext`` resolves an exception-free ``with ctx:`` exit to a failed
    run-status by consulting what ``mark_failed`` records, so the CLI surfaces
    the failure even though no exception reached it.

    ``traceback_text`` forwards the formatted stack of the swallowed task
    exception so the workspace can record it on the Execution record's
    ``error`` (not a placeholder note).
    """
    mark_failed = getattr(run_context, "mark_failed", None)
    if callable(mark_failed):
        mark_failed(error, traceback_text)


def _record_run_success(run_context: RunContextLike | None) -> None:
    """Mark workflow success on a duck-typed run_context (``mark_succeeded``).

    The positive counterpart of :func:`_record_run_failure`: the workspace's
    ``RunContext`` never defaults a previously-failed run back to succeeded on
    a signal-less exit (run-recovery bug 1), so a workflow that genuinely ran
    to completion must say so explicitly. Probed via ``getattr`` so duck-typed
    stub contexts without the method are unaffected.
    """
    mark_succeeded = getattr(run_context, "mark_succeeded", None)
    if callable(mark_succeeded):
        mark_succeeded()


def _value_store(run_context: RunContextLike | None, journal_dir: Path | None) -> ValueStore | None:
    """The run's value store when this execution writes a journal.

    The directory comes only from ``run_context.values_dir`` (the workspace
    owns the layout). A context without one records statuses only.
    """
    if journal_dir is None or run_context is None:
        return None
    values_dir = getattr(run_context, "values_dir", None)
    if values_dir is None:
        return None
    from .values import ValueStore

    return ValueStore(values_dir)


def _apply_attempt_seeds(state: WorkflowState, seeds: AttemptSeeds) -> None:
    """Load a predecessor's :class:`AttemptSeeds` into a fresh *state*."""
    state.excluded = set(seeds.excluded)
    state.selected = frozenset(seeds.selected)
    state.delivered = dict(seeds.delivered)
    state.output_records = {name: dict(fields) for name, fields in seeds.records.items()}
    state.expected_inputs = dict(seeds.expected_inputs)
    state.seed_routes = dict(seeds.routes)


def _premark(
    journal_dir: Path | None,
    compiled: CompiledWorkflow,
    seeds: AttemptSeeds | None,
) -> None:
    """Journal the seeded tasks (completed) and the excluded ones (skipped) up front.

    A partial rerun never launches either, so this is their only record; a
    resume re-marks its seeds as they route, with the same fields.
    """
    if journal_dir is None or seeds is None:
        return
    from .journal_writer import mark_task_status
    from .persistence import NOT_SELECTED_REASON

    for name in seeds.outputs:
        mark_task_status(
            journal_dir,
            name,
            "completed",
            output=dict(seeds.records.get(name, {})),
            seeded_from=seeds.based_on_execution_id,
            snapshot_key=getattr(compiled.snapshots.get(name), "key", None),
            dependent_params_hash=compiled.dependent_params_hashes.get(name),
            route=seeds.routes.get(name),
        )
    for name in sorted(seeds.excluded):
        mark_task_status(journal_dir, name, "skipped", reason=NOT_SELECTED_REASON)


@dataclass
class _Executors:
    """The task executors one execution opened (closed in its ``finally``)."""

    by_task: dict[str, str]
    runners: dict[str, SyncCaller]
    pool: ProcessPool | None
    entrypoint: str | None

    def close(self) -> None:
        for runner in self.runners.values():
            runner.close()
        if self.pool is not None:
            self.pool.close()


def _code_locator(run_context: RunContextLike | None) -> str | None:
    """The bound experiment's code locator, one way a worker finds a task."""
    experiment = getattr(getattr(run_context, "run", None), "experiment", None)
    if getattr(experiment, "workflow_kind", None) != "code":
        return None
    locator = getattr(experiment, "entrypoint", None)
    return locator if isinstance(locator, str) and locator else None


def _open_executors(
    compiled: CompiledWorkflow,
    *,
    executor: str | None,
    max_workers: int | None,
    run_context: RunContextLike | None,
) -> _Executors:
    """Resolve every task's executor and open what they need.

    Raises:
        ValueError: *executor* or *max_workers* is invalid.
    """
    from .executors import (
        SyncCaller,
        check_executor,
        check_max_workers,
        default_max_workers,
        resolve_executors,
    )
    from .process_pool import ProcessPool

    check_executor(executor, where="execute(executor=...)")
    check_max_workers(max_workers)
    by_task = resolve_executors(
        compiled.registration_by_name,
        workflow_default=compiled.executor,
        run_override=executor,
    )
    runners = {
        "thread": SyncCaller("thread", max_workers=max_workers),
        "inline": SyncCaller("inline"),
    }
    pool = (
        ProcessPool(max_workers or default_max_workers("process"))
        if "process" in by_task.values()
        else None
    )
    return _Executors(by_task, runners, pool, _code_locator(run_context))


def _declared_asset_inputs(
    run_context: object, state: WorkflowState
) -> tuple[tuple[str, ...], dict[str, str]]:
    """Asset refs a run declares, plus titles that can bind as parameters.

    A title binds only when it is a unique Python identifier. A title that
    matches a run parameter is an error, as is a parameter named ``inputs``
    when the run names any asset input.

    Returns:
        ``(refs, bindings)``. Both are empty when the run names no inputs.
    """
    run = getattr(run_context, "run", None)
    if run is None:
        return (), {}
    ids = tuple(getattr(run, "inputs", ()) or ())
    if not ids:
        return (), {}
    from molab.workspace.asset_repository import asset_by_id

    workspace = run.experiment.project.workspace
    refs: list[str] = []
    by_title: dict[str, list[str]] = {}
    for asset_id in ids:
        asset = asset_by_id(workspace, asset_id)
        if asset is None:
            raise KeyError(f"run input {asset_id} is not an asset")
        ref = asset.ref
        state.asset_digests[ref] = asset.content.digest
        refs.append(ref)
        by_title.setdefault(asset.title, []).append(ref)
    bindings = {
        title: owners[0]
        for title, owners in by_title.items()
        if len(owners) == 1 and title.isidentifier()
    }
    params = dict(getattr(run_context, "params", None) or {})
    if "inputs" in params:
        raise ValueError("run parameter 'inputs' overlaps the asset paths bound as inputs")
    for title in bindings:
        if title in params:
            raise ValueError(f"asset title {title!r} overlaps a run parameter")
    return tuple(refs), bindings


class WorkflowRuntime:
    """Workflow runtime over the structural values-on-edges engine.

    Takes a pre-compiled :class:`~molab.workflow.compiled.CompiledWorkflow`
    (lowered once by :meth:`Workflow.compile`) and executes its
    ``.graph`` (an :class:`ExecutionPlan`) via :func:`.engine.run_plan`; no
    recompilation happens here. This class owns the execution facade —
    ``execute`` / ``start`` / ``run_on`` — that used to live on the
    ``Workflow`` spec object.

    ``self.cache`` is a flat, settable :class:`~molab.workflow.cache.Caching`
    instance attribute (default ``None`` — caching off). It is the lowest
    priority cache source; an explicit ``cache=`` kwarg on any execution
    method wins, and the run's node cache is auto-derived from
    ``run_context.run.machine_dir() / "cache"`` when neither is set (see
    :func:`_resolve_cache`).
    """

    def __init__(self) -> None:
        self.cache: Caching | None = None

    def dry_run(self, compiled: CompiledWorkflow) -> object:
        """Walk *compiled* and report the task waves. No task body runs."""
        from ..dry_run import simulate

        return simulate(compiled)

    @staticmethod
    def _build_initial_state(
        compiled: CompiledWorkflow,
        seed_outputs: Mapping[str, TaskOutput] | None,
        routes: Mapping[str, str] | None = None,
    ) -> WorkflowState:
        """Construct the initial :class:`WorkflowState`, optionally seeded.

        When ``seed_outputs`` is non-empty:

        * Every key is validated against the spec's registered task names
          so unknown names fail fast (the ``planmode-review-repair-loop``
          ``ac-006`` contract).
        * Seeded names land in ``state.results`` + ``state.completed`` (so
          downstream tasks find their values) and ``state.seeded`` (so the
          seeded task's own Step skips invoking the body while still
          routing normally through the lowered graph).
        """
        if not seed_outputs:
            return WorkflowState()
        registered = {t.name for t in compiled._tasks}
        unknown = sorted(set(seed_outputs) - registered)
        if unknown:
            raise ValueError(
                f"execute(seed_outputs=...): unknown task name(s) "
                f"{unknown!r}; registered tasks: {sorted(registered)}"
            )
        state = WorkflowState.from_seed(seed_outputs)
        if routes:
            state.seed_routes = dict(routes)
        return state

    @staticmethod
    def _build_deps(
        compiled: CompiledWorkflow,
        *,
        run_context: RunContextLike | None,
        execution_id: str | None,
        config: JSONMapping | None,
        journal_dir: Path | None = None,
        deps: UserDeps,
        cache: Caching | None = None,
        bypass_cache: bool = False,
        scratch_root: Path | None = None,
        values: ValueStore | None = None,
        executors: _Executors | None = None,
    ) -> WorkflowDeps:
        """Build a fresh :class:`WorkflowDeps` for one execution.

        Topology fields (registration_by_name / parallel_decls /
        loop_max_iters) are derived from the compiled artifact; one fresh
        :class:`anyio.CapacityLimiter` is built per ``wf.parallel`` body,
        sized to its ``max_concurrency``. When *run_context* is provided
        its attached ``.config`` takes precedence over the *config* kwarg.

        ``cache`` (the resolved effective :class:`Caching`, or ``None``) and
        the compiled artifact's per-task ``snapshots`` are threaded onto the
        deps so the per-task Step cache hook can derive a cache key and
        get / put results.
        """
        if run_context is not None:
            ctx_config = getattr(run_context, "config", None)
            effective_config = ctx_config if ctx_config is not None else config
        else:
            effective_config = config

        run_for_deps = getattr(run_context, "run", None) if run_context is not None else None

        # Static topology maps are derived once and cached on the (frozen)
        # compiled artifact — reused across every execution. Only the capacity
        # limiters must be fresh per run (live anyio objects).
        registration_by_name = compiled.registration_by_name
        parallel_decls = compiled.parallel_decls_by_body
        loop_max_iters = compiled.loop_max_iters
        parallel_limiters = {
            par.body: anyio.CapacityLimiter(par.max_concurrency) for par in compiled._parallels
        }

        return WorkflowDeps(
            run=run_for_deps,
            run_context=run_context,
            config=effective_config,
            user_deps=deps,
            execution_id=execution_id,
            journal_dir=journal_dir,
            registration_by_name=registration_by_name,
            parallel_decls=parallel_decls,
            loop_max_iters=loop_max_iters,
            parallel_limiters=parallel_limiters,
            cache=cache,
            bypass_cache=bypass_cache,
            snapshots=compiled.snapshots,
            dependent_params_hashes=compiled.dependent_params_hashes,
            scratch_root=scratch_root,
            values=values,
            executors=dict(executors.by_task) if executors is not None else {},
            runners=dict(executors.runners) if executors is not None else {},
            process_pool=executors.pool if executors is not None else None,
            process_entrypoint=executors.entrypoint if executors is not None else None,
        )

    @staticmethod
    def _populate_root_inputs(
        compiled: CompiledWorkflow,
        state: WorkflowState,
        deps: WorkflowDeps,
        run_context: RunContextLike | None,
        root_input: Any = _NO_ROOT_INPUT,  # noqa: ANN401
    ) -> None:
        """Inject root-task inputs (capabilities-as-inputs + SubWorkflow forwarding).

        For each ROOT task (no upstream deps, not a ``wf.parallel`` body, not
        seeded) of a *workspace* run the engine pre-sets ``{"params": <run
        params>, "workdir": <task scratch Path>}``. When the run names asset
        inputs, ``inputs`` is those refs in order and ``asset_bindings`` maps
        a unique identifier title to its ref. Bind time turns the refs into
        paths. The workdir is a bare ``pathlib.Path`` under the execution
        slot; this half is a no-op without a ``run_context``.

        When ``root_input`` is provided (a :class:`SubWorkflow` forwarding its node
        input — the fan-out element, upstream output, or root params — into this
        inner spec), it is delivered to the single entry task as its ``ctx.inputs``.
        When BOTH the engine-injected ``{params, workdir}`` and the forwarded value
        are dicts, they are MERGED (forwarded keys win) so the inner entry sees the
        element AND keeps ``params`` / ``workdir``; otherwise the forwarded value
        replaces the entry input. Applies whether or not a ``run_context`` is
        present, so the inner entry sees the element even on a plain run.
        """
        body_names = {par.body for par in compiled._parallels}
        if run_context is not None:
            params = getattr(run_context, "params", None) or {}
            asset_inputs, asset_bindings = _declared_asset_inputs(run_context, state)
            for reg in compiled._tasks:
                name = reg.name
                if reg.depends_on or name in body_names or name in state.seeded:
                    continue
                workdir = _workdir_for(deps, name)
                envelope: dict[str, Any] = {"params": dict(params), "workdir": workdir}
                if asset_inputs:
                    envelope["inputs"] = asset_inputs
                    if asset_bindings:
                        envelope["asset_bindings"] = asset_bindings
                state.root_inputs[name] = envelope
        if root_input is not _NO_ROOT_INPUT:
            entry = _resolve_single_root(compiled)
            existing = state.root_inputs.get(entry)
            if isinstance(existing, dict) and isinstance(root_input, dict):
                # Merge: keep engine-injected params/workdir, forwarded keys win.
                state.root_inputs[entry] = {**existing, **root_input}
            else:
                state.root_inputs[entry] = root_input

    # ── execute ──────────────────────────────────────────────────────────────

    async def execute(
        self,
        compiled: CompiledWorkflow,
        *,
        run_context: RunContextLike | None = None,
        config: JSONMapping | None = None,
        deps: UserDeps = None,
        execution_id: str | None = None,
        seed_outputs: Mapping[str, TaskOutput] | None = None,
        cache: Caching | None = None,
        bypass_cache: bool = False,
        root_input: Any = _NO_ROOT_INPUT,  # noqa: ANN401
        persist: bool = True,
        nested_journal: Path | None = None,
        scratch_root: str | Path | None = None,
        resume_from: Run | None = None,
        attempt_seeds: AttemptSeeds | None = None,
        executor: str | None = None,
        max_workers: int | None = None,
    ) -> WorkflowResult:
        """Run the workflow to completion and return a WorkflowResult.

        ``scratch_root`` (optional) gives task bodies a ``ctx.workdir`` for a
        BARE execution (no tracked Run). Ignored when a ``run_context`` is
        attached (the execution ``out/<task>/`` slot wins). Without either,
        ``ctx.workdir`` stays ``None`` — never silently defaulted to cwd.

        ``seed_outputs`` (optional) pre-populates the initial state with
        already-known task outputs; see :meth:`Workflow.execute` for the
        full contract. ``cache`` (optional) opts the run into content-
        addressed task-result caching; see :func:`_resolve_cache` for the
        precedence rules when it is omitted. ``root_input``
        (optional) forwards a value into the spec's single entry task as its
        ``ctx.inputs`` — the channel a :class:`~molab.workflow.SubWorkflow`
        uses to pass its node input (fan-out element / upstream output) into
        the inner workflow. ``persist=False`` (engine-internal — set by the
        ``sub_runner`` capability for SubWorkflow inner runs) disables the
        node journal for this execution, so a nested run inheriting the outer
        ``run_context`` never rewrites the parent's journal, which therefore
        describes the OUTER graph only.

        **Context contract.** The ``run_context`` names the attempt: the
        runtime reads its ``id``, ``execution_dir`` and
        ``predecessor`` and composes no path of its own. The node
        journal's location comes only from ``run_context.execution_dir``
        (when ``persist`` is on); a bare run (no ``run_context``) writes no
        journal and reports ``execution_id`` ``None``. Non-empty
        ``seed_outputs`` are verified against the predecessor
        attempt's journal by the one seed gate (transitive: a changed
        upstream drops every seed downstream of it); with no predecessor, or
        no predecessor journal, they pass unchanged.

        Args:
            compiled: The frozen workflow to run.
            run_context: The open attempt (``with run.start() as ctx``).
            execution_id: Optional; when given it must equal
                ``run_context.id``. The runtime never mints an id.
            bypass_cache: Skip cache READS for this execution (the
                ``--fresh`` escape hatch) — every task body runs, results
                are still written back to the cache. Effective when this
                kwarg is true OR the Execution record requests it
                (``run_context.bypass_cache``).
            attempt_seeds: What this attempt takes from its predecessor's
                records (:func:`.persistence.read_attempt_seeds`, already
                through the seed gate): the seeds, and for a partial rerun the
                selected and excluded tasks. Its predecessor must be the
                context's. Recorded in the journal header (``selected_tasks``
                / ``seeded_from``). Mutually exclusive with ``seed_outputs``
                and ``resume_from``.
            executor: How every task body of this execution runs
                (``"thread"`` / ``"process"`` / ``"inline"``), overriding the
                tasks' and the workflow's choice; ``None`` keeps theirs.
            max_workers: Worker threads (``thread``) or processes
                (``process``, default: the CPU count) at most.

        Returns:
            The terminal :class:`WorkflowResult`; ``execution_id`` is
            ``None`` for a bare run.

        Raises:
            TypeError: ``run_context`` lacks ``id``, ``execution_dir`` or
                ``predecessor``.
            ValueError: ``execution_id=`` is given without a ``run_context``;
                ``execution_id=`` differs from ``run_context.id``;
                ``seed_outputs`` names unknown tasks; or ``attempt_seeds`` is
                combined with ``seed_outputs`` / ``resume_from`` or names
                another predecessor. Raised before any IO, so nothing is
                written.
        """
        if attempt_seeds is not None and (seed_outputs or resume_from is not None):
            raise ValueError("attempt_seeds cannot be combined with seed_outputs or resume_from")
        from .executors import check_executor, check_max_workers

        check_executor(executor, where="execute(executor=...)")
        check_max_workers(max_workers)

        seed_outputs, cache, routes = _apply_resume_from(
            compiled,
            resume_from=resume_from,
            seed_outputs=seed_outputs,
            cache=cache,
            run_context=run_context,
        )
        if attempt_seeds is not None:
            seed_outputs = attempt_seeds.outputs
            routes = None
        # Validate seed_outputs FAIL-FAST before any IO / scheduling work.
        state = self._build_initial_state(compiled, seed_outputs, routes)

        execution_id, execution_dir, based_on = _read_context(
            run_context, execution_id=execution_id
        )
        if attempt_seeds is not None:
            if attempt_seeds.based_on_execution_id != based_on:
                raise ValueError(
                    f"attempt_seeds come from {attempt_seeds.based_on_execution_id!r}, "
                    f"but this attempt's predecessor is {based_on!r}"
                )
            _apply_attempt_seeds(state, attempt_seeds)
        run_id = _get_run_id(run_context)
        # The Execution record carries the cache-bypass request; an explicit
        # kwarg still ORs in.
        if run_context is not None:
            bypass_cache = bypass_cache or run_context.bypass_cache

        # The journal lives only in the directory the workspace hands out; a
        # bare run writes none. A SubWorkflow writes its own journal under
        # ``nodes/`` and must not open the outer ``workflow.json``.
        if nested_journal is not None:
            journal_dir = nested_journal
        else:
            journal_dir = execution_dir if persist else None
        owns_attempt = nested_journal is None and persist

        # The one seed gate, against the predecessor's journal — before this
        # attempt's journal is opened. Unknown names already failed fast above.
        # ``attempt_seeds`` already passed it in ``read_attempt_seeds``.
        if seed_outputs and run_context is not None and based_on and attempt_seeds is None:
            from .persistence import _records, _verify_seeds, apply_resume_policy, read_journal

            document = read_journal(cast("Run", run_context.run), based_on)
            verified = _verify_seeds(
                document,
                seed_outputs,
                compiled,
                execution_id=based_on,
            )
            verified, policy_routes = apply_resume_policy(
                verified,
                _records(document) if document is not None else {},
                compiled,
            )
            seed_outputs = verified
            state = self._build_initial_state(compiled, seed_outputs, policy_routes)

        if journal_dir is not None and execution_id is not None:
            from .journal_writer import open_execution_document

            open_execution_document(
                journal_dir,
                execution_id=execution_id,
                compiled=compiled,
                based_on_execution_id=based_on,
                selected_tasks=attempt_seeds.selected if attempt_seeds is not None else None,
                seeded_from=attempt_seeds.seeded_from() if attempt_seeds is not None else None,
            )
            _premark(journal_dir, compiled, attempt_seeds)

        executors = _open_executors(
            compiled, executor=executor, max_workers=max_workers, run_context=run_context
        )
        try:
            workflow_deps = self._build_deps(
                compiled,
                run_context=run_context,
                # ``deps.execution_id`` names the attempt for the cache
                # manifest; a persistence-off (nested) run reads none.
                execution_id=execution_id if persist else None,
                journal_dir=journal_dir,
                config=config,
                deps=deps,
                cache=_resolve_cache(cache, self.cache, run_context),
                bypass_cache=bypass_cache,
                scratch_root=Path(scratch_root) if scratch_root is not None else None,
                values=_value_store(run_context, journal_dir),
                executors=executors,
            )

            self._populate_root_inputs(compiled, state, workflow_deps, run_context, root_input)

            result_state: WorkflowState = await _run_compiled(compiled.graph, state, workflow_deps)

            # Propagate the terminal signal to the workspace's RunContext so it
            # resolves the final run.status when the caller's
            # ``with run.start() as ctx: workflow.execute(run_context=ctx)``
            # block exits cleanly. Failure: without this back-channel the
            # failure only surfaces in WorkflowResult.status — which the CLI
            # does not consult. Success: the lifecycle never *defaults* a
            # previously-failed run back to succeeded (run-recovery bug 1), so
            # a genuinely completed workflow must say so. Only the OUTER run
            # signals success (``persist`` is False for SubWorkflow inner runs).
            if result_state.failed and owns_attempt and run_context is not None:
                _record_run_failure(run_context, result_state.error)
            elif not result_state.failed and owns_attempt and run_context is not None:
                _record_run_success(run_context)
            from .journal_writer import mark_workflow_finished

            mark_workflow_finished(journal_dir, succeeded=not result_state.failed)

            return WorkflowResult(
                status="failed" if result_state.failed else "succeeded",
                outputs=result_state.results,
                run_id=run_id,
                execution_id=execution_id,
            )
        except WorkflowError:
            # Programming errors in the workflow definition / task body
            # (CycleError, UnknownRouteError, MissingRouteError, …)
            # propagate to the caller.
            from .journal_writer import mark_workflow_finished

            mark_workflow_finished(journal_dir, succeeded=False)
            raise
        except Exception as exc:
            logger.exception(f"Workflow {compiled.name!r} execution failed")
            # Carry the exception TYPE alongside the message ("ZeroDivisionError:
            # division by zero"), matching the task-level record engine.py writes,
            # so the workspace can persist it on the Execution record's
            # ``error`` instead of a bare message with no type. The formatted
            # traceback rides along so that record holds the real stack (the
            # exception itself is swallowed here — this is its last chance to
            # be captured).
            error_text = f"{type(exc).__name__}: {exc}"
            tb_text = "".join(traceback.format_exception(exc))
            if run_context is not None:
                _record_run_failure(run_context, error_text, traceback_text=tb_text)
            from .journal_writer import mark_workflow_finished

            mark_workflow_finished(journal_dir, succeeded=False)
            # ``state`` is mutated in place by the graph runner, so it still
            # holds every task result recorded before the raise. Preserve them
            # so the caller can resume via ``seed_outputs=`` instead of
            # recomputing completed (often expensive) tasks.
            return WorkflowResult(
                status="failed",
                outputs=dict(state.results),
                run_id=run_id,
                execution_id=execution_id,
            )
        finally:
            # Guarantee the last in-memory document state lands on disk even
            # when the engine raises something the arms above never see
            # (BaseException / cancellation): flush coalesced-but-unwritten
            # node records and end the writer lifecycle. No-op on the normal
            # paths (mark_workflow_finished already flushed + closed) and for
            # persistence-off (SubWorkflow inner) executions.
            from .journal_writer import close_execution_document

            executors.close()
            close_execution_document(journal_dir)

    # ── start ────────────────────────────────────────────────────────────────

    async def start(
        self,
        compiled: CompiledWorkflow,
        *,
        run_context: RunContextLike | None = None,
        config: JSONMapping | None = None,
        deps: UserDeps = None,
        execution_id: str | None = None,
        seed_outputs: Mapping[str, TaskOutput] | None = None,
        cache: Caching | None = None,
        bypass_cache: bool = False,
        resume_from: Run | None = None,
        executor: str | None = None,
        max_workers: int | None = None,
    ) -> WorkflowExecution:
        """Launch workflow as background asyncio task.

        See :meth:`execute` for ``seed_outputs`` semantics, the
        ``run_context`` / ``execution_id`` contract, the journal location
        (only ``run_context.execution_dir``) and the seed gate; the same
        fail-fast validation applies before scheduling the background task.

        Args:
            compiled: The frozen workflow to run.
            run_context: The open attempt (``with run.start() as ctx``).
            execution_id: Optional; must equal ``run_context.id``.
            bypass_cache: Skip cache READS (results are still written back).
                Effective when this kwarg is true OR the Execution record
                requests it (``run_context.bypass_cache``).

        Returns:
            A :class:`WorkflowExecution` handle; its ``execution_id`` is
            ``None`` for a bare run.

        Raises:
            TypeError: ``run_context`` lacks ``id``, ``execution_dir`` or
                ``predecessor``.
            ValueError: ``execution_id=`` without a ``run_context``, an
                ``execution_id=`` that is not the context's, or
                ``seed_outputs`` naming unknown tasks — raised synchronously,
                before any IO and before the background task is created.
        """
        # Fail-fast on bad seeds so the caller observes the ValueError
        # synchronously. The background task is :meth:`execute` — one run path.
        # This preview writes nothing.
        preview, _preview_cache, _preview_routes = _apply_resume_from(
            compiled,
            resume_from=resume_from,
            seed_outputs=seed_outputs,
            cache=cache,
            run_context=run_context,
        )
        self._build_initial_state(compiled, preview)
        execution_id, _, _ = _read_context(run_context, execution_id=execution_id)
        run_id = _get_run_id(run_context)
        handle = _GraphWorkflowExecution(
            execution_id=execution_id,
            workflow_hash=compiled.workflow_hash,
            run_id=run_id,
        )

        async def _bg() -> None:
            try:
                handle._result = await self.execute(
                    compiled,
                    run_context=run_context,
                    config=config,
                    deps=deps,
                    execution_id=execution_id,
                    seed_outputs=seed_outputs,
                    cache=cache,
                    bypass_cache=bypass_cache,
                    resume_from=resume_from,
                    executor=executor,
                    max_workers=max_workers,
                )
            except Exception as exc:
                _record_run_failure(
                    run_context,
                    f"{type(exc).__name__}: {exc}",
                    traceback.format_exc(),
                )
                handle._result = WorkflowResult(
                    status="failed",
                    outputs={},
                    run_id=run_id,
                    execution_id=execution_id,
                )
                logger.exception(f"Background workflow {compiled.name!r} failed")
            finally:
                handle._done_event.set()

        handle._task = asyncio.create_task(_bg())
        return handle

    # ── run_on ─────────────────────────────────────────────────────────────────

    async def run_on(
        self,
        compiled: CompiledWorkflow,
        experiment: _ExperimentLike,
        *,
        params: Mapping[str, JSONValue] | None = None,
        deps: UserDeps = None,
        profile_config: object | None = None,
        config: JSONMapping | None = None,
        cache: Caching | None = None,
        resume_from: Run | None = None,
    ) -> WorkflowResult:
        """Build a fresh Run on *experiment*, execute *compiled*, return the result.

        Relocated from the old ``Workflow.run_on``. Does NOT bind the
        workflow to the experiment; register it explicitly via a
        :class:`~molab.workflow.binding.WorkflowBindingRegistry` (or pass
        ``experiment=`` to :meth:`Workflow.compile`) if you need it
        recoverable after process restart.
        """
        params_dict = dict(params) if params is not None else None
        run = cast("Any", experiment).add_run(params=params_dict)
        with run.start(profile_config=profile_config) as run_ctx:
            result = await self.execute(
                compiled,
                run_context=run_ctx,
                config=config,
                deps=deps,
                cache=cache,
                resume_from=resume_from,
            )
        if result.status != "succeeded":
            err = run.execution(run_ctx.id).error
            err_type = err.get("type") if isinstance(err, dict) else None
            err_message = err.get("message") if isinstance(err, dict) else None
            err_msg = (
                f"workflow {compiled.name!r} ended with status {result.status!r}: "
                f"{err_type}: {err_message}"
                if err_type is not None and err_message is not None
                else f"workflow {compiled.name!r} ended with status {result.status!r}"
            )
            raise RuntimeError(err_msg)
        return result


class _GraphWorkflowExecution(WorkflowExecution):
    """Concrete WorkflowExecution returned by start()."""

    def __init__(self, execution_id: str | None, workflow_hash: str, run_id: str | None) -> None:
        super().__init__(
            execution_id=execution_id,
            workflow_hash=workflow_hash,
            run_id=run_id,
        )
        self._result: WorkflowResult | None = None
        self._done_event: asyncio.Event = asyncio.Event()
        self._task: asyncio.Task | None = None

    async def wait(self) -> WorkflowResult:
        """Block until the workflow finishes and return the result."""
        await self._done_event.wait()
        assert self._result is not None
        return self._result

    async def cancel(self) -> None:
        """Cancel the background task."""
        if self._task is not None and not self._task.done():
            self._task.cancel()
            with contextlib.suppress(asyncio.CancelledError):
                await self._task
        if self._result is None:
            self._result = WorkflowResult(
                status="cancelled",
                outputs={},
                run_id=self.run_id,
                execution_id=self.execution_id,
            )
        self._done_event.set()
