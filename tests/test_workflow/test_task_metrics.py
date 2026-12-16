"""``TaskContext.metrics``, the task tag, node-cache replay and the producer tag (D93).

Under an execution a task body writes through the execution's own metrics
writer: live, tagged ``tags.task``. The node cache stores a task's records
beside its result and replays them on a hit, tagged ``replayed_from``.
Without molab the body gets an in-memory ``BufferedMetrics``. An asset
records the task that registered it even when same-level tasks run in parallel.
"""

from __future__ import annotations

import asyncio
import json
import os
import subprocess
import sys
from pathlib import Path

import pytest

from molab.plugins.metrics import read_run_metrics
from molab.workflow import Next, TaskContext, Workflow, WorkflowRuntime
from molab.workflow._engine import node_cache
from molab.workflow.cache import Caching
from molab.workspace import Workspace, tracking_state
from molab.workspace.asset_repository import assets_produced_by
from molab.workspace.domain import ExecutionMode, ExecutionOrigin
from molab.workspace.tracked_metrics import BufferedMetrics, TrackedMetrics


def _new_run(tmp_path: Path):
    ws = Workspace(tmp_path / "lab")
    return ws.add_project(name="p").add_experiment(name="e").add_run(params={})


def _records(run, execution_id: str) -> list[dict]:
    return read_run_metrics(run.execution_dir(execution_id)).records


class _SpyCache(Caching):
    """A ``Caching`` that keeps every payload it was asked to put."""

    def __init__(self, store_dir: Path, *, strip_metrics: bool = False) -> None:
        super().__init__(store_dir=store_dir)
        self.puts: list[dict] = []
        self._strip = strip_metrics

    def put(self, snapshot, inputs, result) -> None:
        self.puts.append(result)
        if self._strip:
            result = {k: v for k, v in result.items() if k not in {"metrics", "producer_execution"}}
        super().put(snapshot, inputs, result)


def _metric_workflow(counter: dict[str, int]) -> Workflow:
    wf = Workflow(name="metrics")

    @wf.task
    def train(ctx: TaskContext) -> int:
        counter["train"] += 1
        for step in range(3):
            ctx.metrics.scalar("loss", 1.0 / (step + 1), step)
        ctx.register_metric("final", 0.25, step=3)
        return 3

    return wf


class TestFromATask:
    @pytest.mark.asyncio
    async def test_five_types_round_trip_with_the_task_tag(self, tmp_path: Path) -> None:
        wf = Workflow(name="types")

        @wf.task
        async def measure(ctx: TaskContext) -> str:
            assert isinstance(ctx.metrics, TrackedMetrics)
            ctx.metrics.scalar("loss", 0.5, 1)
            ctx.metrics.histogram("forces", [0.0, 1.0], [2], 1)
            ctx.metrics.text("note", "ok", 1)
            ctx.metrics.json("config", {"lr": 0.1}, 1)
            ref = ctx.metrics.image("frame", b"\x89PNG", 1, name="frame.png")
            return str(ref["v"]["path"])

        run = _new_run(tmp_path)
        with run.start() as ctx:
            result = await WorkflowRuntime().execute((wf).compile(), run_context=ctx)
        eid = run.executions[-1].id
        records = _records(run, eid)
        assert [r["t"] for r in records] == ["scalar", "histogram", "text", "json", "image_ref"]
        assert all(r["tags"] == {"task": "measure"} for r in records)
        (image,) = [
            asset
            for asset in assets_produced_by(run.experiment.project.workspace, eid, run_id=run.id)
            if asset.title == "frame.png"
        ]
        assert image.media_type == "image/png"
        assert isinstance(image.origin, ExecutionOrigin)
        assert image.origin.task == "measure"
        assert result.outputs["measure"] == image.ref

    @pytest.mark.asyncio
    async def test_a_record_is_on_disk_before_the_body_returns(self, tmp_path: Path) -> None:
        seen: dict[str, bool] = {}
        wf = Workflow(name="live")

        @wf.task
        def watch(ctx: TaskContext) -> int:
            ctx.metrics.scalar("loss", 0.75, 0)
            current = tracking_state.current()
            assert current is not None
            wal = current.execution_dir / "metrics.mlp.jsonl"
            lines = wal.read_text(encoding="utf-8").splitlines()
            seen["live"] = any(json.loads(line)["k"] == "loss" for line in lines)
            return 1

        run = _new_run(tmp_path)
        with run.start() as ctx:
            await WorkflowRuntime().execute((wf).compile(), run_context=ctx)
        assert seen == {"live": True}

    @pytest.mark.asyncio
    async def test_parallel_tasks_tag_their_own_records(self, tmp_path: Path) -> None:
        wf = Workflow(name="parallel")

        async def _body(ctx: TaskContext, label: str) -> int:
            for step in range(30):
                ctx.metrics.scalar(f"{label}_loss", float(step), step)
                await asyncio.sleep(0)
            return 30

        @wf.task
        async def left(ctx: TaskContext) -> int:
            return await _body(ctx, "left")

        @wf.task
        async def right(ctx: TaskContext) -> int:
            return await _body(ctx, "right")

        @wf.task
        def middle(ctx: TaskContext) -> int:
            for step in range(30):
                ctx.metrics.scalar("middle_loss", float(step), step)
            return 30

        run = _new_run(tmp_path)
        with run.start() as ctx:
            await WorkflowRuntime().execute((wf).compile(), run_context=ctx)
        records = _records(run, run.executions[-1].id)
        assert len(records) == 90
        for record in records:
            assert record["tags"]["task"] == str(record["k"]).removesuffix("_loss")

    @pytest.mark.asyncio
    async def test_register_metric_is_tagged_with_the_task(self, tmp_path: Path) -> None:
        wf = Workflow(name="deferred")

        @wf.task
        async def measure(ctx: TaskContext) -> dict:
            return {"n": ctx.register_metric("n_atoms", 42.0, tags={"unit": "count"})}

        run = _new_run(tmp_path)
        with run.start() as ctx:
            result = await WorkflowRuntime().execute((wf).compile(), run_context=ctx)
        assert result.outputs["measure"]["n"] == 42.0
        (record,) = _records(run, run.executions[-1].id)
        assert record["tags"] == {"task": "measure", "unit": "count"}


