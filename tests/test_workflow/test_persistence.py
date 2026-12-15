"""The node journal (``_engine/persistence.py``): writer, readers and the seed gate.

The journal is ``executions/eNN/workflow.json``, written by the workflow layer
into the directory the workspace hands it and read back through the
workspace ``FileSystem``. The seed gate (``_verify_seeds``, reached here
through ``read_attempt_seeds``) keeps a predecessor's output only when that
task and every upstream of it are verified.
"""

from __future__ import annotations

import ast
import asyncio
import json
from pathlib import Path

import pytest

import molab.workflow
from molab.fs import LocalFS
from molab.workflow import (
    Next,
    Workflow,
    WorkflowRuntime,
    read_attempt_seeds,
    read_journal,
    read_outputs,
)
from molab.workflow._engine import journal_writer, persistence
from molab.workflow._engine.journal_writer import (
    close_execution_document,
    mark_task_status,
    mark_workflow_finished,
    open_execution_document,
)
from molab.workflow._engine.persistence import HEADER_KEYS
from molab.workflow._engine.values import ValueStore
from molab.workspace import Workspace
from molab.workspace.errors import WorkspaceFormatError
from tests.support.counting_fs import CountingFileSystem
from tests.support.journal import poison_node_output

# ── module-level task bodies (v1 / v2 differ in exactly one body) ───────────


def a_v1() -> int:
    return 1


def a_v2() -> int:
    return 2


def b(a: int) -> int:
    return a + 10


def params_v1(prev: object) -> dict:
    return {"k": 1}


def params_v2(prev: object) -> dict:
    return {"k": 2}


def route() -> Next:
    return Next("left")


def left() -> str:
    return "L"


def right_v1() -> str:
    return "R"


def right_v2() -> str:
    return "R2"


def acc(value: int | None = None) -> int:
    return (value or 0) + 1


def check_v1(acc: int) -> tuple[int, Next]:
    return acc, Next("exit" if acc >= 2 else "continue")


def check_v2(acc: int) -> tuple[int, Next]:
    return acc, Next("exit" if acc > 1 else "continue")


# ── builders / helpers ──────────────────────────────────────────────────────


def _ab(a_body=a_v1, *, dependent_params=None, name: str = "ab"):
    wf = Workflow(name=name)
    wf.add(a_body, name="a")
    wf.add(b, name="b", depends_on=["a"], dependent_params=dependent_params)
    return (wf).compile()


def _branchy(right_body):
    wf = Workflow(name="branchy", entry="route")
    wf.add(route, name="route")
    wf.add(left, name="left")
    wf.add(right_body, name="right")
    wf.branch("route", routes={"left": "left", "right": "right"})
    return (wf).compile()


def _loop(check_body):
    wf = Workflow(name="looping", entry="acc")
    wf.add(acc, name="acc")
    wf.add(check_body, name="check", depends_on=["acc"])
    wf.loop(body=["acc"], until="check", max_iters=3)
    return (wf).compile()


def _run(tmp_path: Path, *, fs=None):
    ws = Workspace(tmp_path / "ws", name="lab", fs=fs)
    return ws.add_project("p").add_experiment("e").add_run(params={"x": 1})


def _execute(run, compiled):
    with run.start() as ctx:
        result = asyncio.run(WorkflowRuntime().execute(compiled, run_context=ctx))
    return result


def _journal_file(run, execution_id: str = "e01") -> Path:
    return run.execution_dir(execution_id) / "workflow.json"


def _rewrite(run, mutate, execution_id: str = "e01") -> None:
    path = _journal_file(run, execution_id)
    doc = json.loads(path.read_text())
    mutate(doc)
    path.write_text(json.dumps(doc))


def read_resume_seeds(run, based_on: str, compiled) -> dict:
    """The seeds a RESUME based on *based_on* takes (the one seeding path)."""
    return dict(read_attempt_seeds(run, based_on, compiled).outputs)


def _json_output(run, value) -> dict:
    """Record fields for *value*, stored in *run*'s value store."""
    ref, encoding = ValueStore(run.values_dir()).put_encoded(value)
    return {"output_ref": ref, "output_encoding": encoding}


def _record(doc: dict, name: str) -> dict:
    return next(t for t in doc["task_configs"] if t["task_id"] == name)


class _Collect:
    def __init__(self) -> None:
        self.messages: list[str] = []

    def handle(self, record) -> None:
        self.messages.append(getattr(record, "message", str(record)))


