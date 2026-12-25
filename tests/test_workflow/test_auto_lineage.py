"""Asset lineage follows ``run.inputs``.

An asset produced by a run points at the asset ids that run named as inputs.
``lineage.ancestors`` / ``lineage.descendants`` walk that edge (traversal is
owned by ``tests/test_workspace/test_lineage.py``; this pins the engine path).
"""

from __future__ import annotations

from pathlib import Path

from molab.workflow import TaskContext, Workflow
from molab.workspace import Workspace
from molab.workspace.asset_repository import assets_produced_by
from molab.workspace.assets import lineage
from molab.workspace.domain import ExecutionOrigin


def _workspace(tmp_path: Path) -> Workspace:
    ws = Workspace(tmp_path / "lab", name="lab")
    ws.materialize()
    return ws


def _produced(run, execution_id: str | None = None):
    workspace = run.experiment.project.workspace
    execution_id = execution_id or run.executions[-1].id
    found = [
        asset
        for asset in assets_produced_by(workspace, execution_id, run_id=run.id)
        if isinstance(asset.origin, ExecutionOrigin) and asset.origin.run_id == run.id
    ]
    assert found, f"no asset registered on {run.id}"
    return found


def _chain(title: str) -> Workflow:
    wf = Workflow(name="chain")

    @wf.task
    async def measure(ctx: TaskContext) -> dict:
        out = ctx.workdir / f"{title}.txt"
        out.write_text(title)
        return {"file": ctx.register(out, title=title)}

    return wf


class TestRunInputLineage:
    def test_an_asset_the_engine_registers_names_the_run_inputs(self, tmp_path: Path) -> None:
        ws = _workspace(tmp_path)
        project = ws.add_project("p")
        left = tmp_path / "left.txt"
        right = tmp_path / "right.txt"
        left.write_text("L", encoding="utf-8")
        right.write_text("R", encoding="utf-8")
        left_asset = project.assets.import_asset("left", left)
        right_asset = project.assets.import_asset("right", right)
        run = project.add_experiment("e").add_run(inputs=(left_asset.id, right_asset.id))
        run.execute(_chain("join"))

        (leaf,) = _produced(run)
        assert isinstance(leaf.origin, ExecutionOrigin)
        assert leaf.origin.task == "measure"
        assert lineage.ancestors(ws, leaf.id) == {left_asset.id, right_asset.id}
        assert lineage.descendants(ws, left_asset.id) == {leaf.id}


def test_external_input_binding_and_cache_follow_content(tmp_path: Path) -> None:
    ws = _workspace(tmp_path)
    project = ws.add_project("p")
    path = tmp_path / "source"
    path.mkdir()
    member = path / "sample"
    member.write_text("first")
    linked = project.link_asset("raw", path)
    run = project.add_experiment("exp").add_run(inputs=(linked.id,))
    wf = Workflow(name="read")

    @wf.task
    def read(ctx: TaskContext, raw: Path, inputs: tuple[Path, ...]) -> dict:
        assert inputs == (raw,) == (path,)
        result = ctx.workdir / "summary"
        result.write_text((raw / "sample").read_text().upper())
        return {"summary": ctx.register(result, title="summary")}

    compiled = wf.compile()
    run.execute(compiled)
    (first,) = _produced(run)
    assert lineage.ancestors(ws, first.id) == {linked.id}
    member.write_text("second")
    assert project.link_asset("raw", path).id == linked.id
    run.execute(compiled, rerun=True)
    (second,) = _produced(run)
    assert second.id == first.id and second.content != first.content
    assert Path(run.asset_path(second.id)).read_text(encoding="utf-8") == "SECOND"
