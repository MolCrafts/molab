"""Registered files are assets of a scope, not rows on an attempt."""

from __future__ import annotations

import json
from concurrent.futures import ThreadPoolExecutor, as_completed
from pathlib import Path

from molab.workspace import Workspace
from molab.workspace.asset_repository import assets_produced_by


class TestAssetLivesWithItsRecord:
    def test_bytes_live_with_the_asset_record_and_nothing_indexes_them(
        self, tmp_path: Path
    ) -> None:
        ws = Workspace(root=tmp_path / "lab", name="Test")
        run = ws.add_project("demo").add_experiment("baseline").add_run(params={"seed": 0})
        with run.start() as ctx:
            ctx.register({"loss": 0.1}, title="metrics.json")
            ctx.checkpoint("epoch1", data={"step": 1})
        root = Path(str(ws.root))
        execution = json.loads(
            (Path(run.run_dir) / "executions" / "e01" / "execution.json").read_text()
        )
        assert "artifacts" not in execution
        assert not (root / "catalog").exists()
        assert not list(root.rglob("artifact.json"))
        assert list(Path(run.run_dir).rglob("asset.json")) == []
        assert list(Path(str(run.experiment.experiment_dir)).glob("assets/*/asset.json"))
        assert (Path(run.run_dir) / "executions" / "e01" / "checkpoints" / "epoch1.json").is_file()


class TestAssetContent:
    def test_parallel_registers_all_land(self, tmp_path: Path) -> None:
        ws = Workspace(tmp_path / "lab", name="Test")
        run = ws.add_project("p").add_experiment("e").add_run()
        n = 20
        with run.start() as ctx, ThreadPoolExecutor(max_workers=4) as pool:
            futures = [
                pool.submit(lambda i=i: ctx.register({"i": i}, title=f"a{i}.json"))
                for i in range(n)
            ]
            results = [future.result() for future in as_completed(futures)]
            execution_id = ctx.id
        assert len(results) == n
        assert len(assets_produced_by(ws, execution_id, run_id=run.id)) == n


class TestProducer:
    def test_active_task_is_the_origin_task(self, tmp_path: Path) -> None:
        ws = Workspace(tmp_path / "lab", name="Test")
        run = ws.add_project("p").add_experiment("e").add_run()
        with run.start() as ctx:
            ctx.set_active_task("train")
            asset = ctx.register({"x": 1}, title="m.json")
        assert asset.origin.task == "train"


class TestScopeAssets:
    def test_an_experiment_import_stays_on_that_experiment(
        self, workspace, experiment, tmp_path: Path
    ) -> None:
        source = tmp_path / "hello.txt"
        source.write_bytes(b"hello\n")
        asset = experiment.assets.import_asset("d", source)
        assert asset.id in {item.id for item in experiment.assets.list()}
        assert asset.id not in {item.id for item in workspace.assets.list()}