def _collect_warnings(fn):
    from mollog import get_logger

    logger = get_logger(persistence.__name__)
    handler = _Collect()
    logger.add_handler(handler)
    try:
        value = fn()
    finally:
        logger.remove_handler(handler)
    return value, handler.messages


# ── writer ──────────────────────────────────────────────────────────────────


class TestOpenExecutionDocument:
    def test_v4_header(self, tmp_path: Path) -> None:
        run = _run(tmp_path)
        compiled = _ab()
        result = _execute(run, compiled)
        assert result.status == "succeeded"

        doc = read_journal(run, result.execution_id)
        assert doc is not None
        assert "schema_version" not in doc
        assert doc.keys() >= HEADER_KEYS
        assert doc["loops"] == doc["parallels"] == []
        assert doc["execution_id"] == "e01"
        assert doc["based_on_execution_id"] is None
        assert doc["selected_tasks"] is None
        assert doc["seeded_from"] == {}
        assert doc["workflow_hash"] == compiled.workflow_hash
        assert "workflow_id" not in doc
        assert doc["workflow_name"] == "ab"
        assert doc["started_at"] is not None
        assert doc["finished_at"] is not None
        assert {"status", "outputs", "error"}.isdisjoint(doc)

    def test_writes_into_the_given_directory(self, tmp_path: Path) -> None:
        run = _run(tmp_path)
        compiled = _ab()
        with run.start() as ctx:
            journal_dir = run.execution_dir(ctx.id)
            open_execution_document(journal_dir, execution_id=ctx.id, compiled=compiled)
            close_execution_document(journal_dir)
        doc = json.loads((journal_dir / "workflow.json").read_text())
        assert {_record(doc, "a")["status"], _record(doc, "b")["status"]} == {"pending"}

    def test_none_directory_is_a_no_op(self) -> None:
        open_execution_document(None, execution_id="e01", compiled=_ab())
        close_execution_document(None)


class TestMarkTaskStatus:
    def test_completion_flushes_synchronously_with_identity(
        self, tmp_path: Path, monkeypatch: pytest.MonkeyPatch
    ) -> None:
        monkeypatch.setattr(journal_writer, "WORKFLOW_JSON_MAX_STALENESS_S", 60)
        run = _run(tmp_path)
        compiled = _ab()
        with run.start() as ctx:
            journal_dir = run.execution_dir(ctx.id)
            open_execution_document(journal_dir, execution_id=ctx.id, compiled=compiled)
            try:
                mark_task_status(journal_dir, "a", "running")
                on_disk = json.loads((journal_dir / "workflow.json").read_text())
                assert _record(on_disk, "a")["status"] == "pending"

                fields = _json_output(run, 1)
                mark_task_status(
                    journal_dir,
                    "a",
                    "completed",
                    output=fields,
                    snapshot_key="k",
                    dependent_params_hash="p",
                )
                on_disk = json.loads((journal_dir / "workflow.json").read_text())
                record = _record(on_disk, "a")
                assert record["status"] == "completed"
                assert record["output_ref"] == fields["output_ref"]
                assert "outputs" not in record
                assert record["snapshot_key"] == "k"
                assert record["dependent_params_hash"] == "p"
            finally:
                close_execution_document(journal_dir)

    def test_failure_flushes_synchronously(
        self, tmp_path: Path, monkeypatch: pytest.MonkeyPatch
    ) -> None:
        monkeypatch.setattr(journal_writer, "WORKFLOW_JSON_MAX_STALENESS_S", 60)
        run = _run(tmp_path)
        with run.start() as ctx:
            journal_dir = run.execution_dir(ctx.id)
            open_execution_document(journal_dir, execution_id=ctx.id, compiled=_ab())
            try:
                mark_task_status(journal_dir, "a", "failed", error="RuntimeError: x")
                on_disk = json.loads((journal_dir / "workflow.json").read_text())
                assert _record(on_disk, "a")["status"] == "failed"
                assert _record(on_disk, "a")["error"] == "RuntimeError: x"
            finally:
                close_execution_document(journal_dir)

    def test_none_directory_is_a_no_op(self) -> None:
        mark_task_status(None, "a", "completed", output={"output_ref": "sha256:" + "0" * 64})

    def test_task_times_are_aware_utc_like_the_execution_record(self, tmp_path: Path) -> None:
        """The task timeline the web app draws lines up with execution.json (UTC)."""
        from datetime import UTC, datetime

        run = _run(tmp_path)
        with run.start() as ctx:
            journal_dir = run.execution_dir(ctx.id)
            open_execution_document(journal_dir, execution_id=ctx.id, compiled=_ab())
            try:
                mark_task_status(journal_dir, "a", "running")
                mark_task_status(journal_dir, "a", "completed")
            finally:
                close_execution_document(journal_dir)
        doc = json.loads((journal_dir / "workflow.json").read_text())
        record = _record(doc, "a")
        for stamp in (record["started_at"], record["finished_at"], doc["started_at"]):
            parsed = datetime.fromisoformat(stamp)
            assert parsed.utcoffset() is not None and parsed.utcoffset().total_seconds() == 0, stamp
            assert abs((datetime.now(UTC) - parsed).total_seconds()) < 60


