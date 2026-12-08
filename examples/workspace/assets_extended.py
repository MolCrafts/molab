"""Imports, checkpoints, digest lookup, and what an attempt registered.

Walks through:

1. ``import_asset`` for bytes that did not come from a run; the same bytes
   imported again return the existing asset.
2. Checkpoints via ``ctx.checkpoint``.
3. A content-digest lookup with ``asset_by_digest``.
4. ``run.produced_assets`` for the assets an attempt registered.
5. Every asset host in tree order with ``scan_asset_repositories``.
6. Title lookup on ``ws.assets.list``.

Run directly::

    python examples/workspace/assets_extended.py
"""

from __future__ import annotations

import asyncio
import tempfile
from pathlib import Path

import molab as me
from molab.ids import compute_content_hash
from molab.workflow import Workflow, WorkflowRuntime
from molab.workspace.asset_repository import asset_by_digest, scan_asset_repositories

wf = Workflow(name="extended")


@wf.task
def prepare(seed: int = 42) -> dict:
    return {"data": [1.0, 2.0, 3.0]}


@wf.task(depends_on=["prepare"])
def total(data: list[float]) -> float:
    return sum(data)


compiled = wf.compile()


async def main() -> None:
    root = Path(tempfile.mkdtemp(prefix="molab-assets-ext-"))
    ws = me.Workspace(root, name="assets-ext-demo")

    external = root / "dataset.csv"
    external.write_text("x,y\n1,2\n3,4\n", encoding="utf-8")
    dataset = ws.assets.import_asset("dataset", external)
    again = ws.assets.import_asset("dataset-again", external)
    print(f"workspace root: {root}")
    print(f"imported:       {dataset.ref}  origin={dataset.origin.kind}")
    print(f"same bytes:     {again.ref}  same asset={again.id == dataset.id}")

    exp = ws.add_project("demo").add_experiment("train").define(compiled, params={"seed": [42]})
    run = exp.list_runs()[0]
    with run.start() as ctx:
        await WorkflowRuntime().execute(compiled, run_context=ctx)
        first = ctx.checkpoint("epoch-1", data={"step": 1, "loss": 0.5})
        second = ctx.checkpoint("epoch-2", data={"step": 2, "loss": 0.2})
        ctx.register({"ok": True}, title="result.json")
        ctx.log("run").append("training complete")
    print(f"\ncheckpoints: {first.name}, {second.name}")

    query = root / "query-me.txt"
    query.write_text("hello reproducibility", encoding="utf-8")
    digest = compute_content_hash(query)
    ws.assets.import_asset("query-target", query)
    found = asset_by_digest(ws, digest)
    print(f"\ncontent-digest lookup: {digest[:20]}...")
    if found is not None:
        print(f"  found: {found.title} at {ws.assets.payload_path(found.id)}")

    produced = run.produced_assets()
    print(f"\nregistered by the latest attempt: {len(produced)}")
    for asset in produced:
        print(f"  {asset.title}  {asset.ref}")

    print("\nassets by host:")
    for repository in scan_asset_repositories(ws):
        for asset in repository.list():
            print(f"  [{asset.scope.kind:<10}] {asset.title:<15} origin={asset.origin.kind}")

    by_title = next((asset for asset in ws.assets.list() if asset.title == "dataset"), None)
    source = by_title.origin.uri if by_title is not None else "not found"
    print(f"\nlist title 'dataset': imported from {source}")


if __name__ == "__main__":
    asyncio.run(main())
