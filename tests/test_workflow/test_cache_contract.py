"""Cache-identity contract: code_hash + config_hash + inputs_hash.

Architectural lock for ``molab.workflow.cache`` — the cache key is
``f(snapshot.key, inputs_hash)`` and nothing else. One test per identity input:

1. ``inputs`` participate in ``cache_key`` and identical code + config + inputs
   collide on one entry (``Caching`` unit level), with canonical key order and
   a stable, type-tagged ``pathlib.Path`` encoding.
2. Engine-injected root inputs (sweep params) participate; the injected
   workdir Path does NOT — same params in another workspace still HIT.
3. The effective config *data* participates (``{"dt": 1.0}`` vs ``{"dt": 2.0}``
   MISS); the profile *name* does not.
4. Execution location does NOT participate — the local-handler and the
   worker shape of one run share their auto-cache entries.

The snapshot's config term is pinned by ``test_runtime_cache`` and the
``dependent_params`` overlay term by ``test_node_cache``. It also pins the
``Caching`` constructor's ``store`` / ``store_dir`` XOR validation.
"""

from __future__ import annotations

from pathlib import Path

import pytest

from molab.profile import ProfileConfig
from molab.workflow import Task, TaskContext, Workflow, WorkflowRuntime
from molab.workflow.cache import Caching
from molab.workflow.cache_store import FileCacheStore
from molab.workflow.snapshot import TaskSnapshot
from molab.workspace import Workspace
from molab.workspace.domain import ExecutionMode


class _Body(Task):
    """A trivial task whose ``__init__`` arg is its build-time config."""

    def __init__(self, k: str = "v") -> None:
        self.k = k

    async def execute(self, ctx: TaskContext) -> dict[str, int]:
        return {"x": 1}


def _snapshot(*, k: str = "v") -> TaskSnapshot:
    # Config is the instance's captured __init__ args — not a registration dict.
    return TaskSnapshot.from_task_body("t", _Body(k))


def _workspace_run(root: Path, name: str, params: dict):
    ws = Workspace(root / f"lab-{name}")
    project = ws.add_project(name="p")
    experiment = project.add_experiment(name="e")
    return experiment.add_run(params=params)


class TestCachingInputHash:
    """``Caching`` folds ``inputs`` (and only inputs) into the cache term."""

    def test_inputs_participate_and_identical_identity_reuses_one_entry(
        self, tmp_path: Path
    ) -> None:
        """A fresh snapshot of the same body+config with the same inputs hits;
        different inputs miss."""
        cache = Caching(store_dir=tmp_path)
        snap = _snapshot()
        cache.put(snap, {"n": 1}, {"result": "A"})
        same = _snapshot()
        assert same.key == snap.key
        assert cache.get(same, {"n": 1}) == {"result": "A"}
        assert cache.get(snap, {"n": 2}) is None

    def test_input_hash_ignores_key_order(self) -> None:
        """Canonical (sorted) input hashing — insertion order is irrelevant."""
        a = Caching._compute_input_hash({"n": 1, "m": 2})
        b = Caching._compute_input_hash({"m": 2, "n": 1})
        assert a == b

    def test_path_input_hashes_by_its_string_and_stays_distinct_from_str(self) -> None:
        """Two Path objects for the same path hash identically
        (``_robust_json_default`` serializes ``str(path)``, not an object repr),
        and the ``{"__type__": "Path"}`` wrapper keeps ``Path("x")`` distinct from ``"x"``."""
        h1 = Caching._compute_input_hash({"workdir": Path("/scratch/abc")})
        h2 = Caching._compute_input_hash({"workdir": Path("/scratch") / "abc"})
        assert h1 == h2
        assert Caching._compute_input_hash({"v": Path("x")}) != Caching._compute_input_hash(
            {"v": "x"}
        )