class TestMarkWorkflowFinished:
    def test_closes_the_window_without_a_status(self, tmp_path: Path) -> None:
        run = _run(tmp_path)
        with run.start() as ctx:
            journal_dir = run.execution_dir(ctx.id)
            open_execution_document(journal_dir, execution_id=ctx.id, compiled=_ab())
            mark_task_status(journal_dir, "a", "completed")
            mark_workflow_finished(journal_dir, succeeded=True)
        doc = json.loads((journal_dir / "workflow.json").read_text())
        assert doc["finished_at"] is not None
        assert {"status", "outputs", "error"}.isdisjoint(doc)
        # The link a → b was running once a completed; success settles it.
        assert {link["status"] for link in doc["links"]} == {"completed"}

    def test_failure_leaves_running_links(self, tmp_path: Path) -> None:
        run = _run(tmp_path)
        with run.start() as ctx:
            journal_dir = run.execution_dir(ctx.id)
            open_execution_document(journal_dir, execution_id=ctx.id, compiled=_ab())
            mark_task_status(journal_dir, "a", "completed")
            mark_workflow_finished(journal_dir, succeeded=False)
        doc = json.loads((journal_dir / "workflow.json").read_text())
        assert doc["finished_at"] is not None
        assert "status" not in doc
        assert {link["status"] for link in doc["links"]} == {"running"}


# ── readers ─────────────────────────────────────────────────────────────────


class TestReadJournal:
    def test_reads_through_workspace_fs(self, tmp_path: Path) -> None:
        fs = CountingFileSystem(LocalFS())
        run = _run(tmp_path, fs=fs)
        compiled = _ab()
        _execute(run, compiled)

        fs.reset()
        doc = read_journal(run, "e01")
        assert doc is not None and doc["execution_id"] == "e01"
        assert fs.for_basename("workflow.json", "read_text") == 1
        assert fs.for_basename("workflow.json", "is_file") == 1

        fs.reset()
        assert read_journal(run, "e09") is None
        assert fs.for_basename("workflow.json", "read_text") == 0

        fs.reset()
        assert read_resume_seeds(run, "e01", compiled) == {"a": 1, "b": 11}
        assert fs.for_basename("workflow.json", "read_text") == 1

    @pytest.mark.parametrize("content", ["{not json", "[]", '"text"'])
    def test_malformed_or_non_object_is_none(self, tmp_path: Path, content: str) -> None:
        run = _run(tmp_path)
        with run.start() as ctx:
            eid = ctx.id
        path = _journal_file(run, eid)
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(content)
        assert read_journal(run, eid) is None

    def test_exported_from_molab_workflow(self) -> None:
        exported = set(molab.workflow.__all__)
        assert {"read_journal", "read_outputs", "read_attempt_seeds", "AttemptSeeds"} <= exported
        assert "read_resume_seeds" not in exported
        assert "compute_workflow_hash" in exported


def _header(eid: str) -> dict:
    """A complete journal header, as ``_initial_document`` writes one."""
    return {
        "execution_id": eid,
        "workflow_hash": None,
        "workflow_name": None,
        "based_on_execution_id": None,
        "selected_tasks": None,
        "seeded_from": {},
        "loops": [],
        "parallels": [],
        "started_at": "2026-01-01T00:00:00+00:00",
        "finished_at": None,
    }


