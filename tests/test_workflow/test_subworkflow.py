"""Tests for ``SubWorkflow`` — the sanctioned sub-workflow composition node.

Contract:

* ``SubWorkflow`` is an exported ``Task`` subclass that runs an inner spec
  end-to-end through the engine and returns the inner terminal output (default
  dependency-leaf, or ``output=`` when set).
* It runs the inner via the engine-injected ``sub_runner`` capability — never a
  hand-built ``TaskContext`` and never a ``run_context`` on the task ctx.
* It forwards its upstream input into the inner entry. As a ``parallel`` body
  that is each element (owned by ``test_root_input_injection``); a failing
  inner fails the node (owned by ``test_subworkflow_persistence``).
"""

from __future__ import annotations

from pathlib import Path
from types import SimpleNamespace

import pytest

from molab.workflow import (
    SubWorkflow,
    Task,
    TaskContext,
    Workflow,
    WorkflowRuntime,
)


def _build_multi_step_inner() -> Workflow:
    """A 3-task inner chain: load → normalize → scale (terminal = 1.75)."""
    wf = Workflow(name="inner-multi")

    @wf.task
    async def load() -> list[float]:
        return [2.0, 4.0, 8.0]

    @wf.task(depends_on=["load"])
    async def normalize(values: list[float]) -> list[float]:
        top = max(values)
        return [x / top for x in values]

    @wf.task(depends_on=["normalize"])
    async def scale(values: list[float]) -> float:
        return sum(values)

    return wf


def _build_input_consuming_inner() -> Workflow:
    """An inner chain whose ENTRY reads the forwarded value: seed(x)→x → scale→x*10."""
    wf = Workflow(name="inner-consume")

    @wf.task
    async def seed(x: int) -> int:
        return x

    @wf.task(depends_on=["seed"])
    async def scale(x: int) -> int:
        return x * 10

    return wf


class TestSubWorkflow:
    @pytest.mark.asyncio
    async def test_precompiled_multi_step_inner_returns_terminal_leaf_output(self) -> None:
        inner_compiled = (_build_multi_step_inner()).compile()
        outer = (
            Workflow(name="outer-compiled").add(SubWorkflow(inner_compiled), name="sub")
        ).compile()
        result = await WorkflowRuntime().execute(outer)
        assert result.status == "succeeded"
        # load=[2,4,8] → normalize=[0.25,0.5,1.0] → scale=1.75 (the dependency leaf)
        assert result.outputs["sub"] == pytest.approx(1.75)

    @pytest.mark.asyncio
    async def test_output_arg_selects_inner_task_output(self) -> None:
        outer = (
            Workflow(name="outer-explicit").add(
                SubWorkflow(_build_multi_step_inner(), output="normalize"), name="sub"
            )
        ).compile()
        result = await WorkflowRuntime().execute(outer)
        assert result.status == "succeeded"
        assert result.outputs["sub"] == pytest.approx([0.25, 0.5, 1.0])

    def test_ambiguous_leaf_without_output_raises(self) -> None:
        inner = Workflow(name="inner-two-leaves")

        @inner.task
        async def seed() -> int:
            return 1

        @inner.task(depends_on=["seed"])
        async def leaf_a(value: int) -> int:
            return value + 1

        @inner.task(depends_on=["seed"])
        async def leaf_b(value: int) -> int:
            return value + 2

        with pytest.raises(ValueError, match="leaf"):
            SubWorkflow(inner)._resolve_output_name()

    @pytest.mark.asyncio
    async def test_inner_runs_via_injected_sub_runner_without_run_context(
        self, tmp_path: Path
    ) -> None:
        """The inner task does NOT see ``run_context`` on its ctx; the engine
        injects a ``sub_runner`` capability bound to the outer run instead."""
        ran: list[bool] = []

        inner = Workflow(name="inner-rc")

        @inner.task
        async def observe(ctx: TaskContext) -> str:
            assert not hasattr(ctx, "run_context")
            ran.append(True)
            return "ok"

        outer = (Workflow(name="outer-rc").add(SubWorkflow(inner), name="sub")).compile()
        slot = tmp_path / "slot"
        run_context = SimpleNamespace(
            id="e01", execution_dir=slot, predecessor=None, bypass_cache=False
        )
        result = await WorkflowRuntime().execute(outer, run_context=run_context)
        assert result.status == "succeeded"
        assert ran == [True]
        assert result.outputs["sub"] == "ok"
        # The outer journal is the outer graph. The inner journal is a sibling
        # file under nodes/, not a second copy of the outer document.
        journals = sorted(tmp_path.rglob("workflow.json"))
        assert slot / "workflow.json" in journals
        assert any(path.parent.parent.parent.name == "nodes" for path in journals)

    @pytest.mark.asyncio
    async def test_non_parallel_node_forwards_upstream_output_into_inner_entry(self) -> None:
        class Source(Task):
            async def execute(self, ctx: TaskContext) -> int:
                return 7

        outer = (
            Workflow(name="outer-chain-forward")
            .add(Source(), name="src")
            .add(SubWorkflow(_build_input_consuming_inner()), name="sub", depends_on=["src"])
        ).compile()
        result = await WorkflowRuntime().execute(outer)
        assert result.status == "succeeded"
        assert result.outputs["sub"] == 70  # seed(7) → scale 70

    @pytest.mark.asyncio
    async def test_bare_root_multi_root_inner_runs_without_forwarding(self) -> None:
        """A bare-root SubWorkflow forwards nothing, so a multi-root inner spec is
        NOT forced to declare a single entry (input-less inner runs unchanged)."""
        inner = Workflow(name="inner-two-roots")

        @inner.task
        async def root_a() -> dict:
            return {"root_a": 1}

        @inner.task
        async def root_b() -> dict:
            return {"root_b": 2}

        @inner.task(depends_on=["root_a", "root_b"])
        async def merge(root_a: int, root_b: int) -> int:
            return root_a + root_b

        outer = (Workflow(name="outer-two-roots").add(SubWorkflow(inner), name="sub")).compile()
        result = await WorkflowRuntime().execute(outer)
        assert result.status == "succeeded"
        assert result.outputs["sub"] == 3


class TestResolveSingleRoot:
    def test_multi_root_forwarding_target_raises(self) -> None:
        from molab.workflow._engine.runtime import _resolve_single_root

        inner = Workflow(name="inner-ambiguous-roots")

        @inner.task
        async def root_a() -> int:
            return 1

        @inner.task
        async def root_b() -> int:
            return 2

        with pytest.raises(ValueError, match="single entry"):
            _resolve_single_root((inner).compile())

    def test_honors_explicit_entry(self) -> None:
        from molab.workflow._engine.runtime import _resolve_single_root

        inner = Workflow(name="inner-explicit-entry", entry="head")

        @inner.task
        async def head(x: int) -> int:
            return x

        @inner.task(depends_on=["head"])
        async def tail(x: int) -> int:
            return x + 1

        assert _resolve_single_root((inner).compile()) == "head"