class TestOffWorkspace:
    @pytest.mark.asyncio
    async def test_buffered_metrics_collect_records(self) -> None:
        wf = Workflow(name="offline")

        @wf.task
        def fit(ctx: TaskContext) -> list:
            assert isinstance(ctx.metrics, BufferedMetrics)
            assert ctx.metrics is ctx.metrics
            ctx.metrics.scalar("loss", 0.5, 0)
            ctx.metrics.image("frame", "frame.png", 0)
            return list(ctx.metrics.records)

        result = await WorkflowRuntime().execute((wf).compile())
        scalar, image = result.outputs["fit"]
        assert scalar["v"] == 0.5 and scalar["tags"] == {"task": "fit"}
        assert image["t"] == "image_ref" and image["v"]["path"] == "frame.png"


class TestNodeCacheReplay:
    @pytest.mark.asyncio
    async def test_a_hit_replays_the_records_of_the_miss(self, tmp_path: Path) -> None:
        counter = {"train": 0}
        compiled = (_metric_workflow(counter)).compile()
        cache = _SpyCache(tmp_path / "cache")
        run = _new_run(tmp_path)
        with run.start() as ctx:
            await WorkflowRuntime().execute(compiled, run_context=ctx, cache=cache)
        with run.start(mode=ExecutionMode.RERUN) as ctx:
            await WorkflowRuntime().execute(compiled, run_context=ctx, cache=cache)

        assert counter["train"] == 1
        (payload,) = cache.puts
        assert payload["producer_execution"] == "e01"
        first = _records(run, "e01")
        assert payload["metrics"] == first
        assert [r["k"] for r in first] == ["loss", "loss", "loss", "final"]

        replayed = _records(run, "e02")
        assert len(replayed) == len(first)
        for original, again in zip(first, replayed, strict=True):
            assert again["tags"] == {**original["tags"], "replayed_from": "e01"}
            assert {k: v for k, v in again.items() if k != "tags"} == {
                k: v for k, v in original.items() if k != "tags"
            }
        wal = run.execution_dir("e02") / "metrics.mlp.jsonl"
        assert wal.is_file()
        assert assets_produced_by(run.experiment.project.workspace, "e02", run_id=run.id) == []

    @pytest.mark.asyncio
    async def test_over_the_cap_nothing_is_replayed(self, tmp_path: Path, monkeypatch) -> None:
        monkeypatch.setattr(node_cache, "TASK_RECORD_CAP", 2)
        counter = {"train": 0}
        compiled = (_metric_workflow(counter)).compile()
        cache = _SpyCache(tmp_path / "cache")
        run = _new_run(tmp_path)
        with run.start() as ctx:
            await WorkflowRuntime().execute(compiled, run_context=ctx, cache=cache)
        with run.start(mode=ExecutionMode.RERUN) as ctx:
            result = await WorkflowRuntime().execute(compiled, run_context=ctx, cache=cache)

        (payload,) = cache.puts
        assert "metrics" not in payload
        assert counter["train"] == 1  # the put succeeded, so the rerun hit
        assert result.outputs["train"] == 3
        assert len(_records(run, "e01")) == 4
        assert _records(run, "e02") == []

    @pytest.mark.asyncio
    async def test_an_old_payload_replays_nothing(self, tmp_path: Path) -> None:
        counter = {"train": 0}
        compiled = (_metric_workflow(counter)).compile()
        cache = _SpyCache(tmp_path / "cache", strip_metrics=True)
        run = _new_run(tmp_path)
        with run.start() as ctx:
            await WorkflowRuntime().execute(compiled, run_context=ctx, cache=cache)
        with run.start(mode=ExecutionMode.RERUN) as ctx:
            await WorkflowRuntime().execute(compiled, run_context=ctx, cache=cache)

        assert counter["train"] == 1
        assert _records(run, "e02") == []

    @pytest.mark.asyncio
    async def test_the_auto_cache_replays_too(self, tmp_path: Path) -> None:
        counter = {"train": 0}
        compiled = (_metric_workflow(counter)).compile()
        run = _new_run(tmp_path)
        with run.start() as ctx:
            await WorkflowRuntime().execute(compiled, run_context=ctx)
        with run.start(mode=ExecutionMode.RERUN) as ctx:
            await WorkflowRuntime().execute(compiled, run_context=ctx)
        assert counter["train"] == 1
        replayed = _records(run, "e02")
        assert len(replayed) == 4
        assert {r["tags"]["replayed_from"] for r in replayed} == {"e01"}