def _hand_journal(run, tasks: list[dict], *, extra: dict | None = None) -> str:
    """Write a journal by hand; a task's ``value`` goes into the value store."""
    with run.start() as ctx:
        eid = ctx.id
    records = []
    for task in tasks:
        record = {key: value for key, value in task.items() if key != "value"}
        if "value" in task:
            record.update(_json_output(run, task["value"]))
        records.append(record)
    path = _journal_file(run, eid)
    path.parent.mkdir(parents=True, exist_ok=True)
    document = {**_header(eid), **(extra or {}), "task_configs": records, "links": []}
    path.write_text(json.dumps(document))
    return eid


class TestReadOutputs:
    @pytest.mark.parametrize("status", ["failed", "running", "pending"])
    def test_omits_non_completed(self, tmp_path: Path, status: str) -> None:
        run = _run(tmp_path)
        eid = _hand_journal(
            run,
            [
                {"task_id": "a", "status": "completed", "value": 1},
                {"task_id": "b", "status": status, "value": 2},
            ],
        )
        assert read_outputs(run, eid) == {"a": 1}

    @pytest.mark.parametrize("content", ["{not json", "[]"])
    def test_malformed_journal_is_empty(self, tmp_path: Path, content: str) -> None:
        run = _run(tmp_path)
        with run.start() as ctx:
            eid = ctx.id
        path = _journal_file(run, eid)
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(content)
        assert read_outputs(run, "e01") == {}

    def test_omits_unrecorded_and_missing_values_with_warning(self, tmp_path: Path) -> None:
        run = _run(tmp_path)
        eid = _hand_journal(
            run,
            [
                {"task_id": "a", "status": "completed", "value": 1},
                {
                    "task_id": "model",
                    "status": "completed",
                    "output_unrecordable": "Lock value is neither JSON-safe nor picklable",
                },
                {"task_id": "gone", "status": "completed", "output_ref": "sha256:" + "f" * 64},
            ],
        )
        outputs, messages = _collect_warnings(lambda: read_outputs(run, eid))
        assert outputs == {"a": 1}
        assert any("'model'" in m and "could not be recorded" in m for m in messages), messages
        assert any("'gone'" in m and "cannot be loaded" in m for m in messages), messages
        # The reader serves read-back (Run.get_result / RunSet) as well as
        # resume seeding: its warning must not speak of resume (arch-own-03d).
        assert not any("resume" in m or "recomputed" in m for m in messages), messages

    def test_a_journal_an_older_molab_stamped_is_refused(self, tmp_path: Path) -> None:
        run = _run(tmp_path)
        eid = _hand_journal(
            run, [{"task_id": "a", "status": "completed", "value": 1}], extra={"schema_version": 4}
        )
        with pytest.raises(WorkspaceFormatError, match="unknown schema_version"):
            read_outputs(run, eid)
        with pytest.raises(WorkspaceFormatError, match="unknown schema_version"):
            read_journal(run, eid)

    def test_a_journal_missing_a_header_key_is_refused(self, tmp_path: Path) -> None:
        run = _run(tmp_path)
        with run.start() as ctx:
            eid = ctx.id
        path = _journal_file(run, eid)
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(json.dumps({"task_configs": [], "links": []}))
        with pytest.raises(WorkspaceFormatError, match="missing execution_id"):
            read_journal(run, eid)

    def test_returns_poisoned_value(self, tmp_path: Path) -> None:
        run = _run(tmp_path)
        _execute(run, _ab())
        poison_node_output(run.run_dir, "e01", "a", 41)
        assert read_outputs(run, "e01") == {"a": 41, "b": 11}


class TestReadResumeSeeds:
    def test_no_predecessor_journal_is_empty(self, tmp_path: Path) -> None:
        run = _run(tmp_path)
        with run.start():
            pass
        assert read_resume_seeds(run, "e01", _ab()) == {}

    def test_matching_workflow_offers_every_output(self, tmp_path: Path) -> None:
        run = _run(tmp_path)
        compiled = _ab()
        _execute(run, compiled)
        assert read_resume_seeds(run, "e01", compiled) == {"a": 1, "b": 11}


# ── the seed gate ───────────────────────────────────────────────────────────


