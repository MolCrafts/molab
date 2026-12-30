"""``services.run_delete`` — what the workspace core cannot see: citations.

The workspace core (``lifecycle_ops.delete_run``, tested in
``tests/test_workspace/test_lifecycle_ops.py``) owns the active-attempt and
product refusals and the removal itself. This layer refuses a run that a
knowledge document cites, or whose products would go while something cites
them. A document under the run itself goes with it.
"""

from __future__ import annotations

from pathlib import Path

import pytest

from molab.knowledge import Note
from molab.knowledge.write import write_knowledge
from molab.services.run_delete import RunCitedError, delete_run
from molab.workspace import Run, Workspace


def _run(tmp_path: Path) -> tuple[Workspace, Run]:
    ws = Workspace(tmp_path / "ws", name="lab")
    ws.materialize()
    run = ws.add_project("p").add_experiment("e").add_run(params={"seed": 1})
    with run.start():
        pass
    return ws, run


def test_a_document_that_cites_the_run_refuses_and_one_under_it_does_not(
    tmp_path: Path,
) -> None:
    ws, run = _run(tmp_path)
    write_knowledge(run, name="notes", of=Note, created_by="test", text=f"run {run.id}\n")
    write_knowledge(ws.root, name="summary", of=Note, created_by="test", text=f"see {run.id}\n")

    with pytest.raises(RunCitedError) as caught:
        delete_run(ws, run)

    assert caught.value.citations == ("document knowledges/summary.md",)
    assert Path(str(run.resolve())).is_dir()


def test_a_product_another_run_takes_as_input_refuses(tmp_path: Path) -> None:
    ws, run = _run(tmp_path)
    from molab.workspace.domain import ExecutionMode

    with run.start(mode=ExecutionMode.RERUN) as ctx:
        asset = ctx.register(b"structure", title="final.pdb")
    run.experiment.add_run(params={"seed": 2}, inputs=(asset.id,))

    with pytest.raises(RunCitedError) as caught:
        delete_run(ws, run, with_assets=True)

    assert caught.value.citations == ("run projects/p/experiments/e/runs/seed=2 (input)",)
    assert Path(str(run.resolve())).is_dir()
