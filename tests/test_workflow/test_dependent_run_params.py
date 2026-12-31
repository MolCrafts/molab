"""Run params reach a dependent task by name.

A task with ``depends_on`` binds its parameters from {build config} | {run
params} | {upstream outputs}: a parameter named after a run param takes the
run's value instead of its default, and an upstream output of the same name
wins. The run params a dependent task binds key its cache entry and are
recorded in its journal ``input_refs``; a dependent task that binds none
keeps the key it had. A rerun of one dependent task binds them too.
"""

from __future__ import annotations

import json
from pathlib import Path

import pytest

import molab as me
from molab.workflow import Caching, RunFailedError, Workflow, WorkflowRuntime
from molab.workflow.context import TaskContext
from molab.workflow.execute import execute_run

_SEEN: dict[str, list[object]] = {}
_SWITCH = {"fail_reverse": False}


@pytest.fixture(autouse=True)
def _reset() -> None:
    _SEEN.clear()
    _SWITCH["fail_reverse"] = False


def _seen(name: str, value: object) -> None:
    _SEEN.setdefault(name, []).append(value)


def _md_workflow(*, npt_returns_finetune: bool = False) -> Workflow:
    """``npt -> reverse`` plus ``count``, a dependent task naming no run param."""
    wf = Workflow(name="md")

    @wf.task
    def npt(ctx: TaskContext, system: str, models_gen: int, finetune: str = "") -> dict:
        out: dict = {"frames": f"{system}-frames", "model_step": models_gen * 10}
        if npt_returns_finetune:
            out["finetune"] = "from-npt"
        return out

    @wf.task(depends_on=["npt"])
    def reverse(ctx: TaskContext, frames: str, model_step: int, finetune: str = "") -> str:
        _seen("reverse", finetune)
        if _SWITCH["fail_reverse"]:
            raise RuntimeError("reverse failed")
        return f"{frames}:{model_step}:{finetune}"

    @wf.task(depends_on=["npt"])
    def count(frames: str) -> int:
        _seen("count", frames)
        return len(frames)

    return wf


def _workspace(tmp_path: Path) -> me.Workspace:
    return me.Workspace(tmp_path / "ws", name="lab")


def _params(finetune: str) -> dict:
    return {"system": "ecemc_320", "models_gen": 18, "finetune": finetune}


def _new_run(tmp_path: Path, finetune: str = "stress"):
    return (
        _workspace(tmp_path).add_project("p").add_experiment("e").add_run(params=_params(finetune))
    )


def _records(run, execution_id: str) -> dict[str, dict]:
    doc = json.loads((run.execution_dir(execution_id) / "workflow.json").read_text())
    return {task["task_id"]: task for task in doc["task_configs"]}


class TestDependentTaskRunParams:
    def test_dependent_task_binds_a_run_param_by_name(self, tmp_path: Path) -> None:
        run = _new_run(tmp_path, "stress")

        result = execute_run(_md_workflow(), run)

        assert result.status == "succeeded"
        assert _SEEN["reverse"] == ["stress"]
        assert result.outputs["reverse"] == "ecemc_320-frames:180:stress"

    def test_upstream_output_wins_over_a_run_param(self, tmp_path: Path) -> None:
        run = _new_run(tmp_path, "stress")

        execute_run(_md_workflow(npt_returns_finetune=True), run)

        assert _SEEN["reverse"] == ["from-npt"]

    def test_bound_run_params_are_recorded_only_where_bound(self, tmp_path: Path) -> None:
        run = _new_run(tmp_path, "stress")

        execute_run(_md_workflow(), run)

        records = _records(run, "e01")
        assert "params" in records["reverse"]["input_refs"]
        assert "params" not in records["count"]["input_refs"]

    def test_rerun_of_the_dependent_task_binds_the_run_param(self, tmp_path: Path) -> None:
        run = _new_run(tmp_path, "stress")
        _SWITCH["fail_reverse"] = True
        with pytest.raises(RunFailedError):
            execute_run(_md_workflow(), run)
        _SWITCH["fail_reverse"] = False

        result = execute_run(_md_workflow(), run, rerun=True, only=("reverse",))

        assert _SEEN["reverse"] == ["stress", "stress"]
        assert result.outputs["reverse"] == "ecemc_320-frames:180:stress"


@pytest.mark.asyncio
class TestDependentRunParamsCacheKey:
    async def test_bound_run_param_keys_the_cache_and_unbound_keeps_it(
        self, tmp_path: Path
    ) -> None:
        """Two runs share one cache and ``npt``'s output; they differ in
        ``finetune``. ``reverse`` binds it and recomputes; ``count`` binds no run
        param and hits."""
        experiment = _workspace(tmp_path).add_project("p").add_experiment("e")
        cache = Caching(store_dir=tmp_path / "cache")
        compiled = _md_workflow().compile()
        outputs = []
        for finetune in ("", "stress"):
            run = experiment.add_run(params=_params(finetune))
            with run.start() as ctx:
                result = await WorkflowRuntime().execute(compiled, run_context=ctx, cache=cache)
            assert result.status == "succeeded"
            outputs.append(result.outputs["reverse"])

        assert _SEEN["reverse"] == ["", "stress"]
        assert outputs == ["ecemc_320-frames:180:", "ecemc_320-frames:180:stress"]
        assert len(_SEEN["count"]) == 1
