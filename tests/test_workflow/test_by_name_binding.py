"""Dataflow-by-name: a batch task body's params bind by name from inputs.

A task body's non-``ctx`` parameters are bound **by name** from {upstream
outputs} | {run params}; ``ctx`` is an optional leading parameter (workdir /
artifacts only, never the data channel). Upstream dicts feeding a multi-dep task
are merged (``task(**a_out, **b_out)``). Pins ``_engine.node._bind_call_args`` /
``_binding_source`` for the batch dispatch path (the streaming-actor dual lives
in ``test_actor_binding``).
"""

from __future__ import annotations

import asyncio

import pytest

from molab.workflow import Workflow, WorkflowRuntime


def _run(wf: Workflow):
    return asyncio.run(WorkflowRuntime().execute((wf).compile()))


class TestByNameBinding:
    def test_a_parameter_named_after_a_task_is_the_dependency(self) -> None:
        wf = Workflow(name="inferred")

        @wf.task
        async def prepare() -> int:
            return 1

        @wf.task
        async def analyze(prepare: int) -> int:
            return prepare * 10

        compiled = (wf).compile()
        assert compiled.registration_by_name["analyze"].depends_on == ["prepare"]
        assert wf._tasks[1].depends_on == []
        result = _run(wf)
        assert result.status == "succeeded"
        assert result.outputs["analyze"] == 10

    def test_a_scalar_binds_to_its_task_name_beside_other_parameters(self) -> None:
        wf = Workflow(name="scalar-by-name")

        @wf.task
        async def simulate() -> float:
            return 2.0

        @wf.task(depends_on=["simulate"])
        async def compare(simulate: float, exact: float = 3.0) -> float:
            return exact - simulate

        result = _run(wf)
        assert result.status == "succeeded", result
        assert result.outputs["compare"] == 1.0

    def test_a_dict_binds_whole_to_its_task_name_when_no_key_matches(self) -> None:
        wf = Workflow(name="dict-whole")

        @wf.task
        async def simulate() -> dict:
            return {"energy": -1.0}

        @wf.task
        async def analyse(simulate: dict) -> float:
            return simulate["energy"]

        result = _run(wf)
        assert result.status == "succeeded", result
        assert result.outputs["analyse"] == -1.0

    def test_a_key_still_wins_over_the_whole_output(self) -> None:
        wf = Workflow(name="key-wins")

        @wf.task
        async def produce() -> dict:
            return {"produce": 5, "other": 6}

        @wf.task(depends_on=["produce"])
        async def consume(produce: int, unset: int = 0) -> int:
            return produce + unset

        assert _run(wf).outputs["consume"] == 5

    def test_a_missing_run_parameter_downstream_names_the_remedy(self) -> None:
        from molab.workflow._engine.node import MissingTaskInputError, _bind_call_args

        def compare(simulate: float, temperature: float) -> float:
            return simulate * temperature

        with pytest.raises(MissingTaskInputError, match=r"'simulate' return it"):
            _bind_call_args(compare, None, 1.0, {}, ["simulate"])  # type: ignore[arg-type]

    def test_single_upstream_dict_binds_present_keys_by_name(self) -> None:
        wf = Workflow(name="byname")

        @wf.task
        async def produce(ctx) -> dict:
            return {"x": 3, "y": 4}

        @wf.task(depends_on=["produce"])
        async def consume(ctx, x: int, y: int = 0) -> dict:
            # both keys present upstream bind by name; y=4 overrides its default.
            return {"sum": x + y}

        result = _run(wf)
        assert result.status == "succeeded"
        assert result.outputs["consume"] == {"sum": 7}

    def test_multi_upstream_dicts_merge_by_name(self) -> None:
        """``c(**a_out, **b_out)``: two upstream dicts merge into c's params; no ctx."""
        wf = Workflow(name="merge")

        @wf.task
        async def a(ctx) -> dict:
            return {"p": 1}

        @wf.task
        async def b(ctx) -> dict:
            return {"q": 2}

        @wf.task(depends_on=["a", "b"])
        async def c(p: int, q: int) -> dict:  # pure typed function — no ctx at all
            return {"r": p + q}

        result = _run(wf)
        assert result.status == "succeeded"
        assert result.outputs["c"] == {"r": 3}

    def test_var_keyword_param_absorbs_all_inputs(self) -> None:
        wf = Workflow(name="kw")

        @wf.task
        async def src(ctx) -> dict:
            return {"a": 1, "b": 2}

        @wf.task(depends_on=["src"])
        async def sink(**inputs: object) -> dict:
            return {"keys": sorted(inputs)}

        result = _run(wf)
        assert result.outputs["sink"] == {"keys": ["a", "b"]}

    def test_default_used_when_named_input_absent(self) -> None:
        wf = Workflow(name="default")

        @wf.task
        async def src(ctx) -> dict:
            return {"a": 1}

        @wf.task(depends_on=["src"])
        async def sink(ctx, a: int, scale: float = 2.0) -> dict:
            return {"out": a * scale}

        result = _run(wf)
        assert result.outputs["sink"] == {"out": 2.0}

    def test_missing_required_input_fails_the_run(self) -> None:
        wf = Workflow(name="missing")

        @wf.task
        async def src(ctx) -> dict:
            return {"a": 1}

        @wf.task(depends_on=["src"])
        async def sink(ctx, b: int) -> dict:  # 'b' was never produced upstream
            return {"b": b}

        result = _run(wf)
        assert result.status == "failed"
