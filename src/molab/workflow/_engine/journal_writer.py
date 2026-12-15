"""The node journal's writer: one execution's ``workflow.json``, kept in memory and flushed.

The format, and every reader, is :mod:`.persistence`; this module only writes it.

**Flush contract.** The runtime opens the journal with
:func:`open_execution_document` (written synchronously); from then on the
in-memory copy is authoritative. A node's completion or failure flushes
synchronously, so a finished node is on disk the moment it finishes. A
``running`` transition only marks the document dirty and is written within
:data:`WORKFLOW_JSON_MAX_STALENESS_S`. :func:`mark_workflow_finished` and the
runtime's ``finally``-path :func:`close_execution_document` flush too, so a
crash can lose only recent ``running`` marks. Writers target the local
directory of the executing host and go through
:class:`~molab.workspace.file_store.FileStore` (atomic put, :func:`_put_journal`).
"""

from __future__ import annotations

import copy
import json
import threading
from collections.abc import Callable, Mapping, Sequence
from pathlib import Path
from typing import TYPE_CHECKING, Literal, cast

from mollog import get_logger

from ..._typing import JSONValue
from .persistence import (
    INPUT_KEYS,
    JOURNAL_NAME,
    OUTPUT_KEYS,
    _iter_dicts,
    _link_source,
    _link_target,
    _now,
    _task_id,
)

if TYPE_CHECKING:
    from ..compiled import CompiledWorkflow

logger = get_logger(__name__)

_LOCK = threading.Lock()


def _put_journal(journal_dir: Path, doc: dict | list) -> None:
    """Write *doc* as the journal in *journal_dir* via FileStore (atomic put)."""
    from molab.workspace.file_store import FileStore

    FileStore(journal_dir).put(JOURNAL_NAME, doc)


def _initial_document(
    execution_id: str,
    compiled: CompiledWorkflow | None,
    based_on_execution_id: str | None,
    selected_tasks: Sequence[str] | None = None,
    seeded_from: Mapping[str, JSONValue] | None = None,
) -> dict[str, JSONValue]:
    """Journal header. ``workflow_hash`` is its only identity; the spread IR has none."""
    header: dict[str, JSONValue] = {
        "execution_id": execution_id,
        "workflow_hash": compiled.workflow_hash if compiled is not None else None,
        "workflow_name": compiled.name if compiled is not None else None,
        "based_on_execution_id": based_on_execution_id,
        "selected_tasks": list(selected_tasks) if selected_tasks else None,
        "seeded_from": dict(seeded_from or {}),
        "started_at": _now(),
        "finished_at": None,
    }
    if compiled is None:
        return {**header, "task_configs": [], "links": [], "loops": [], "parallels": []}

    # Observability serialization: tolerate slug-less tasks (decorator /
    # bare ``Task`` subclasses) — the journal is never round-tripped, so a
    # missing ``task_type`` must not crash the run.
    ir = copy.deepcopy(compiled.to_ir(strict=False))
    for loop in _iter_dicts(ir["loops"]):
        loop["iterations"] = []
    for parallel in _iter_dicts(ir["parallels"]):
        _reset_fanout(parallel, None)
    raw_tasks = ir.get("task_configs", [])
    raw_links = ir.get("links", [])
    tasks: list[JSONValue] = (
        [t for t in raw_tasks if isinstance(t, dict)] if isinstance(raw_tasks, list) else []
    )
    links: list[JSONValue] = (
        [ln for ln in raw_links if isinstance(ln, dict)] if isinstance(raw_links, list) else []
    )
    for task in tasks:
        if isinstance(task, dict):
            task["status"] = "pending"
    for link in links:
        if isinstance(link, dict):
            link["status"] = "pending"

    document: dict[str, JSONValue] = {**ir, **header}
    document["task_configs"] = tasks
    document["links"] = links
    return document


#: Maximum staleness (seconds) of the on-disk journal relative to the
#: in-memory authoritative document while an execution is live.
#:
#: This is a PERFORMANCE knob, NOT a correctness gate, and it applies only to
#: ``running`` transitions: completions and failures flush synchronously.
#: Coalescing turns the per-transition full-document rewrite into one write
#: per staleness window. Nothing in engine coordination ever waits on this
#: value — the flusher is a daemon ``threading.Timer`` on the write path only,
#: never a coroutine the scheduler blocks on.
WORKFLOW_JSON_MAX_STALENESS_S: float = 0.2


