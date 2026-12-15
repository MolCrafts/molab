"""The node journal: one execution's canonical per-node record, owned by workflow.

Every persisting execution writes one journal, :data:`JOURNAL_NAME`
(``workflow.json``), into the directory the workspace hands the runtime —
``run_context.execution_dir``. The values the journal cites live in the run's
value store (:mod:`.values`), the directory the workspace hands out as
``run_context.values_dir`` / ``run.values_dir()``. The workflow layer never
composes either path.

**Header** (no version stamp: a journal is in the current format when it has
the :data:`HEADER_KEYS`, and one carrying an older molab's ``schema_version``
is refused): the compiled IR expanded at the top level (``task_configs`` +
``links`` and the IR's own keys), then ``execution_id``, ``workflow_hash``
(:attr:`CompiledWorkflow.workflow_hash`), ``workflow_name``,
``based_on_execution_id``, ``selected_tasks`` (``null`` when the attempt runs
every task, else the tasks a partial rerun re-executes), ``seeded_from``
(``{task: {"execution_id", "ref"}}`` — the predecessor record each seeded
task's output came from), ``started_at`` and ``finished_at``. The two
timestamps are the **engine-run window**, not the attempt window: the
attempt's times live on the Execution record (``execution.json``). There is
no top-level ``status`` / ``outputs`` / ``error`` — an attempt's status
belongs to ``execution.json`` alone.

**Body**: ``task_configs[]`` records keyed by ``task_id`` carry ``status``
(``pending`` / ``running`` / ``completed`` / ``failed`` / ``skipped``),
``error``, ``reason`` (why a task was ``skipped``), ``queued_at`` (when the
engine launched it), ``started_at`` / ``finished_at`` (the span the body itself
ran, stamped by the executor — a task waiting for the inline lock or a pool
worker is queued, not running), ``executor`` (``thread`` / ``process`` / ``inline``) and
``worker_pid`` (the process the body ran in), and:

* ``input_refs`` — written when the task starts, so a failed task keeps it:
  ``{"upstream": {dep: ref}, "root": ref, "delivered": ref, "config": ref}``
  (keys present when the task received that input: each declared upstream it
  consumed, its engine-injected root inputs = run params, a trigger-delivered
  value, its effective config). ``inputs_unrecordable`` maps a slot to why it
  could not be stored.
* ``output_ref`` / ``output_encoding`` (``json`` / ``pickle``) /
  ``output_preview`` (pickled values only, a short ``repr``) — on completion;
  ``output_unrecordable`` says why there is none for a value that could not
  be stored.
* ``snapshot_key`` (``TaskSnapshot.key``) and ``dependent_params_hash`` — on
  completion; ``seeded_from`` (predecessor id) when the output was seeded.

Values are never inlined: a ref names the bytes in the value store, so an
upstream output and the downstream input it feeds are stored once. A journal
of any other schema raises :class:`~molab.workspace.errors.WorkspaceFormatError`:
before 1.0 an older molab's journal is refused, never read.

**Writing** is :mod:`.journal_writer` (``open_execution_document`` /
``mark_task_status`` / ``mark_workflow_finished`` / ``close_execution_document``
and its flush contract); this module owns the format and every reader.

**Readers** (:func:`read_journal` / :func:`read_outputs` /
:func:`read_attempt_seeds`) take a workspace ``Run`` and read through the
workspace's ``FileSystem``, so they work on a remote workspace too.
:func:`read_journal` presents each record's value for the web app: ``outputs``
resolved from the store for a JSON value, ``outputs_pickled: true`` (beside the
stored ``output_preview``) for a pickled one.

**Seeding** has one path, :func:`read_attempt_seeds`, used by both a RESUME
(every completed task with a usable recorded output is a seed, pickled values
included; a failed task re-executes with the inputs its record shows) and a
partial RERUN (``select``: the selected tasks execute, every other completed
task is a seed, everything downstream of a selection is excluded).

**The seed gate** (:func:`_verify_seeds`) is the one place a seed is trusted.
A seed survives only when its task is *verified*: its record is ``completed``
with a usable recorded output, its ``snapshot_key`` and
``dependent_params_hash`` equal the live task's, and every upstream is itself
verified (or never fired in the predecessor — ``pending`` / ``skipped``, e.g.
an unchosen branch). The rule is transitive, so a changed upstream drops every
seed downstream of it. Fast path: when the journal's ``workflow_hash``
equals the live digest, no record is unusable and every seed has a
``completed`` record, the seeds are kept without the full evaluation — equal
digests imply equal per-task keys.
"""