#: A child a task body starts: it attaches to the task's attempt through the
#: environment (``child_env``) and writes one record of its own.
_CHILD = "import molab, sys\nmolab.track().metrics.scalar(sys.argv[1], 0.5, 1)\n"


def _start_child(key: str) -> None:
    current = tracking_state.current()
    assert current is not None
    env = {**os.environ, **current.child_env()}
    subprocess.run([sys.executable, "-c", _CHILD, key], env=env, check=True)


class TestChildRecords:
    """D94: a record a child writes counts as its task's, on a hit too."""

    @pytest.mark.asyncio
    async def test_a_hit_replays_what_a_child_of_the_task_wrote(self, tmp_path: Path) -> None:
        counter = {"simulate": 0}
        wf = Workflow(name="child-metrics")

        @wf.task
        def simulate(ctx: TaskContext) -> int:
            counter["simulate"] += 1
            ctx.metrics.scalar("own", 1.0, 0)
            _start_child("from_child")
            return 1

        compiled = wf.compile()
        cache = _SpyCache(tmp_path / "cache")
        run = _new_run(tmp_path)
        with run.start() as ctx:
            await WorkflowRuntime().execute(compiled, run_context=ctx, cache=cache)
        with run.start(mode=ExecutionMode.RERUN) as ctx:
            await WorkflowRuntime().execute(compiled, run_context=ctx, cache=cache)

        assert counter["simulate"] == 1
        (payload,) = cache.puts
        assert [r["k"] for r in payload["metrics"]] == ["own", "from_child"]
        replayed = _records(run, "e02")
        assert [r["k"] for r in replayed] == ["own", "from_child"]
        assert all(r["tags"] == {"task": "simulate", "replayed_from": "e01"} for r in replayed)

    @pytest.mark.asyncio
    async def test_parallel_tasks_each_cache_only_their_own_child_records(
        self, tmp_path: Path
    ) -> None:
        wf = Workflow(name="two-children")

        @wf.task
        async def left(ctx: TaskContext) -> str:
            await asyncio.to_thread(_start_child, "left_child")
            return "l"

        @wf.task
        async def right(ctx: TaskContext) -> str:
            await asyncio.to_thread(_start_child, "right_child")
            return "r"

        cache = _SpyCache(tmp_path / "cache")
        run = _new_run(tmp_path)
        with run.start() as ctx:
            await WorkflowRuntime().execute(wf.compile(), run_context=ctx, cache=cache)

        keys = sorted([r["k"] for r in payload["metrics"]] for payload in cache.puts)
        assert keys == [["left_child"], ["right_child"]]

    @pytest.mark.asyncio
    async def test_each_loop_iteration_caches_its_own_records(self, tmp_path: Path) -> None:
        wf = Workflow(name="loop-metrics", entry="acc")

        def acc(ctx: TaskContext, n: int | None = None) -> int:
            value = (n or 0) + 1
            ctx.metrics.scalar("iteration", float(value), value)
            return value

        def check(acc: int) -> tuple[int, Next]:
            return acc, Next("exit" if acc >= 3 else "continue")

        wf.add(acc, name="acc")
        wf.add(check, name="check", depends_on=["acc"])
        wf.loop(body=["acc"], until="check", max_iters=5)
        cache = _SpyCache(tmp_path / "cache")
        run = _new_run(tmp_path)
        with run.start() as ctx:
            await WorkflowRuntime().execute(wf.compile(), run_context=ctx, cache=cache)

        per_entry = [
            [r["v"] for r in payload["metrics"]] for payload in cache.puts if "metrics" in payload
        ]
        assert per_entry == [[1.0], [2.0], [3.0]]

    @pytest.mark.asyncio
    async def test_without_a_reader_a_hit_replays_nothing_and_does_not_fail(
        self, tmp_path: Path, monkeypatch
    ) -> None:
        from molab.workspace import metrics_seam

        monkeypatch.setattr(metrics_seam, "_log", None)
        counter = {"train": 0}
        compiled = _metric_workflow(counter).compile()
        cache = _SpyCache(tmp_path / "cache")
        run = _new_run(tmp_path)
        with run.start() as ctx:
            await WorkflowRuntime().execute(compiled, run_context=ctx, cache=cache)
        with run.start(mode=ExecutionMode.RERUN) as ctx:
            result = await WorkflowRuntime().execute(compiled, run_context=ctx, cache=cache)
        assert counter["train"] == 1
        assert result.outputs["train"] == 3
        assert "metrics" not in cache.puts[0]
        assert _records(run, "e02") == []


