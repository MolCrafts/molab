"""Workflow-document route HTTP contracts (the free-layout canvas write-back)."""

from __future__ import annotations

from collections.abc import Callable
from pathlib import Path

from fastapi.testclient import TestClient

from molab.workflow import (
    Task,
    TaskContext,
    Workflow,
    default_binding_registry,
)
from molab.workspace import Experiment, Run, Workspace

ServedFactory = Callable[..., TestClient]
RunFixture = tuple[Workspace, Experiment, Run]


DOC_A = {
    "workflow_id": "workflow_00000000",
    "name": "constant_add",
    "task_configs": [
        {"task_id": "a", "task_type": "core.constant", "config": {"value": 2}, "status": "pending"},
        {"task_id": "b", "task_type": "core.constant", "config": {"value": 3}, "status": "pending"},
        {"task_id": "c", "task_type": "core.add", "config": {}, "status": "pending"},
    ],
    "links": [
        {"source": "a", "target": "c", "mapping": {}, "status": "pending"},
        {"source": "b", "target": "c", "mapping": {}, "status": "pending"},
    ],
    "metadata": {"label": None, "description": None, "tags": [], "custom": {}},
}
BAD_DOC = {
    **DOC_A,
    "links": [
        *DOC_A["links"],
        {"source": "ghost", "target": "c", "mapping": {}, "status": "pending"},
    ],
}
GRAPH = {"name": "g", "tasks": [{"task_id": "t", "task_type": "core.constant"}], "edges": []}


def _workflow_url(exp: Experiment) -> str:
    return f"/api/projects/{exp.project.id}/experiments/{exp.id}/workflow"


def _reload(ws: Workspace, exp: Experiment) -> Experiment:
    return Workspace(ws.root).get_project(exp.project.id).get_experiment(exp.id)


def _compiled():
    class Step(Task):
        async def execute(self, ctx: TaskContext) -> int:
            return 1

    return (Workflow(name="memo").add(Step(), name="step")).compile()


class TestPutWorkflowDocument:
    """``put_workflow_document``: validate, normalize, persist an IR document."""

    def test_put_then_get_round_trips(
        self,
        served: ServedFactory,
        fresh_run: RunFixture,
        echo_document: dict[str, object],
    ) -> None:
        ws, exp, _run = fresh_run
        with served(ws) as client:
            put = client.put(_workflow_url(exp), json={"document": echo_document})
            got = client.get(_workflow_url(exp))
        assert put.status_code == 200, put.text
        document = put.json()["document"]
        assert [task["task_id"] for task in document["task_configs"]] == ["echo"]
        assert got.status_code == 200, got.text
        assert got.json()["document"] == document

    def test_an_unregistered_task_type_is_400(
        self,
        served: ServedFactory,
        fresh_run: RunFixture,
        echo_document: dict[str, object],
    ) -> None:
        ws, exp, _run = fresh_run
        invalid = dict(echo_document)
        invalid["task_configs"] = [
            {"task_id": "echo", "task_type": "arch_own_unregistered", "config": {}}
        ]
        with served(ws, raise_server_exceptions=False) as client:
            response = client.put(_workflow_url(exp), json={"document": invalid})
        assert response.status_code == 400, response.text

    def test_get_without_document_is_404(
        self, served: ServedFactory, fresh_run: RunFixture
    ) -> None:
        ws, exp, _run = fresh_run
        with served(ws) as client:
            response = client.get(_workflow_url(exp))
        assert response.status_code == 404

    def test_code_put_without_flag_is_409(
        self, served: ServedFactory, fresh_run: RunFixture
    ) -> None:
        ws, exp, _run = fresh_run
        exp.bind_workflow("code", entrypoint="train.py:build", document=GRAPH)
        entity = (exp.experiment_dir / "index.md").read_bytes()
        ir = (exp.experiment_dir / "workflow.ir.json").read_bytes()
        with served(ws, raise_server_exceptions=False) as client:
            response = client.put(_workflow_url(exp), json={"document": DOC_A})
        assert response.status_code == 409, response.text
        assert response.json()["error"]["details"]["workflow_kind"] == "code"
        assert (exp.experiment_dir / "index.md").read_bytes() == entity
        assert (exp.experiment_dir / "workflow.ir.json").read_bytes() == ir

    def test_code_put_convert_to_document(
        self, served: ServedFactory, fresh_run: RunFixture
    ) -> None:
        ws, exp, _run = fresh_run
        exp.bind_workflow("code", entrypoint="train.py:build", document=GRAPH)
        with served(ws) as client:
            response = client.put(
                _workflow_url(exp),
                json={"document": DOC_A, "convertToDocument": True},
            )
        assert response.status_code == 200, response.text
        bound = _reload(ws, exp)
        assert bound.workflow_kind == "document"

    def test_bad_doc_is_400_and_writes_nothing(
        self, served: ServedFactory, fresh_run: RunFixture
    ) -> None:
        ws, exp, _run = fresh_run
        entity = (exp.experiment_dir / "index.md").read_bytes()
        with served(ws, raise_server_exceptions=False) as client:
            response = client.put(_workflow_url(exp), json={"document": BAD_DOC})
        assert response.status_code == 400, response.text
        assert (exp.experiment_dir / "index.md").read_bytes() == entity
        assert _reload(ws, exp).workflow_kind is None

    def test_put_clears_binding_memo(self, served: ServedFactory, fresh_run: RunFixture) -> None:
        ws, exp, _run = fresh_run
        default_binding_registry.clear()
        default_binding_registry.bind(exp, _compiled())
        with served(ws) as client:
            response = client.put(_workflow_url(exp), json={"document": DOC_A})
        assert response.status_code == 200, response.text
        assert default_binding_registry.for_experiment(exp) is None