class TestVerifySeeds:
    def test_changed_upstream_drops_downstream(self, tmp_path: Path) -> None:
        run = _run(tmp_path)
        v1, v2 = _ab(a_v1), _ab(a_v2)
        assert v2.snapshots["b"].key == v1.snapshots["b"].key
        _execute(run, v1)
        assert read_resume_seeds(run, "e01", v1) == {"a": 1, "b": 11}
        seeds, messages = _collect_warnings(lambda: read_resume_seeds(run, "e01", v2))
        assert seeds == {}
        assert any("upstream 'a' is not verified" in message for message in messages), messages

    def test_changed_dependent_params_drops_task(self, tmp_path: Path) -> None:
        run = _run(tmp_path)
        v1 = _ab(dependent_params=params_v1)
        v2 = _ab(dependent_params=params_v2)
        assert v1.snapshots["b"].key == v2.snapshots["b"].key
        _execute(run, v1)
        seeds, messages = _collect_warnings(lambda: read_resume_seeds(run, "e01", v2))
        assert seeds == {"a": 1}
        assert any("dependent_params function changed" in m for m in messages), messages

    def test_unfired_branch_route_does_not_block(self, tmp_path: Path) -> None:
        run = _run(tmp_path)
        v1, v2 = _branchy(right_v1), _branchy(right_v2)
        assert v1.workflow_hash != v2.workflow_hash
        _execute(run, v1)
        assert _record(read_journal(run, "e01"), "right")["status"] == "pending"
        assert read_resume_seeds(run, "e01", v2) == {"left": "L"}

    def test_loop_back_edge_source_blocks_body(self, tmp_path: Path) -> None:
        run = _run(tmp_path)
        v1, v2 = _loop(check_v1), _loop(check_v2)
        assert v1.snapshots["acc"].key == v2.snapshots["acc"].key
        _execute(run, v1)
        # ``check`` routes (continue / exit): a branch task re-decides its
        # route on resume, so it is never a seed.
        assert read_resume_seeds(run, "e01", v1) == {"acc": 2}
        assert read_resume_seeds(run, "e01", v2) == {}

    def test_fast_path_trusts_matching_digest(self, tmp_path: Path) -> None:
        run = _run(tmp_path)
        compiled = _ab()
        _execute(run, compiled)

        _rewrite(run, lambda doc: _record(doc, "a").__setitem__("snapshot_key", "tampered"))
        assert read_resume_seeds(run, "e01", compiled) == {"a": 1, "b": 11}

        _rewrite(run, lambda doc: doc.__setitem__("workflow_hash", "sha256:" + "0" * 64))
        assert read_resume_seeds(run, "e01", compiled) == {}

    def test_filter_resume_seeds_is_removed(self) -> None:
        assert not hasattr(persistence, "filter_resume_seeds")


# ── writer ⟷ reader contract (moved from test_run_result_fallback.py) ───────


class TestWorkflowWriterContract:
    """The journal the writer produces is what both readers consume."""

    @staticmethod
    def _seed_pending_task(run, name: str) -> tuple[str, Path]:
        with run.start() as ctx:
            eid = ctx.id
        journal_dir = run.execution_dir(eid)
        path = journal_dir / "workflow.json"
        path.write_text(
            json.dumps(
                {
                    **_header(eid),
                    "task_configs": [{"task_id": name, "status": "pending"}],
                    "links": [],
                }
            )
        )
        return eid, journal_dir

    def test_both_readers_return_the_written_output(self, tmp_path: Path) -> None:
        run = _run(tmp_path)
        eid, journal_dir = self._seed_pending_task(run, "train")
        fields = _json_output(run, {"loss": 0.5})
        mark_task_status(journal_dir, "train", "completed", output=fields, snapshot_key="k")
        assert read_outputs(run, eid) == {"train": {"loss": 0.5}}
        assert run.get_result("train", execution_id=eid) == {"loss": 0.5}
        assert _record(read_journal(run, eid), "train")["outputs"] == {"loss": 0.5}

    def test_unrecorded_output_is_offered_by_neither_reader(self, tmp_path: Path) -> None:
        run = _run(tmp_path)
        eid, journal_dir = self._seed_pending_task(run, "train")
        mark_task_status(
            journal_dir,
            "train",
            "completed",
            output={"output_unrecordable": "Lock value is neither JSON-safe nor picklable"},
            snapshot_key="k",
        )
        assert read_outputs(run, eid) == {}
        assert run.get_result("train", execution_id=eid) is None


_LEGACY_JOURNAL_HELPERS = (
    "read_node_outputs",
    "last_resumable_execution_id",
    "seed_from_execution",
    "filter_resume_seeds",
    "write_initial_workflow_json",
    "_workflow_relpath",
    "_workflow_json_path",
)