from __future__ import annotations

import json
import os
from collections.abc import Iterator, Mapping, Sequence
from dataclasses import dataclass, field
from datetime import UTC, datetime
from pathlib import Path
from typing import TYPE_CHECKING, Any

from mollog import get_logger

from molab.workspace.errors import WorkspaceFormatError

from ..._typing import JSONValue
from ..types import BranchEdges
from .values import ValueStore

if TYPE_CHECKING:
    from molab.fs import FileSystem
    from molab.workspace.run import Run

    from ..compiled import CompiledWorkflow
    from ..protocols import TaskOutput

logger = get_logger(__name__)


#: The journal's file name inside the execution directory.
JOURNAL_NAME = "workflow.json"

#: The keys every journal header carries (``_initial_document`` writes them).
HEADER_KEYS: frozenset[str] = frozenset(
    {
        "execution_id",
        "workflow_hash",
        "workflow_name",
        "based_on_execution_id",
        "selected_tasks",
        "seeded_from",
        "started_at",
        "finished_at",
        "task_configs",
        "links",
        "loops",
        "parallels",
    }
)

#: A key only an older molab wrote into the header (its format stamp).
_FOREIGN_HEADER_KEYS: frozenset[str] = frozenset({"schema_version"})

#: The record keys describing a task's output (replaced together).
OUTPUT_KEYS: tuple[str, ...] = (
    "output_ref",
    "output_encoding",
    "output_preview",
    "output_unrecordable",
)

#: The record keys describing a task's inputs (replaced together).
INPUT_KEYS: tuple[str, ...] = ("input_refs", "inputs_unrecordable")

#: ``reason`` of a task a partial rerun does not run.
NOT_SELECTED_REASON = "not selected for this rerun"


class RecordedInputError(LookupError):
    """A partial rerun needs a recorded value the predecessor cannot supply."""


def _iter_dicts(value: JSONValue) -> Iterator[dict[str, JSONValue]]:
    """Yield only the ``dict`` items from a JSONValue expected to be a list."""
    if isinstance(value, list):
        for item in value:
            if isinstance(item, dict):
                yield item


def _now() -> str:
    return datetime.now(UTC).isoformat()


def _task_id(task: dict[str, JSONValue]) -> str | None:
    value = task.get("task_id")
    return value if isinstance(value, str) else None


def _link_source(link: dict[str, JSONValue]) -> str | None:
    value = link.get("source")
    return value if isinstance(value, str) else None


def _link_target(link: dict[str, JSONValue]) -> str | None:
    value = link.get("target")
    return value if isinstance(value, str) else None


# ── Readers ──────────────────────────────────────────────────────────────────


def _load(fs: FileSystem, path: str | os.PathLike[str]) -> dict[str, JSONValue] | None:
    """Read one journal through *fs*.

    Returns ``None`` when the file is missing, unreadable, not JSON, or its
    top level is not an object.

    Raises:
        WorkspaceFormatError: The journal is not in the current format: a
            header key is missing, or it carries an older molab's stamp.
    """
    try:
        if not fs.is_file(path):
            return None
        data = json.loads(fs.read_text(path))
    except (OSError, ValueError):
        return None
    if not isinstance(data, dict):
        return None
    missing = sorted(HEADER_KEYS - data.keys())
    foreign = sorted(_FOREIGN_HEADER_KEYS & data.keys())
    if missing or foreign:
        problems = [f"missing {key}" for key in missing] + [f"unknown {key}" for key in foreign]
        raise WorkspaceFormatError(str(path), "journal header: " + ", ".join(problems))
    for key, required in (("loops", {"iterations"}), ("parallels", {"width", "elements"})):
        records = data[key]
        if not isinstance(records, list) or any(
            not isinstance(record, dict) or not required.issubset(record) for record in records
        ):
            raise WorkspaceFormatError(
                str(path), f"invalid journal {key}: expected {sorted(required)}"
            )
    return data