class TestGetWorkflowDocument:
    def test_legacy_workflow_json_is_404(self, served, fresh_run) -> None:
        ws, exp, _run = fresh_run
        (exp.experiment_dir / "workflow.json").write_text("{}", encoding="utf-8")
        with served(ws) as client:
            response = client.get(_workflow_url(exp))
        assert response.status_code == 404


def _three_tasks():
    wf = Workflow(name="pbix")

    @wf.task
    async def monomers() -> int:
        return 1

    @wf.task
    async def pack() -> int:
        return 1

    @wf.task(depends_on=["monomers", "pack"])
    async def equilibrate(monomers: int, pack: int) -> int:
        return monomers + pack

    return (wf).compile()


class TestDryRunWorkflow:
    """``dry_run_workflow_document``: walk the stored IR, import nothing, write nothing."""

    def test_a_code_experiment_is_walked_from_its_stored_graph(
        self, served: ServedFactory, fresh_run: RunFixture
    ) -> None:
        ws, exp, run = fresh_run
        # The entrypoint names a file that does not exist: the route must not import it.
        exp.bind_workflow(
            "code",
            entrypoint="missing.py:build",
            document=_three_tasks().to_graph_ir().model_dump(mode="json"),
        )
        before = sorted(str(p) for p in Path(str(ws.root)).rglob("*"))
        with served(ws) as client:
            response = client.get(f"{_workflow_url(exp)}/dry-run")
        assert response.status_code == 200, response.text
        assert response.json() == {
            "experiment": {"id": exp.id, "name": "e", "path": "projects/p/experiments/e"},
            "workflow": {"name": "pbix"},
            "source": "stored",
            "definitionHash": exp.metadata.definition_hash,
            "workflowHash": None,
            "entrypoint": "missing.py:build",
            "registeredRuns": [{"params": {"x": 1}}],
            "waves": [["monomers", "pack"], ["equilibrate"]],
            "branches": [],
            "runs": [{"params": {"x": 1}}],
            "tasks": [
                {"name": "monomers", "dependsOn": []},
                {"name": "pack", "dependsOn": []},
                {"name": "equilibrate", "dependsOn": ["monomers", "pack"]},
            ],
        }
        assert run.executions == []
        assert sorted(str(p) for p in Path(str(ws.root)).rglob("*")) == before

    def test_without_a_document_it_is_404(
        self, served: ServedFactory, fresh_run: RunFixture
    ) -> None:
        ws, exp, _run = fresh_run
        with served(ws) as client:
            response = client.get(f"{_workflow_url(exp)}/dry-run")
        assert response.status_code == 404

    def test_a_graph_that_does_not_compile_is_400(
        self, served: ServedFactory, fresh_run: RunFixture
    ) -> None:
        ws, exp, _run = fresh_run
        snapshot = _three_tasks().to_graph_ir().model_dump(mode="json")
        snapshot["tasks"][0]["depends_on"] = ["ghost"]
        exp.bind_workflow("code", entrypoint="missing.py:build", document=snapshot)
        with served(ws, raise_server_exceptions=False) as client:
            response = client.get(f"{_workflow_url(exp)}/dry-run")
        assert response.status_code == 400, response.text
        assert "ghost" in response.json()["error"]["message"]