def _imported_modules(path: Path) -> list[tuple[int, str]]:
    """Every ``(lineno, dotted name)`` *path* imports, from an AST scan."""
    out: list[tuple[int, str]] = []
    for node in ast.walk(ast.parse(path.read_text(encoding="utf-8"))):
        if isinstance(node, ast.Import):
            out.extend((node.lineno, alias.name) for alias in node.names)
        elif isinstance(node, ast.ImportFrom) and node.module:
            out.append((node.lineno, node.module))
            out.extend((node.lineno, f"{node.module}.{alias.name}") for alias in node.names)
    return out


class TestLegacyJournalHelpersRemoved:
    """The ``(run_dir, execution_id)`` journal helpers are gone, including the seed filter."""

    @pytest.mark.parametrize("name", _LEGACY_JOURNAL_HELPERS)
    def test_helper_is_absent(self, name: str) -> None:
        assert not hasattr(persistence, name)

    def test_no_importer_survives(self) -> None:
        repo = Path(__file__).resolve().parents[2]
        roots = (repo / "src" / "molab", repo / "tests")
        scanned = [
            path for root in roots for path in root.rglob("*.py") if "__pycache__" not in path.parts
        ]
        assert len(scanned) > 100
        banned = {f"molab.workflow._engine.persistence.{name}" for name in _LEGACY_JOURNAL_HELPERS}
        offenders = [
            f"{path.relative_to(repo)}:{lineno}: {module}"
            for path in scanned
            for lineno, module in _imported_modules(path)
            if module in banned
        ]
        assert not offenders, "legacy journal helper still imported:\n  " + "\n  ".join(offenders)


def _progress_workflow(*, limit=5, fail_at=None, fail_element=None):
    wf = Workflow(name="progress", entry="sample")

    @wf.task
    def sample(value: int | None = None) -> int:
        n = (value or 0) + 1
        if n == fail_at:
            raise ValueError("sampling failed")
        return n

    @wf.task(depends_on=["sample"])
    def converged(sample: int) -> tuple[int, Next]:
        return sample, Next("exit" if sample == 3 else "continue")

    @wf.task
    def temperatures(value: int) -> list[int]:
        return list(range(value))

    @wf.task
    def equilibrate(value: int) -> int:
        if value == fail_element:
            raise ValueError("element failed")
        return value

    @wf.task
    def collect(values: list[int]) -> int:
        return sum(values)

    wf.loop(
        body=["sample", "converged"], until="converged", max_iters=limit, on_exit="temperatures"
    )
    wf.parallel(map_over="temperatures", body="equilibrate", join="collect", max_concurrency=2)
    return wf.compile()


def test_progress_from_creation_through_exit(tmp_path: Path) -> None:
    run = _run(tmp_path)
    compiled = _progress_workflow()
    directory = tmp_path / "initial"
    open_execution_document(directory, execution_id="e01", compiled=compiled)
    close_execution_document(directory)
    initial = json.loads((directory / "workflow.json").read_text())
    graph = compiled.to_graph_ir()
    assert initial["loops"] == [dict(graph.loops[0].model_dump(mode="json"), iterations=[])]
    assert initial["parallels"] == [
        dict(
            graph.parallels[0].model_dump(mode="json"),
            width=None,
            elements={"pending": 0, "running": 0, "completed": 0, "failed": 0},
        )
    ]
    _execute(run, compiled)
    doc = read_journal(run, "e01")
    iterations = doc["loops"][0]["iterations"]
    assert [it["index"] for it in iterations] == [1, 2, 3]
    assert [it["route"] for it in iterations] == ["continue", "continue", "exit"]
    for it in iterations:
        assert it["status"] == "completed" and not it["forced_exit"]
        assert it["started_at"] <= it["finished_at"]
        assert it["tasks"] == {"sample": "completed", "converged": "completed"}
    assert _record(doc, "converged")["route"] == "exit"
    assert doc["parallels"][0]["width"] == 3
    assert doc["parallels"][0]["elements"] == {
        "pending": 0,
        "running": 0,
        "completed": 3,
        "failed": 0,
    }