class TestEngineInjectedCacheIdentity:
    """Engine-injected root inputs: sweep params in, workdir out."""

    @pytest.mark.asyncio
    async def test_run_params_participate_and_workdir_does_not(self, tmp_path: Path) -> None:
        """A sweep cell's root result is never served to a cell with other params
        (MISS, body runs); the same params in another workspace (another
        content-addressed workdir Path and execution) HIT."""
        counters = {"root": 0}
        wf = Workflow(name="sweep")

        @wf.task
        async def root(ratio: str) -> str:
            counters["root"] += 1
            return ratio

        compiled = (wf).compile()
        cache = Caching(store_dir=tmp_path / "shared-cache")

        outputs = []
        for name, ratio in (("a", "r1"), ("b", "r2"), ("c", "r1")):
            run = _workspace_run(tmp_path, name, {"ratio": ratio})
            with run.start() as ctx:
                result = await WorkflowRuntime().execute(compiled, run_context=ctx, cache=cache)
            outputs.append(result.outputs["root"])

        assert outputs == ["r1", "r2", "r1"]  # never the first cell's value for r2
        assert counters["root"] == 2  # r2 missed, the second r1 hit


def _dt_workflow(counters: dict[str, int], name: str = "dt"):
    wf = Workflow(name=name)

    @wf.task
    async def root(ratio: str, dt: float) -> float:
        counters["root"] += 1
        return dt * 10

    return (wf).compile()


class TestEffectiveConfigCacheIdentity:
    """The effective config data is in the key; its name and the location are not."""

    @pytest.mark.asyncio
    async def test_config_data_participates_and_profile_name_does_not(self, tmp_path: Path) -> None:
        """Same params: profile ``p``/``{"dt": 1.0}`` then ``q``/``{"dt": 1.0}`` HIT
        (name alone never misses); ``p``/``{"dt": 2.0}`` MISSES."""
        counters = {"root": 0}
        compiled = _dt_workflow(counters)
        cache = Caching(store_dir=tmp_path / "shared-cache")

        outputs = []
        for name, profile in (("a", "p"), ("b", "q"), ("c", "p")):
            dt = 2.0 if name == "c" else 1.0
            run = _workspace_run(tmp_path, name, {"ratio": "r1"})
            with run.start(ProfileConfig({"dt": dt}, name=profile)) as ctx:
                result = await WorkflowRuntime().execute(compiled, run_context=ctx, cache=cache)
            outputs.append(result.outputs["root"])

        assert outputs == [10.0, 10.0, 20.0]
        assert counters["root"] == 2

    @pytest.mark.asyncio
    async def test_local_and_worker_contexts_share_cache(self, tmp_path: Path) -> None:
        """Local-handler vs worker shape of one run share the
        auto cache: the worker's config comes from the record, with no run_dir."""
        counters = {"root": 0}
        compiled = _dt_workflow(counters)
        run = _workspace_run(tmp_path, "shape", {"ratio": "r1"})
        cfg = ProfileConfig({"dt": 1.0}, name="p")

        run._create_execution(profile_config=cfg)
        with run.start(cfg, execution_id="e01") as ctx:
            local = await WorkflowRuntime().execute(compiled, run_context=ctx)

        run._create_execution(mode=ExecutionMode.RERUN, profile_config=cfg)
        with run.start(execution_id="e02") as ctx:
            assert "run_dir" not in ctx.config
            assert ctx.config.to_dict() == {"dt": 1.0}
            worker = await WorkflowRuntime().execute(compiled, run_context=ctx)

        assert counters["root"] == 1
        assert local.outputs["root"] == worker.outputs["root"] == 10.0


class TestCachingConstructor:
    def test_takes_exactly_one_of_store_and_store_dir(self, tmp_path: Path) -> None:
        with pytest.raises(ValueError, match="exactly one"):
            Caching()
        with pytest.raises(ValueError, match="not accept both"):
            Caching(store=FileCacheStore(tmp_path / "store"), store_dir=tmp_path / "fs-cache")