def _records(doc: Mapping[str, JSONValue]) -> dict[str, dict[str, JSONValue]]:
    records: dict[str, dict[str, JSONValue]] = {}
    for task in _iter_dicts(doc.get("task_configs", [])):
        name = _task_id(task)
        if name is not None:
            records[name] = task
    return records


def _workspace_fs(run: Run) -> FileSystem:
    return run.experiment.project.workspace.fs


def _journal_path(run: Run, execution_id: str) -> Path:
    return run.execution_dir(execution_id) / JOURNAL_NAME


def value_store(run: Run) -> ValueStore:
    """The run's value store, read through the workspace ``FileSystem``."""
    return ValueStore(run.values_dir(), fs=_workspace_fs(run))


def _load_value(store: ValueStore, ref: str) -> tuple[bool, Any]:
    """``(True, value)``, or ``(False, why)`` when *ref* cannot be loaded."""
    try:
        return True, store.get(ref)
    except Exception as exc:  # missing file, corrupt bytes, unpicklable class …
        return False, f"its recorded value {ref} cannot be loaded ({type(exc).__name__}: {exc})"


def _recorded_outputs(
    doc: Mapping[str, JSONValue] | None,
    store: ValueStore,
) -> tuple[dict[str, TaskOutput], dict[str, str]]:
    """``(outputs, unusable)`` of every ``completed`` record.

    ``outputs`` maps each task whose ``output_ref`` loads to its value;
    ``unusable`` maps each completed task whose output was not recorded
    (``output_unrecordable``) or does not load to why. A completed record with
    neither (a routing task) is in neither.
    """
    if doc is None:
        return {}, {}
    outputs: dict[str, TaskOutput] = {}
    unusable: dict[str, str] = {}
    for name, record in _records(doc).items():
        if record.get("status") != "completed":
            continue
        ref = record.get("output_ref")
        if isinstance(ref, str):
            ok, value = _load_value(store, ref)
            if ok:
                outputs[name] = value
            else:
                unusable[name] = value
        elif record.get("output_unrecordable"):
            unusable[name] = f"its output could not be recorded ({record['output_unrecordable']})"
    return outputs, unusable


def read_journal(run: Run, execution_id: str) -> dict[str, JSONValue] | None:
    """Read one attempt's node journal, presenting its recorded values.

    Each record citing an ``output_ref`` gains ``outputs`` (the value, loaded
    from the run's value store) when it is JSON, or ``outputs_pickled: true``
    when it is pickled (the stored ``output_preview`` describes it; nothing is
    unpickled here). A value that cannot be loaded gives ``outputs_missing``
    with the reason.

    Args:
        run: The workspace run.
        execution_id: The attempt id (``e01``).

    Returns:
        The presented journal, or ``None`` when the attempt has no journal or
        it is malformed / not a JSON object.
    """
    doc = _load(_workspace_fs(run), _journal_path(run, execution_id))
    if doc is None:
        return None
    store = value_store(run)
    for record in _records(doc).values():
        ref = record.get("output_ref")
        if not isinstance(ref, str):
            continue
        if record.get("output_encoding") == "pickle":
            record["outputs_pickled"] = True
            continue
        ok, value = _load_value(store, ref)
        record["outputs" if ok else "outputs_missing"] = value
    return doc


def read_outputs(run: Run, execution_id: str) -> dict[str, TaskOutput]:
    """Return the completed-node outputs one attempt recorded.

    Every ``completed`` record whose ``output_ref`` loads from the run's value
    store counts — pickled values included. A record whose value was not
    recorded or does not load is omitted with a warning.

    Args:
        run: The workspace run.
        execution_id: The attempt id (``e01``).

    Returns:
        ``{task_name: output}``; empty when there is no readable journal.
    """
    doc = _load(_workspace_fs(run), _journal_path(run, execution_id))
    outputs, unusable = _recorded_outputs(doc, value_store(run))
    for name, why in unusable.items():
        logger.warning(f"output of task {name!r} in execution {execution_id!r} omitted: {why}")
    return outputs


