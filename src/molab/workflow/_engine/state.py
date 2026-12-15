"""Internal workflow-engine state and deps types.

Users never import these directly — they touch them only through the
public ``WorkflowResult`` API.

This module MUST NOT import ``pydantic_graph`` — it carries only plain
data containers threaded through the per-task node bodies driven by
:mod:`.engine`.
"""

from __future__ import annotations

from collections.abc import Mapping
from dataclasses import dataclass, field
from pathlib import Path
from typing import TYPE_CHECKING

from ..protocols import (
    JSONMapping,
    JSONValue,
    RunContextLike,
    RunLike,
    TaskOutput,
    UserDeps,
)

if TYPE_CHECKING:
    import anyio

    from .._graph_decl import ParallelDecl, TaskRegistration
    from ..cache import Caching
    from ..snapshot import TaskSnapshot
    from .executors import SyncCaller
    from .process_pool import ProcessPool
    from .values import Encoding, ValueStore


@dataclass
class WorkflowState:
    """Shared, **mutated-in-place** state threaded through workflow tasks.

    The engine holds a single reference to this object for the whole run.
    Tasks receive their inputs from upstream outputs (values-on-edges); the
    shared ``results`` dict is the run's output ledger — each completed node
    records ``results[name] = output`` in place, and downstream ``depends_on``
    collection reads from it.

    Fields:

    * ``results`` — task_name → output as tasks finish; loops overwrite
      prior values ("曾经完成过一次" semantics).
    * ``completed`` — names of tasks that finished at least once.
    * ``loop_counters`` — per-loop ``until``-task → iteration count; the
      engine increments and consults this to enforce
      ``wf.loop(..., max_iters=N)``.
    * ``parallel_runs`` — ``wf.parallel`` body fan-out width, recorded when
      the fan-out publishes (observability).
    * ``failed`` / ``error`` — terminal failure flags.
    * ``seeded`` — names that arrived already-completed via
      ``Workflow.execute(seed_outputs=...)``; their node skips the body
      but still routes normally.
    * ``excluded`` — names this execution never launches: they are
      journalled ``skipped`` up front, a trigger into one is dropped, and
      they never count for quiescence / deadlock.
    * ``selected`` — non-empty for a partial rerun: only these tasks launch.
      A selected task waits only on in-edges from other selected tasks (its
      other sources are seeded or excluded); one with none launches at once,
      with ``delivered[name]`` as its trigger-delivered input when present.
    * ``output_records`` — task → its journal output fields (``output_ref``
      …), so a downstream input names the upstream's ref without re-encoding.
    * ``expected_inputs`` — task → the ``input_refs`` its predecessor record
      shows; a re-executed task whose live inputs differ is warned.
    * ``encoded_outputs`` — task → ``(value, bytes, encoding)`` a worker
      process returned; the journal stores those bytes instead of encoding
      the value again.
    """

    results: dict[str, TaskOutput] = field(default_factory=dict)
    completed: set[str] = field(default_factory=set)
    # Engine-injected inputs for ROOT tasks (no upstream deps). Opt-in: empty by
    # default, so a root task with no entry gets no injected inputs (its
    # parameters fall back to their declared defaults) exactly as before. The
    # runtime populates an entry (e.g. ``{"params": ..., "workdir": Path}``) for
    # roots of a parameterized/workspace run, and the body binds its named
    # parameters from it. Distinct from ``seeded`` (which SKIPS the body); a
    # root-input task still RUNS its body with the injected inputs pre-set.
    asset_digests: dict[str, str] = field(default_factory=dict)
    root_inputs: dict[str, TaskOutput] = field(default_factory=dict)
    loop_counters: dict[str, int] = field(default_factory=dict)
    # Branch label a seed replays, so a finished route is not re-decided.
    seed_routes: dict[str, str] = field(default_factory=dict)
    parallel_runs: dict[str, int] = field(default_factory=dict)
    failed: bool = False
    error: str | None = None
    seeded: set[str] = field(default_factory=set)
    excluded: set[str] = field(default_factory=set)
    selected: frozenset[str] = frozenset()
    delivered: dict[str, TaskOutput] = field(default_factory=dict)
    output_records: dict[str, dict[str, JSONValue]] = field(default_factory=dict)
    expected_inputs: dict[str, Mapping[str, JSONValue]] = field(default_factory=dict)
    encoded_outputs: dict[str, tuple[object, bytes, Encoding]] = field(default_factory=dict)

    @classmethod
    def from_seed(cls, seed: Mapping[str, TaskOutput]) -> WorkflowState:
        """Construct an initial state seeded with already-known task outputs.

        Used by task-granular resume (``runtime.execute(...,
        seed_outputs=...)``): each seeded entry is treated as a task that
        already finished successfully, so its name lands in both
        ``completed`` and ``seeded``. Downstream tasks find the values in
        ``results``; the seeded task's own step skips its body.
        """
        names = set(seed)
        return cls(
            results=dict(seed),
            completed=set(names),
            seeded=set(names),
        )

    def record(self, step_name: str, output: TaskOutput) -> None:
        """Record *step_name*'s output in place and mark it completed."""
        self.results[step_name] = output
        self.completed.add(step_name)


