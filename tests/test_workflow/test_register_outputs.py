"""RegisterAsset promotion — a task output becomes an asset ref.

A body writes under ``ctx.workdir`` and returns ``ctx.register`` /
``RegisterAsset``. The engine registers the file and records
``molab:asset/<id>``. A later task receives the payload path. The working
file stays under ``out/<task>/``. A cache hit returns that ref and does not
register again. A metric return is not an asset (``test_task_metrics``).
"""

from __future__ import annotations

import json
from pathlib import Path

import pytest

from molab.workflow import (
    RegisterAsset,
    TaskContext,
    Workflow,
    WorkflowRuntime,
)
from molab.workspace import Workspace
from molab.workspace.asset_repository import AssetRepository, assets_produced_by
from molab.workspace.domain import ExecutionMode, ExecutionOrigin
from molab.workspace.execution_dirs import OUT


def _new_run(tmp_path: Path, params: dict | None = None):
    ws = Workspace(tmp_path / "lab")
    return ws.add_project(name="p").add_experiment(name="e").add_run(params=params or {})


def _produced(run, execution_id: str):
    workspace = run.experiment.project.workspace
    return [
        asset
        for asset in assets_produced_by(workspace, execution_id, run_id=run.id)
        if isinstance(asset.origin, ExecutionOrigin) and asset.origin.run_id == run.id
    ]


class TestPromoteRegisterAsset:
    @pytest.mark.asyncio
    async def test_returned_marker_records_the_asset_ref(self, tmp_path: Path) -> None:
        captured: dict[str, Path] = {}
        wf = Workflow(name="reg")

        @wf.task
        async def export(ctx: TaskContext) -> dict:
            out = ctx.workdir / "system.data"
            out.write_text("atoms")
            captured["scratch"] = out
            return {"data": RegisterAsset(out, title="system", mime="chemical/x-lammps-data")}

        @wf.task(depends_on=["export"])
        async def consume(data: Path) -> str:
            return data.read_text(encoding="utf-8")

        run = _new_run(tmp_path)
        with run.start() as ctx:
            result = await WorkflowRuntime().execute((wf).compile(), run_context=ctx)

        assert result.status == "succeeded"
        eid = run.executions[-1].id
        (asset,) = _produced(run, eid)
        assert result.outputs["export"]["data"] == asset.ref
        assert asset.ref.startswith("molab:asset/")
        assert asset.title == "system"
        assert asset.media_type == "chemical/x-lammps-data"
        assert isinstance(asset.origin, ExecutionOrigin)
        assert asset.origin.task == "export"
        scratch = captured["scratch"]
        assert scratch.parent.name == "export"
        assert OUT.name in scratch.parts
        assert scratch.read_text(encoding="utf-8") == "atoms"
        assert Path(run.asset_path(asset.id)).read_text(encoding="utf-8") == "atoms"
        assert [item.id for item in run.experiment.assets.list()] == [asset.id]
        assert result.outputs["consume"] == "atoms"

    @pytest.mark.asyncio
    async def test_unreturned_in_memory_bytes_still_register(self, tmp_path: Path) -> None:
        wf = Workflow(name="pending")

        @wf.task
        async def export(ctx: TaskContext) -> int:
            ctx.register(b"side", title="side.txt")
            return 1

        run = _new_run(tmp_path)
        with run.start() as ctx:
            result = await WorkflowRuntime().execute((wf).compile(), run_context=ctx)

        assert result.outputs["export"] == 1
        eid = run.executions[-1].id
        (asset,) = [item for item in _produced(run, eid) if item.title == "side.txt"]
        assert Path(run.asset_path(asset.id)).read_text(encoding="utf-8") == "side"
        assert (
            Path(run.run_dir) / "executions" / eid / OUT.name / "export" / "side.txt"
        ).read_text() == "side"

    @pytest.mark.asyncio
    async def test_cache_hit_and_fresh_rerun_keep_one_asset(self, tmp_path: Path) -> None:
        """A hit returns the stored ref (the node cache holds the ref string, not
        bytes) and restores no file; a fresh rerun registers the same bytes
        again and gets the same ref. A scalar marker return is the ref."""
        counters = {"export": 0}
        wf = Workflow(name="asset-cache")

        @wf.task
        async def export(ctx: TaskContext) -> RegisterAsset:
            counters["export"] += 1
            out = ctx.workdir / "portrait.png"
            out.write_bytes(b"png")
            return ctx.register(out, title="portrait", mime="image/png")

        compiled = (wf).compile()
        run = _new_run(tmp_path)
        with run.start() as ctx:
            first = await WorkflowRuntime().execute(compiled, run_context=ctx)
        with run.start(mode=ExecutionMode.RERUN) as ctx:
            hit = await WorkflowRuntime().execute(compiled, run_context=ctx)
        with run.start(mode=ExecutionMode.RERUN, bypass_cache=True) as ctx:
            fresh = await WorkflowRuntime().execute(compiled, run_context=ctx)

        assert hit.status == fresh.status == "succeeded"
        assert counters["export"] == 2
        assets = run.experiment.assets.list()
        assert [asset.title for asset in assets] == ["portrait"]
        ref = assets[0].ref
        assert ref.startswith("molab:asset/")
        assert first.outputs["export"] == hit.outputs["export"] == fresh.outputs["export"] == ref
        assert Path(run.asset_path(assets[0].id)).read_bytes() == b"png"
        assert _produced(run, "e02") == []
        stored = [
            json.loads(path.read_text(encoding="utf-8"))
            for path in (run.machine_dir() / "cache").glob("*.json")
        ]
        assert stored
        assert all(entry["result"]["result"] == ref for entry in stored)
        assert not (run.execution_dir("e02") / OUT.name / "export" / "portrait.png").exists()

    @pytest.mark.asyncio
    async def test_register_failure_fails_the_task(self, tmp_path: Path, monkeypatch) -> None:
        def boom(self, source: object, **kwargs: object) -> None:
            del self, source, kwargs
            raise RuntimeError("library down")

        monkeypatch.setattr(AssetRepository, "register", boom)
        wf = Workflow(name="asset-fail")

        @wf.task
        async def export(ctx: TaskContext) -> dict:
            out = ctx.workdir / "portrait.png"
            out.write_bytes(b"png")
            return {"file": ctx.register(out, title="portrait", mime="image/png")}

        run = _new_run(tmp_path)
        with run.start() as ctx:
            result = await WorkflowRuntime().execute((wf).compile(), run_context=ctx)

        assert result.status == "failed"
        assert run.experiment.assets.list() == []