@dataclass(frozen=True)
class AttemptSeeds:
    """What a new attempt takes from its predecessor's records.

    Built only by :func:`read_attempt_seeds`; consumed by
    ``WorkflowRuntime.execute(attempt_seeds=...)``.

    Attributes:
        based_on_execution_id: The predecessor attempt.
        outputs: ``{task: value}`` seeds — the task is not re-executed.
        records: ``{task: output fields}`` (``output_ref`` / ``output_encoding``
            / ``output_preview``) of each seed, copied into the new journal so
            a seed is never re-encoded.
        selected: The tasks a partial rerun executes; ``()`` runs every task.
        excluded: Tasks this attempt never launches (journalled ``skipped``).
        delivered: ``{task: value}`` the trigger-delivered input a selected
            task's record shows (it runs with no live trigger).
        expected_inputs: ``{task: input_refs}`` the predecessor recorded for a
            task this attempt executes; a different live input is warned.
    """

    based_on_execution_id: str
    outputs: Mapping[str, TaskOutput] = field(default_factory=dict)
    records: Mapping[str, Mapping[str, JSONValue]] = field(default_factory=dict)
    selected: tuple[str, ...] = ()
    excluded: frozenset[str] = frozenset()
    delivered: Mapping[str, TaskOutput] = field(default_factory=dict)
    expected_inputs: Mapping[str, Mapping[str, JSONValue]] = field(default_factory=dict)
    routes: Mapping[str, str] = field(default_factory=dict)

    def seeded_from(self) -> dict[str, JSONValue]:
        """The journal header's ``seeded_from``: predecessor id + ref per seed."""
        return {
            name: {
                "execution_id": self.based_on_execution_id,
                "ref": self.records.get(name, {}).get("output_ref"),
            }
            for name in self.outputs
        }


def _downstream_of(selection: Sequence[str], ups: Mapping[str, set[str]]) -> set[str]:
    """Every task reachable forward from *selection*, the selection excluded."""
    children: dict[str, set[str]] = {}
    for name, sources in ups.items():
        for source in sources:
            children.setdefault(source, set()).add(name)
    seen: set[str] = set()
    frontier = list(selection)
    while frontier:
        for child in children.get(frontier.pop(), ()):
            if child not in seen:
                seen.add(child)
                frontier.append(child)
    return seen - set(selection)


def _why_not_seeded(
    name: str,
    records: Mapping[str, Mapping[str, JSONValue]],
    unusable: Mapping[str, str],
    reasons: Mapping[str, str],
) -> str:
    record = records.get(name)
    if record is None:
        return "the predecessor journal has no record of it"
    if record.get("status") != "completed":
        return f"its record is {record.get('status')!r}, not completed"
    if name in unusable:
        return unusable[name]
    if not isinstance(record.get("output_ref"), str):
        return "it recorded no output"
    return reasons.get(name, "its record cannot be verified")


def apply_resume_policy(
    verified: Mapping[str, TaskOutput],
    records: Mapping[str, Mapping[str, JSONValue]],
    compiled: CompiledWorkflow,
    *,
    rerun: set[str] | None = None,
) -> tuple[dict[str, TaskOutput], dict[str, str]]:
    """Drop seeds a resume must recompute.

    A branch task is never a seed: it re-decides, because its recorded value
    carries no ``Next``. A loop body is a seed only when ``until`` recorded
    ``route == "exit"`` and the cap did not force that exit. Anything
    downstream of a dropped task is dropped too. The one seeding path calls this.
    """
    rerun = rerun or set()
    # A branch re-decides. Its recorded value has no ``Next``, so it is never
    # a seed. The recorded label only says whether the loop body is finished.
    drop: set[str] = {
        name for name in verified if isinstance(compiled.graph.out_edges.get(name), BranchEdges)
    }
    for loop in compiled._loops:
        record = records.get(loop.until) or {}
        finished = record.get("route") == "exit" and record.get("forced_exit") is not True
        if loop.until in rerun or not finished:
            drop.update(loop.body)
            drop.add(loop.until)
    ups, _back, _order = _seed_upstreams(compiled)
    changed = True
    while changed:
        changed = False
        for name, sources in ups.items():
            if name not in drop and sources & drop:
                drop.add(name)
                changed = True
    return {name: value for name, value in verified.items() if name not in drop}, {}