def test_forced_iteration(tmp_path: Path) -> None:
    from molab.workflow.types import LoopMaxItersExceeded

    run = _run(tmp_path)
    with pytest.warns(LoopMaxItersExceeded):
        _execute(run, _progress_workflow(limit=2))
    iterations = read_journal(run, "e01")["loops"][0]["iterations"]
    assert [(it["route"], it["forced_exit"]) for it in iterations] == [
        ("continue", False),
        ("exit", True),
    ]


def test_failed_iteration(tmp_path: Path) -> None:
    run = _run(tmp_path)
    assert _execute(run, _progress_workflow(fail_at=2)).status == "failed"
    doc = read_journal(run, "e01")
    first, failed = doc["loops"][0]["iterations"]
    assert first["status"] == "completed"
    assert failed["status"] == "failed" and failed["finished_at"]
    assert failed["route"] is None and not failed["forced_exit"]
    assert failed["tasks"] == {"sample": "failed", "converged": "pending"}
    assert doc["parallels"][0]["width"] is None


def test_failed_parallel(tmp_path: Path) -> None:
    from molab.workflow import ParallelExecutionError

    run = _run(tmp_path)
    with pytest.raises(ParallelExecutionError):
        _execute(run, _progress_workflow(fail_element=1))
    doc = read_journal(run, "e01")
    assert _record(doc, "equilibrate")["status"] == "failed"
    assert doc["parallels"][0]["elements"] == {
        "pending": 0,
        "running": 0,
        "completed": 2,
        "failed": 1,
    }


def test_nested_loop_iterations(tmp_path: Path) -> None:
    wf = Workflow(name="nested", entry="outer")

    @wf.task
    def outer(value: int = 0) -> int:
        return value

    @wf.task
    def inner(value: int) -> int:
        return value + 1

    @wf.task(depends_on=["inner"])
    def inner_check(inner: int) -> tuple[int, Next]:
        return inner, Next("exit" if inner % 2 == 0 else "continue")

    @wf.task
    def outer_check(value: int) -> tuple[int, Next]:
        return value, Next("exit" if value == 4 else "continue")

    wf.control("outer", "inner")
    wf.loop(body=["outer", "inner", "inner_check"], until="outer_check", max_iters=2)
    wf.loop(body=["inner"], until="inner_check", max_iters=2, on_exit="outer_check")
    run = _run(tmp_path)
    _execute(run, wf.compile())
    outer_loop, inner_loop = read_journal(run, "e01")["loops"]
    assert [it["route"] for it in outer_loop["iterations"]] == ["continue", "exit"]
    assert [it["index"] for it in outer_loop["iterations"]] == [1, 2]
    assert [it["index"] for it in inner_loop["iterations"]] == [1, 2, 3, 4]
    assert [it["route"] for it in inner_loop["iterations"]] == ["continue", "exit"] * 2
    for it in outer_loop["iterations"]:
        assert it["tasks"] == dict.fromkeys(outer_loop["body"], "completed")


def test_progress_during_execution(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    run = _run(tmp_path)
    snapshots = []
    put = journal_writer._put_journal

    def capture(directory, doc):
        put(directory, doc)
        snapshots.append(json.loads((directory / "workflow.json").read_text()))

    monkeypatch.setattr(journal_writer, "_put_journal", capture)
    monkeypatch.setattr(journal_writer, "WORKFLOW_JSON_MAX_STALENESS_S", 0)
    _execute(run, _progress_workflow())
    running = next(
        doc["loops"][0]["iterations"][-1]
        for doc in snapshots
        if _record(doc, "sample")["status"] == "running"
    )
    assert running["route"] is running["finished_at"] is None
    assert running["status"] == "running"
    assert running["tasks"] == {"sample": "running", "converged": "pending"}
    counts = [
        doc["parallels"][0]["elements"]
        for doc in snapshots
        if doc["parallels"][0]["width"] is not None
    ]
    assert all(sum(row.values()) == 3 and row["running"] <= 2 for row in counts)
    assert counts[0]["pending"] == 3
    assert {row["completed"] for row in counts} == {0, 1, 2, 3}


@pytest.mark.parametrize(
    ("key", "field"), [("loops", "iterations"), ("parallels", "elements"), ("parallels", "width")]
)
def test_declaration_without_progress_is_refused(tmp_path: Path, key: str, field: str) -> None:
    run = _run(tmp_path)
    _execute(run, _progress_workflow())
    _rewrite(run, lambda doc: doc[key][0].pop(field))
    with pytest.raises(WorkspaceFormatError, match=key):
        read_journal(run, "e01")
