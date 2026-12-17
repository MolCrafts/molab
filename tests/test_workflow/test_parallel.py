"""Tests for ``wf.parallel`` — the fan-out / map-reduce primitive.

The primitive's contract:

* ``wf.parallel(map_over, body, join, max_concurrency)`` declares one body task
  invoked once per element of the upstream task's collection output, bounded by
  ``Semaphore(max_concurrency)``.
* When all elements complete, ``join`` runs with ``ctx.inputs == [out_0, out_1,
  …]`` in element-iteration order.
* The static graph stays static — exactly one task entry per registered task (no
  per-element growth); the runtime multiplexes call coroutines.
* Per-element failures are captured into
  :class:`molab.workflow.ParallelExecutionError`; siblings still complete and
  their outputs are recorded.
"""

from __future__ import annotations

import asyncio

import pytest

from molab.workflow import (
    EdgeShapeError,
    ParallelExecutionError,
    UnknownTaskError,
    Workflow,
    WorkflowRuntime,
)
from molab.workflow.types import Next


class TestParallel:
    @pytest.mark.asyncio
    async def test_maps_in_iteration_order_then_reduces_without_node_growth(self) -> None:
        """Squarer + summer pipeline: the compiled task set is exactly the
        declared tasks (the fan-out width is decided at run time and never grows
        it), and the recorded per-element list is in iteration order even though
        the bodies complete in reverse order."""
        completion_order: list[int] = []

        wf = Workflow(name="parallel-order", entry="enumerate")

        @wf.task
        async def enumerate(ctx) -> list[int]:
            return [1, 2, 3]

        @wf.task
        async def body(value: int) -> int:
            # Element 1 yields the most → completes last; element 3 completes first.
            for _ in range(4 - value):
                await asyncio.sleep(0)
            completion_order.append(value)
            return value * value

        @wf.task
        async def join(values: list[int]) -> int:
            return sum(values)

        wf.parallel(map_over="enumerate", body="body", join="join", max_concurrency=3)
        compiled = (wf).compile()
        assert {t.name for t in compiled._tasks} == {"enumerate", "body", "join"}

        result = await WorkflowRuntime().execute(compiled)
        assert result.status == "succeeded"
        assert completion_order == [3, 2, 1]
        assert result.outputs["body"] == [1, 4, 9]
        assert result.outputs["join"] == 14

    @pytest.mark.asyncio
    async def test_max_concurrency_caps_in_flight_bodies(self) -> None:
        """Five body invocations run with ``max_concurrency=2``; the
        instrumented in-flight counter reaches but never exceeds 2.
        """
        inflight = 0
        observed_max = 0

        wf = Workflow(name="parallel-throttle", entry="enumerate")

        @wf.task
        async def enumerate(ctx) -> list[int]:
            return [0, 1, 2, 3, 4]

        @wf.task
        async def body(value: int) -> int:
            nonlocal inflight, observed_max
            inflight += 1
            observed_max = max(observed_max, inflight)
            try:
                for _ in range(3):
                    await asyncio.sleep(0)
                return value
            finally:
                inflight -= 1

        @wf.task
        async def join(values: list[int]) -> int:
            return len(values)

        wf.parallel(map_over="enumerate", body="body", join="join", max_concurrency=2)

        result = await WorkflowRuntime().execute((wf).compile())
        assert result.status == "succeeded"
        assert result.outputs["join"] == 5
        assert observed_max == 2, f"Expected in-flight cap of 2, observed {observed_max}"

    @pytest.mark.asyncio
    async def test_per_element_failure_captured_siblings_complete(self) -> None:
        """Element 1 raises; siblings finish; ``ParallelExecutionError`` surfaces
        with ``failures[1]`` populated (capture-don't-cancel).
        """
        sibling_completions: list[int] = []

        wf = Workflow(name="parallel-failure", entry="enumerate")

        @wf.task
        async def enumerate(ctx) -> list[int]:
            return [0, 1, 2]

        @wf.task
        async def body(value: int) -> int:
            if value == 1:
                raise ValueError("boom")
            sibling_completions.append(value)
            return value * 10

        @wf.task
        async def join(values: list[int]) -> int:
            return sum(x for x in values if x is not None)

        wf.parallel(map_over="enumerate", body="body", join="join", max_concurrency=3)

        with pytest.raises(ParallelExecutionError) as exc_info:
            await WorkflowRuntime().execute((wf).compile())

        assert exc_info.value.body == "body"
        assert set(exc_info.value.failures.keys()) == {1}
        assert isinstance(exc_info.value.failures[1], ValueError)
        assert "boom" in str(exc_info.value.failures[1])
        # Siblings 0 and 2 still ran (capture-don't-cancel).
        assert set(sibling_completions) == {0, 2}

    def test_rejects_unregistered_map_over(self) -> None:
        """An unregistered ``map_over`` task name → ``UnknownTaskError``."""
        wf = Workflow(name="bad-map-over", entry="body")

        @wf.task
        async def body(ctx) -> int:
            return ctx.inputs

        @wf.task
        async def join(ctx) -> int:
            return sum(ctx.inputs)

        wf.parallel(map_over="missing", body="body", join="join", max_concurrency=2)

        with pytest.raises(UnknownTaskError) as exc_info:
            (wf).compile()
        assert "missing" in str(exc_info.value)

    def test_rejects_body_shared_across_two_parallels(self) -> None:
        """Same ``body`` shared across two parallel decls → ``EdgeShapeError``."""
        wf = Workflow(name="parallel-of-parallel", entry="seed")

        @wf.task
        async def seed(ctx) -> list[int]:
            return [1, 2]

        @wf.task
        async def other_seed(ctx) -> list[int]:
            return [3, 4]

        @wf.task
        async def shared_body(ctx) -> int:
            return ctx.inputs

        @wf.task
        async def join(ctx) -> int:
            return sum(ctx.inputs)

        wf.parallel(map_over="seed", body="shared_body", join="join", max_concurrency=2)
        wf.parallel(map_over="other_seed", body="shared_body", join="join", max_concurrency=2)

        with pytest.raises(EdgeShapeError) as exc_info:
            (wf).compile()
        assert "shared_body" in str(exc_info.value)

    def test_rejects_loop_until_reused_as_parallel_body(self) -> None:
        """A loop ``until`` task reused as a parallel ``body`` → ``EdgeShapeError``
        (a parallel-join and a loop-until cannot be fused onto the same task).
        """
        wf = Workflow(name="loop-parallel-collision", entry="seed")

        @wf.task
        async def seed(ctx) -> list[int]:
            return [1, 2, 3]

        @wf.task
        async def body(ctx) -> int:
            return ctx.inputs

        @wf.task
        async def join(ctx) -> Next:
            return Next("exit")

        # join is the until of a loop AND the body of a parallel — illegal.
        wf.loop(body=["body"], until="join", max_iters=10)
        wf.parallel(map_over="seed", body="join", join="seed", max_concurrency=2)

        with pytest.raises(EdgeShapeError):
            (wf).compile()

    def test_rejects_body_with_extra_depends_on(self) -> None:
        """A body declared with extra ``depends_on`` beyond ``[map_over]`` →
        ``EdgeShapeError`` (parallel owns the wiring per D6).
        """
        wf = Workflow(name="body-extra-deps", entry="seed")

        @wf.task
        async def seed(ctx) -> list[int]:
            return [1, 2]

        @wf.task
        async def other(ctx) -> int:
            return 99

        @wf.task(depends_on=["other"])
        async def body(ctx) -> int:
            return ctx.inputs

        @wf.task
        async def join(ctx) -> int:
            return sum(ctx.inputs)

        wf.parallel(map_over="seed", body="body", join="join", max_concurrency=2)

        with pytest.raises(EdgeShapeError):
            (wf).compile()