def read_attempt_seeds(
    run: Run,
    based_on_execution_id: str,
    compiled: CompiledWorkflow,
    *,
    select: Sequence[str] = (),
    journal_path: Path | None = None,
) -> AttemptSeeds:
    """The one seeding path: resolve a predecessor's records into seeds.

    Every ``completed`` record of *based_on_execution_id* whose ``output_ref``
    loads from the run's value store is a candidate (pickled values
    included); candidates pass through the transitive seed gate. Without
    *select* (a RESUME) the verified candidates are the seeds and every other
    task executes — a task that failed re-executes from the same seeded
    upstream values its record shows. With *select* (a partial RERUN) the
    selected tasks execute, every verified non-selected task outside their
    downstream is a seed, and every other task is excluded.

    Args:
        run: The workspace run.
        based_on_execution_id: The predecessor attempt.
        compiled: The workflow about to run.
        select: The tasks a partial rerun executes.

    Returns:
        The :class:`AttemptSeeds`; no seeds when the predecessor has no
        journal.

    Raises:
        WorkspaceFormatError: The predecessor's journal has another schema
            (an older molab's; it is refused, never read).
        ValueError: *select* names a task the workflow does not have.
        RecordedInputError: A selected task needs an upstream (a declared
            dependency, or the ``map_over`` of a parallel body) or a recorded
            delivered input that the predecessor cannot supply.
    """
    selection = tuple(dict.fromkeys(select))
    registered = compiled.registration_by_name
    unknown = [name for name in selection if name not in registered]
    if unknown:
        raise ValueError(
            f"unknown task(s) {unknown} selected for rerun; the workflow has {sorted(registered)}"
        )
    loaded_path = (
        journal_path if journal_path is not None else _journal_path(run, based_on_execution_id)
    )
    doc = _load(_workspace_fs(run), loaded_path)
    store = value_store(run)
    candidates, unusable = _recorded_outputs(doc, store)
    records = _records(doc) if doc is not None else {}
    reasons: dict[str, str] = {}
    verified = (
        _verify_seeds(
            doc,
            candidates,
            compiled,
            execution_id=based_on_execution_id,
            unusable=unusable,
            reasons=reasons,
        )
        if doc is not None
        else {}
    )

    def _output_fields(name: str) -> dict[str, JSONValue]:
        return {key: records[name][key] for key in OUTPUT_KEYS if key in records[name]}

    def _inputs(names: Sequence[str]) -> dict[str, Mapping[str, JSONValue]]:
        found: dict[str, Mapping[str, JSONValue]] = {}
        for name in names:
            refs = records.get(name, {}).get("input_refs")
            if isinstance(refs, dict):
                found[name] = refs
        return found

    if not selection:
        verified, routes = apply_resume_policy(verified, records, compiled)
        return AttemptSeeds(
            based_on_execution_id=based_on_execution_id,
            outputs=verified,
            records={name: _output_fields(name) for name in verified},
            expected_inputs=_inputs([name for name in registered if name not in verified]),
            routes=routes,
        )

    ups, _back, _order = _seed_upstreams(compiled)
    downstream = _downstream_of(selection, ups)
    seeds = {
        name: value
        for name, value in verified.items()
        if name not in selection and name not in downstream
    }
    seeds, routes = apply_resume_policy(seeds, records, compiled, rerun=set(selection))
    plan = compiled.graph
    delivered: dict[str, TaskOutput] = {}
    for name in selection:
        needed = set(registered[name].depends_on)
        par = plan.parallel_by_body.get(name)
        if par is not None:
            needed.add(par.map_over)
        for upstream in sorted(needed - set(selection)):
            if upstream not in seeds:
                why = (
                    "it is downstream of another selected task, so its recorded output "
                    "may be stale and it is not run"
                    if upstream in downstream
                    else _why_not_seeded(upstream, records, unusable, reasons)
                )
                raise RecordedInputError(
                    f"cannot rerun {name!r} from execution {based_on_execution_id}'s "
                    f"record: upstream {upstream!r} has no usable recorded output ({why}); "
                    f"select it too (--task {upstream}) or rerun the whole workflow"
                )
        value = _selected_delivered(name, records, store, plan, seeds, selection)
        if value is not _NOTHING:
            delivered[name] = value
    excluded = frozenset(registered) - set(selection) - set(seeds)
    return AttemptSeeds(
        based_on_execution_id=based_on_execution_id,
        outputs=seeds,
        records={name: _output_fields(name) for name in seeds},
        selected=selection,
        excluded=excluded,
        delivered=delivered,
        expected_inputs=_inputs(selection),
        routes=routes,
    )


