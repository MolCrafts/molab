"""Inspect what files actually land on disk for one tracked run.

Matches ``docs/en/guide/workspace-architecture.md``.

Molab keeps every level of the tree as a directory with an ``index.md``
record, next to the files a run produces. This example creates a workspace,
executes one run and prints the on-disk tree with per-file sizes, so you can
see where the records, the registered asset, the log and the checkpoint live.

Run directly::

    python examples/workspace/workspace_architecture.py
"""

from __future__ import annotations

import asyncio
import tempfile
from pathlib import Path

import molab as me
from molab.workflow import TaskContext, Workflow, WorkflowRuntime

wf = Workflow(name="baseline")


@wf.task
async def task(ctx: TaskContext) -> dict:
    return {"loss": 0.1}


compiled = wf.compile()


async def main() -> None:
    root = Path(tempfile.mkdtemp(prefix="molab-arch-"))
    ws = me.Workspace(root, name="arch-demo")
    exp = ws.add_project("demo").add_experiment("baseline").define(compiled, params=None)
    run = exp.list_runs()[0]
    with run.start() as ctx:
        result = await WorkflowRuntime().execute(compiled, run_context=ctx)
        ctx.register(result.outputs["task"], title="metrics.json")
        ctx.log("run").append("epoch 1 complete")
        ctx.checkpoint("epoch-1", data={"step": 1})

    print(f"workspace root: {root}\n")
    for path in sorted(root.rglob("*")):
        if path.is_dir():
            continue
        rel = path.relative_to(root)
        try:
            size = path.stat().st_size
        except FileNotFoundError:
            continue  # transient sidecars (SQLite -shm/-wal) may vanish mid-walk
        print(f"  {rel}  ({size} bytes)")


if __name__ == "__main__":
    asyncio.run(main())