class _ExecutionDocumentWriter:
    """One live execution's authoritative in-memory journal + flush state.

    All mutation and serialization happen under ``self._lock``: marks arrive
    on the event-loop thread, the staleness timer fires on its own daemon
    thread. Disk writes go through FileStore (atomic put), so readers never
    observe a torn document.
    """

    def __init__(self, journal_dir: Path, document: dict[str, JSONValue]) -> None:
        self._journal_dir = journal_dir
        self._path = journal_dir / JOURNAL_NAME
        self._document = document
        self._lock = threading.Lock()
        self._dirty = False
        self._closed = False
        self._timer: threading.Timer | None = None

    def mutate(self, apply: Callable[[dict[str, JSONValue]], None], *, flush: bool) -> None:
        """Apply *apply* in memory; flush synchronously or within the staleness bound."""
        with self._lock:
            if self._closed:
                return
            apply(self._document)
            self._dirty = True
            if flush or WORKFLOW_JSON_MAX_STALENESS_S <= 0:
                self._flush_locked()
            elif self._timer is None:
                timer = threading.Timer(WORKFLOW_JSON_MAX_STALENESS_S, self._flush_on_timer)
                timer.daemon = True
                self._timer = timer
                timer.start()

    def _flush_on_timer(self) -> None:
        with self._lock:
            self._timer = None
            if self._closed or not self._dirty:
                return
            try:
                self._flush_locked()
            except Exception as exc:
                logger.warning(
                    f"coalesced journal flush failed for {self._path}: {type(exc).__name__}: {exc}"
                )

    def _flush_locked(self) -> None:
        if self._timer is not None:
            self._timer.cancel()
            self._timer = None
        _put_journal(self._journal_dir, self._document)
        self._dirty = False

    def close(self) -> None:
        """Final flush (if dirty) + stop the timer; the writer is dead after.

        Swallows (logs) write errors — ``close`` runs on the runtime's
        ``finally`` path and must never mask the engine's own exception.
        """
        with self._lock:
            if self._closed:
                return
            self._closed = True
            try:
                if self._dirty:
                    self._flush_locked()
            except Exception as exc:
                logger.warning(
                    f"final journal flush failed for {self._path}: {type(exc).__name__}: {exc}"
                )
            finally:
                if self._timer is not None:
                    self._timer.cancel()
                    self._timer = None

    def discard(self) -> None:
        """Drop pending state WITHOUT writing — the document was superseded."""
        with self._lock:
            self._closed = True
            self._dirty = False
            if self._timer is not None:
                self._timer.cancel()
                self._timer = None


_WRITERS: dict[Path, _ExecutionDocumentWriter] = {}


_REGISTRY_LOCK = threading.Lock()


def _writer_for(journal_dir: Path) -> _ExecutionDocumentWriter | None:
    with _REGISTRY_LOCK:
        return _WRITERS.get(Path(journal_dir) / JOURNAL_NAME)


def open_execution_document(
    journal_dir: Path | None,
    *,
    execution_id: str,
    compiled: CompiledWorkflow | None,
    based_on_execution_id: str | None = None,
    selected_tasks: Sequence[str] | None = None,
    seeded_from: Mapping[str, JSONValue] | None = None,
) -> None:
    """Begin a coalesced-writer lifecycle for one execution's journal.

    Writes the initial document synchronously and registers the in-memory
    copy as authoritative: subsequent :func:`mark_task_status` /
    :func:`mark_workflow_finished` calls mutate it. Callers MUST pair this
    with :func:`close_execution_document` (the runtime does so in a
    ``finally``). Reopening a journal that already has a live writer discards
    the superseded writer without flushing it. No-op when *journal_dir* is
    ``None``.
    """
    if journal_dir is None:
        return
    journal_dir = Path(journal_dir)
    path = journal_dir / JOURNAL_NAME
    document = _initial_document(
        execution_id, compiled, based_on_execution_id, selected_tasks, seeded_from
    )
    with _REGISTRY_LOCK:
        prior = _WRITERS.pop(path, None)
    if prior is not None:
        prior.discard()
    _put_journal(journal_dir, document)
    with _REGISTRY_LOCK:
        _WRITERS[path] = _ExecutionDocumentWriter(journal_dir, document)