_NOTHING: Any = object()


def _selected_delivered(
    name: str,
    records: Mapping[str, Mapping[str, JSONValue]],
    store: ValueStore,
    plan: Any,  # noqa: ANN401 - ExecutionPlan
    seeds: Mapping[str, TaskOutput],
    selection: Sequence[str],
) -> Any:  # noqa: ANN401
    """The trigger-delivered input a selected task runs with, or ``_NOTHING``.

    Its record's ``input_refs.delivered`` when it shows one; otherwise, for a
    task that never started, the seeded outputs of its trigger sources (the
    values those edges carry). Sources inside the selection deliver live.
    """
    from .plan import START

    refs = records.get(name, {}).get("input_refs")
    if isinstance(refs, dict) and isinstance(refs.get("delivered"), str):
        ok, value = _load_value(store, refs["delivered"])
        if not ok:
            raise RecordedInputError(
                f"cannot rerun {name!r}: its recorded delivered input is unusable ({value})"
            )
        return value
    if isinstance(refs, dict):
        return _NOTHING  # it started and received no delivered value
    sources = set(plan.in_sources.get(name, ())) - {START}
    if sources & set(selection):
        return _NOTHING  # a selected source delivers live
    carried = {source: seeds[source] for source in sorted(sources) if source in seeds}
    if not carried:
        return _NOTHING
    return next(iter(carried.values())) if len(carried) == 1 else carried


# ── The seed gate ────────────────────────────────────────────────────────────


def _seed_upstreams(
    compiled: CompiledWorkflow,
) -> tuple[dict[str, set[str]], dict[str, set[str]], list[str]]:
    """Upstream relation used by the seed gate.

    Returns:
        ``(ups, back, order)``: ``ups[T]`` is ``depends_on(T)``, plus the forward
        trigger sources of ``T`` (without ``START``), plus the ``map_over`` task
        when ``T`` is a ``wf.parallel`` body; ``back[T]`` are the back-edge
        sources into ``T``; ``order`` is a topological order of the forward
        relation, ties broken by declaration order.
    """
    from .plan import START

    plan = compiled.graph
    names = [reg.name for reg in compiled._tasks]
    known = set(names)
    ups: dict[str, set[str]] = {}
    for reg in compiled._tasks:
        sources = set(reg.depends_on) | (set(plan.in_sources.get(reg.name, ())) - {START})
        par = plan.parallel_by_body.get(reg.name)
        if par is not None:
            sources.add(par.map_over)
        ups[reg.name] = {s for s in sources if s in known and s != reg.name}
    back: dict[str, set[str]] = {name: set() for name in names}
    for src, tgt in plan.back_edges:
        if tgt in back:
            back[tgt].add(src)

    remaining = {name: set(ups[name]) for name in names}
    order: list[str] = []
    placed: set[str] = set()
    while len(order) < len(names):
        ready = [n for n in names if n not in placed and not (remaining[n] - placed)]
        if not ready:
            # A forward cycle cannot come out of the lowering; stay total anyway.
            ready = [n for n in names if n not in placed]
        for name in ready:
            order.append(name)
            placed.add(name)
    return ups, back, order