class TestProducerTask:
    """Fixes the ``set_active_task`` race: the producer tag is per task body."""

    @pytest.mark.asyncio
    async def test_parallel_tasks_each_tag_their_own_asset(self, tmp_path: Path) -> None:
        wf = Workflow(name="race")

        # ``fast`` starts, ``slow`` starts, then ``fast`` returns first and
        # its marker is registered while ``slow`` is still running.
        @wf.task
        async def fast(ctx: TaskContext) -> int:
            out = ctx.workdir / "fast.txt"
            out.write_text("fast")
            ctx.register(out, title="fast.txt")
            await asyncio.sleep(0.05)
            return 1

        @wf.task
        async def slow(ctx: TaskContext) -> int:
            out = ctx.workdir / "slow.txt"
            out.write_text("slow")
            ctx.register(out, title="slow.txt")
            await asyncio.sleep(0.3)
            return 2

        run = _new_run(tmp_path)
        with run.start() as ctx:
            await WorkflowRuntime().execute((wf).compile(), run_context=ctx)
        produced = {
            asset.title: asset.origin.task
            for asset in assets_produced_by(
                run.experiment.project.workspace, run.executions[-1].id, run_id=run.id
            )
            if isinstance(asset.origin, ExecutionOrigin)
            and asset.origin.run_id == run.id
            and asset.title in {"fast.txt", "slow.txt"}
        }
        assert produced == {"fast.txt": "fast", "slow.txt": "slow"}


@pytest.mark.asyncio
async def test_task_figure_is_owned_by_the_run(tmp_path: Path) -> None:
    source = Path(__file__).parents[1] / "data" / "figures" / "layer.json"
    wf = Workflow(name="figure")

    @wf.task
    def measure(ctx: TaskContext) -> int:
        spec = json.loads(source.read_text())
        ctx.figure("signal", spec)
        spec.clear()
        return 1

    run = _new_run(tmp_path)
    with run.start() as ctx:
        await WorkflowRuntime().execute(wf.compile(), run_context=ctx)
    assert json.loads((run.path / "signal.mlp.vl.json").read_text()) == json.loads(
        source.read_text()
    )