def close_execution_document(journal_dir: Path | None) -> None:
    """End a writer lifecycle: flush pending state and unregister.

    Idempotent and ``None``-tolerant so the runtime can call it from a
    ``finally`` however the execution ended.
    """
    if journal_dir is None:
        return
    with _REGISTRY_LOCK:
        writer = _WRITERS.pop(Path(journal_dir) / JOURNAL_NAME, None)
    if writer is not None:
        writer.close()


def _mutate_document(
    journal_dir: Path | None,
    mutate: Callable[[dict[str, JSONValue]], None],
    *,
    flush: bool = False,
) -> None:
    """Apply *mutate* to the journal in *journal_dir*.

    Routed through the registered in-memory writer when the journal was
    opened via :func:`open_execution_document`; otherwise a synchronous
    read-modify-write of an existing journal (a missing one is left alone).
    """
    if journal_dir is None:
        return
    journal_dir = Path(journal_dir)
    writer = _writer_for(journal_dir)
    if writer is not None:
        writer.mutate(mutate, flush=flush)
        return
    path = journal_dir / JOURNAL_NAME
    if not path.exists():
        return
    with _LOCK:
        try:
            data = json.loads(path.read_text())
        except (OSError, ValueError):
            return
        if not isinstance(data, dict):
            return
        mutate(data)
        _put_journal(journal_dir, data)


def begin_iteration(journal_dir: Path | None, until: str, index: int) -> None:
    """Open the engine's iteration before any body task can fail."""

    def _apply(data: dict[str, JSONValue]) -> None:
        loop = next(loop for loop in _iter_dicts(data["loops"]) if loop["until"] == until)
        iterations = cast(list[JSONValue], loop["iterations"])
        iterations.append(
            {
                "index": index,
                "status": "running",
                "started_at": _now(),
                "finished_at": None,
                "route": None,
                "forced_exit": False,
                "tasks": dict.fromkeys(cast(list[str], loop["body"]), "pending"),
            }
        )

    _mutate_document(journal_dir, _apply)


def _reset_fanout(parallel: dict[str, JSONValue], width: int | None) -> None:
    parallel["width"] = width
    parallel["elements"] = {"pending": width or 0, "running": 0, "completed": 0, "failed": 0}


def _parallel(data: dict[str, JSONValue], body: str) -> dict[str, JSONValue]:
    return next(par for par in _iter_dicts(data["parallels"]) if par["body"] == body)


def mark_element(
    journal_dir: Path | None, body: str, status: Literal["running", "completed", "failed"]
) -> None:
    """Move one element between buckets when it acquires or releases a slot."""

    def _apply(data: dict[str, JSONValue]) -> None:
        counts = cast(dict[str, int], _parallel(data, body)["elements"])
        counts["pending" if status == "running" else "running"] -= 1
        counts[status] += 1

    _mutate_document(journal_dir, _apply, flush=status != "running")


def _current_iteration(loop: dict[str, JSONValue]) -> dict[str, JSONValue] | None:
    iterations = cast(list[dict[str, JSONValue]], loop["iterations"])
    if iterations and iterations[-1]["status"] == "running":
        return iterations[-1]
    return None