@dataclass
class WorkflowDeps:
    """Dependencies injected into every per-task node body.

    Attributes:
        run: The molab Run associated with this execution (may be None).
        run_context: The active RunContext (may be None).
        config: The active :class:`~molab.profile.ProfileConfig` (may be None).
        user_deps: Application-level deps forwarded from the caller.
        execution_id: The attempt id (``eNN``) for the cache manifest; ``None``
            for a bare or persistence-off run.
        journal_dir: The directory the node journal is written to — the
            workspace-supplied ``run_context.execution_dir`` — or ``None``
            when this execution writes no journal.
        registration_by_name: name → :class:`TaskRegistration`. Built fresh
            per execution by the runtime from ``compiled._tasks``.
        parallel_decls: ``body_task_name → ParallelDecl``.
        loop_max_iters: ``until_task_name → max_iters`` (``wf.loop`` guard).
        parallel_limiters: ``body_task_name → anyio.CapacityLimiter`` —
            one fresh limiter per parallel body, sized to
            ``decl.max_concurrency``, bounding the map fan-out.
        cache: Optional content-addressed :class:`~molab.workflow.cache.Caching`.
            ``None`` (default) disables caching — the per-task Step hook
            behaves exactly as before. The runtime resolves the effective
            cache and populates this field per execution.
        bypass_cache: When true, cache READS are skipped for this execution —
            every task body actually runs — while results are still written
            back to the cache (the ``--fresh`` escape hatch; see
            ``WorkflowRuntime.execute(bypass_cache=...)``).
        snapshots: ``task_name → TaskSnapshot`` (the compiled artifact's
            per-task static identity). The cache hook keys on
            ``snapshots[name].key | input_hash``.
        dependent_params_hashes: ``task_name → hash of its dependent_params
            callable`` (``None`` when it has none), recorded on each
            completed journal record for the resume-seed gate.
        values: The run's value store the journal's refs point into — the
            workspace-supplied ``run_context.values_dir`` — or ``None`` when
            this execution records no values.
        executors: ``task → executor`` (``thread`` / ``process`` /
            ``inline``), resolved per execution (run > task > workflow >
            default, :func:`.executors.resolve_executors`).
        runners: ``executor → SyncCaller`` for the in-process executors.
        process_pool: The execution's worker pool when any task runs under
            ``process``.
        process_entrypoint: The experiment's code locator, one way a worker
            can find a task (:func:`.process_pool.locate_task`).
        process_locators: ``task → locator`` memo.
    """

    run: RunLike | None = None
    run_context: RunContextLike | None = None
    config: JSONMapping | None = None
    user_deps: UserDeps = None
    execution_id: str | None = None
    journal_dir: Path | None = None
    registration_by_name: Mapping[str, TaskRegistration] = field(default_factory=dict)
    parallel_decls: Mapping[str, ParallelDecl] = field(default_factory=dict)
    loop_max_iters: Mapping[str, int] = field(default_factory=dict)
    parallel_limiters: Mapping[str, anyio.CapacityLimiter] = field(default_factory=dict)
    cache: Caching | None = None
    bypass_cache: bool = False
    snapshots: Mapping[str, TaskSnapshot] = field(default_factory=dict)
    dependent_params_hashes: Mapping[str, str | None] = field(default_factory=dict)
    scratch_root: Path | None = None
    values: ValueStore | None = None
    executors: Mapping[str, str] = field(default_factory=dict)
    runners: Mapping[str, SyncCaller] = field(default_factory=dict)
    process_pool: ProcessPool | None = None
    process_entrypoint: str | None = None
    process_locators: dict[str, tuple] = field(default_factory=dict)
    # Cache payloads waiting for the journal's completed flush. The engine
    # publishes them; a failure pops the entry without writing.
    pending_cache: dict[str, tuple] = field(default_factory=dict)

    def executor_of(self, name: str) -> str:
        """The executor task *name* runs under in this execution."""
        return self.executors.get(name, "thread")