def _verify_seeds(
    doc: Mapping[str, JSONValue] | None,
    seeds: Mapping[str, TaskOutput],
    compiled: CompiledWorkflow,
    *,
    execution_id: str | None,
    unusable: Mapping[str, str] | None = None,
    reasons: dict[str, str] | None = None,
) -> dict[str, TaskOutput]:
    """Keep only the seeds the predecessor journal *doc* can vouch for.

    The single seed gate (see the module docstring for the rule). Every
    dropped seed logs one warning naming the first failed condition; dropping
    is never an error — the node recomputes.

    Args:
        doc: The predecessor's journal; ``None`` passes *seeds* through
            unchanged (nothing to verify against, e.g. programmatic seeds).
        seeds: ``{task: output}`` candidates.
        compiled: The workflow about to run.
        execution_id: The predecessor's id (for the warnings).
        unusable: ``{task: why}`` for completed records whose recorded output
            cannot be used (not recorded, or does not load); each fails its
            own check, so everything downstream of it is dropped too.
        reasons: Filled with ``{task: why}`` for every task that is not
            verified, when given.

    Returns:
        The verified subset of *seeds*.
    """
    if doc is None:
        return dict(seeds)
    records = _records(doc)
    unusable = unusable or {}
    if (
        doc.get("workflow_hash") == compiled.workflow_hash
        and not unusable
        and not any(record.get("output_unrecordable") for record in records.values())
        and all(name in records and records[name].get("status") == "completed" for name in seeds)
    ):
        return dict(seeds)

    snapshots = compiled.snapshots
    dependent = compiled.dependent_params_hashes
    ups, back, order = _seed_upstreams(compiled)
    recurrent = compiled.graph.recurrent

    reasons = reasons if reasons is not None else {}

    def _own_failure(name: str) -> str | None:
        record = records.get(name)
        if record is None:
            return "the persisted execution document has no record for it"
        if record.get("status") != "completed":
            return f"its persisted record is {record.get('status')!r}, not completed"
        if name in unusable:
            return unusable[name]
        if record.get("output_unrecordable"):
            return f"its output could not be recorded ({record['output_unrecordable']})"
        persisted_key = record.get("snapshot_key")
        if not isinstance(persisted_key, str) or not persisted_key:
            return (
                "the persisted record carries no snapshot key (pre-upgrade "
                "workflow.json) so the output cannot be verified against the "
                "current task code"
            )
        live = snapshots.get(name)
        if live is None:
            return "the current workflow has no snapshot to verify it against"
        if persisted_key != live.key:
            return (
                "the task's code or config changed since the output was "
                "persisted (snapshot key mismatch)"
            )
        if record.get("dependent_params_hash") != dependent.get(name):
            return "its dependent_params function changed"
        return None

    verified: set[str] = set()
    for name in order:
        why = _own_failure(name)
        if why is None:
            verified.add(name)
        else:
            reasons[name] = why
    for name in seeds:
        if name not in ups and name not in reasons:
            why = _own_failure(name)
            reasons[name] = why or "the current workflow has no such task"

    def _fired_nothing(upstream: str) -> bool:
        record = records.get(upstream)
        return record is not None and record.get("status") in {"pending", "skipped"}

    changed = True
    while changed:
        changed = False
        for name in order:
            if name not in verified:
                continue
            sources = set(ups.get(name, ()))
            if name in recurrent:
                sources |= back.get(name, set())
            for upstream in sorted(sources):
                if upstream in verified or _fired_nothing(upstream):
                    continue
                verified.discard(name)
                reasons[name] = (
                    f"upstream {upstream!r} is not verified and will be recomputed, "
                    "so this output may be stale"
                )
                changed = True
                break

    kept: dict[str, TaskOutput] = {}
    for name, value in seeds.items():
        if name in verified:
            kept[name] = value
            continue
        logger.warning(
            f"resume: dropping seed for node {name!r} in execution "
            f"{execution_id!r} — {reasons.get(name, 'it cannot be verified')}; "
            "the node will be recomputed"
        )
    return kept