def mark_task_status(
    journal_dir: Path | None,
    task_name: str,
    status: str,
    *,
    output: Mapping[str, JSONValue] | None = None,
    inputs: Mapping[str, JSONValue] | None = None,
    error: str | None = None,
    reason: str | None = None,
    seeded_from: str | None = None,
    snapshot_key: str | None = None,
    dependent_params_hash: str | None = None,
    runner: Mapping[str, JSONValue] | None = None,
    started: bool = False,
    ended: bool = False,
    route: str | None = None,
    forced_exit: bool | None = None,
    width: int | None = None,
) -> None:
    """Update one task record and its adjacent links in the journal.

    *output* / *inputs* are record fields built by :mod:`.node_record`
    (:data:`OUTPUT_KEYS` / :data:`INPUT_KEYS`); each, when given, replaces the
    record's previous fields of its kind, so a loop iteration never leaves a
    stale ref behind. ``snapshot_key`` and ``dependent_params_hash`` are the
    task's identity at completion; the seed gate compares them with the live
    workflow. *reason* says why a task is ``skipped``; *seeded_from* names the
    predecessor a seeded output came from; *runner* (``executor`` /
    ``worker_pid``) says how and where the body ran.

    ``completed``, ``failed`` and ``skipped`` flush synchronously;
    ``running`` is coalesced (see :data:`WORKFLOW_JSON_MAX_STALENESS_S`).
    No-op when *journal_dir* is ``None``.
    """

    def _replace(task: dict[str, JSONValue], keys: tuple[str, ...], fields: Mapping) -> None:
        for key in keys:
            task.pop(key, None)
        task.update(fields)

    def _apply(data: dict[str, JSONValue]) -> None:
        now = _now()
        if width is not None:
            _reset_fanout(_parallel(data, task_name), width)
        for loop in _iter_dicts(data["loops"]):
            current = _current_iteration(loop)
            if current is None:
                continue
            tasks = cast(dict[str, str], current["tasks"])
            if task_name in tasks:
                tasks[task_name] = status
            if (task_name == loop["until"] and status == "completed") or (
                status == "failed" and (task_name in tasks or task_name == loop["until"])
            ):
                current.update(
                    status=status, finished_at=now, route=route, forced_exit=bool(forced_exit)
                )

        for task in _iter_dicts(data.get("task_configs", [])):
            if _task_id(task) == task_name:
                task["status"] = status
                if status == "running":
                    # A relaunch (loop iteration) must not keep the previous
                    # decision. The completion write records the label taken.
                    task.pop("route", None)
                    task.pop("forced_exit", None)
                    # Launched is not started: a task waiting for its turn
                    # (inline, a full pool) is only queued. ``started`` comes
                    # from the executor the moment the body begins, so the
                    # recorded span is computing time.
                    if ended:
                        # The body returned; the engine records the outcome
                        # when it next runs, which can be later (an inline
                        # body blocks it). The span ends here.
                        task["ended_at"] = now
                    else:
                        key = "started_at" if started else "queued_at"
                        task[key] = task.get(key) or now
                elif status in {"completed", "failed", "skipped"}:
                    task["finished_at"] = task.pop("ended_at", None) or now
                    # A body that never ran (a cache hit, a skip) still gets
                    # a span: zero long, at its finish.
                    task["started_at"] = task.get("started_at") or now
                if output is not None:
                    _replace(task, OUTPUT_KEYS, output)
                if inputs is not None:
                    _replace(task, INPUT_KEYS, inputs)
                if snapshot_key is not None:
                    task["snapshot_key"] = snapshot_key
                if dependent_params_hash is not None:
                    task["dependent_params_hash"] = dependent_params_hash
                if seeded_from is not None:
                    task["seeded_from"] = seeded_from
                if reason is not None:
                    task["reason"] = reason
                if runner is not None:
                    task.update(runner)
                if error:
                    task["error"] = error
                if route is not None:
                    task["route"] = route
                if forced_exit is not None:
                    task["forced_exit"] = forced_exit
        for link in _iter_dicts(data.get("links", [])):
            if _link_target(link) == task_name and status == "running":
                link["status"] = "running"
            if _link_target(link) == task_name and status in {"completed", "skipped"}:
                link["status"] = "completed"
            if _link_source(link) == task_name and status == "completed":
                # A branch records the label it took. The other routes are
                # dead; they must not look like work still in flight.
                if route is not None and link.get("kind") == "branch":
                    link["status"] = "running" if link.get("condition") == route else "skipped"
                else:
                    link["status"] = "running"
            if (
                _link_source(link) == task_name or _link_target(link) == task_name
            ) and status == "failed":
                link["status"] = "failed"

    _mutate_document(journal_dir, _apply, flush=status in {"completed", "failed", "skipped"})


def mark_workflow_finished(journal_dir: Path | None, *, succeeded: bool) -> None:
    """Close the engine-run window and end the writer lifecycle.

    Writes ``finished_at`` only (the attempt's status lives in
    ``execution.json``). On success, links still ``running`` are marked
    ``completed``. Flushes synchronously, then closes the writer. No-op when
    *journal_dir* is ``None``.
    """

    def _apply(data: dict[str, JSONValue]) -> None:
        data["finished_at"] = _now()
        for loop in _iter_dicts(data["loops"]):
            current = _current_iteration(loop)
            if current is not None:
                current.update(
                    status="completed" if succeeded else "failed", finished_at=data["finished_at"]
                )
        if succeeded:
            for link in _iter_dicts(data.get("links", [])):
                if link.get("status") == "running":
                    link["status"] = "completed"

    _mutate_document(journal_dir, _apply, flush=True)
    close_execution_document(journal_dir)
