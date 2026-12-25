"""Real filesystem/API regressions found by the PBIX harness replay."""

from pathlib import Path

import pytest

from molab.workflow import Workflow
from molab.workspace.asset_repository import assets_produced_by

pytestmark = pytest.mark.integration


def test_outputs_and_downloads_are_bounded_by_run_identity(served, fresh_run) -> None:
    ws, experiment, first = fresh_run
    sibling = ws.get_project("p").add_experiment("other").add_run(params={"x": 2})
    assets = []
    for run in (first, sibling):
        with run.start() as ctx:
            assets.append(ctx.register({"run": run.id}, title="metrics.json"))
            ctx.mark_succeeded()
    assert first.executions[0].id == sibling.executions[0].id == "e01"
    assert [a.id for a in assets_produced_by(ws, "e01", run_id=first.id)] == [assets[0].id]
    prefix = f"/api/projects/{experiment.project.id}/experiments/{experiment.id}/runs/{first.id}/executions/e01"
    with served(ws) as client:
        response = client.get(prefix + "/outputs")
        own = client.get(prefix + f"/assets/{assets[0].id}/content")
        other = client.get(prefix + f"/assets/{assets[1].id}/content")
    assert response.status_code == 200, response.text
    assert [a["id"] for a in response.json()["assets"]] == [assets[0].id]
    assert own.status_code == 200
    assert other.status_code == 404


def test_source_preview_separates_declared_and_historical_runs(served, fresh_run) -> None:
    ws, experiment, _run = fresh_run
    experiment.add_run(params={"model": "wet"})
    workflow = Workflow(name="preview")

    @workflow.task
    def sample() -> int:
        return 1

    script = Path(experiment.resolve()) / "workflow.py"
    script.write_text(f"""from molab import Workspace, Workflow
wf = Workflow(name="preview")
@wf.task
def sample(): return 1
if __name__ == "__main__":
    ws = Workspace({str(ws.root)!r})
    ws.get_project("p").get_experiment("e").run(wf, params={{"model": ["dry"]}})
""")
    experiment.bind_workflow(
        "code",
        entrypoint="workflow.py:wf",
        document=workflow.compile().to_graph_ir().model_dump(mode="json"),
    )
    before = {path: path.read_bytes() for path in Path(ws.root).rglob("index.md")}
    url = f"/api/projects/{experiment.project.id}/experiments/{experiment.id}/workflow/dry-run"
    with served(ws) as client:
        response = client.get(url + "?source=code")
        stored = client.get(url + "?source=stored")
    assert response.status_code == 200, response.text
    assert response.json()["source"] == "code"
    assert response.json()["runs"] == [{"params": {"model": "dry"}}]
    assert len(response.json()["registeredRuns"]) == 2
    assert stored.json()["source"] == "stored"
    assert len(stored.json()["runs"]) == 2
    assert {path: path.read_bytes() for path in Path(ws.root).rglob("index.md")} == before


def test_source_preview_works_when_a_project_is_served(fresh_run) -> None:
    """A project-scoped serve previews a script that names its hosts from the workspace."""
    from fastapi.testclient import TestClient

    from molab.server.app import create_app
    from molab.server.dependencies import set_workspace_path_override

    ws, experiment, _run = fresh_run
    workflow = Workflow(name="preview")

    @workflow.task
    def sample() -> int:
        return 1

    script = Path(experiment.resolve()) / "workflow.py"
    script.write_text(f"""from molab import Workspace, Workflow
wf = Workflow(name="preview")
@wf.task
def sample(): return 1
Workspace({str(ws.root)!r}).get_project("p").get_experiment("e").define(wf, params={{"model": ["dry"]}})
""")
    experiment.bind_workflow(
        "code",
        entrypoint="workflow.py:wf",
        document=workflow.compile().to_graph_ir().model_dump(mode="json"),
    )
    url = f"/api/projects/-/experiments/{experiment.id}/workflow/dry-run?source=code"
    set_workspace_path_override(Path(str(experiment.project.resolve())))
    try:
        with TestClient(create_app(serve_static=False)) as client:
            response = client.get(url)
    finally:
        set_workspace_path_override(None)
    assert response.status_code == 200, response.text
    assert response.json()["source"] == "code"
    assert response.json()["runs"] == [{"params": {"model": "dry"}}]
