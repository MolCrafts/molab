"""An attempt records which bytes of each input asset it started with (G14, D7).

A run names its inputs by asset id, and ``replace_bytes`` changes an asset's
bytes under the same id. ``Execution.inputs`` pins each input's digest at
start, so the record still says which bytes the attempt consumed.
"""

from __future__ import annotations

import json
from pathlib import Path

import pytest

from molab.workspace import Workspace
from molab.workspace.domain import ExecutionMode, InputPin
from molab.workspace.execution_fields import _IMMUTABLE_FIELDS


@pytest.fixture
def lab(tmp_path: Path) -> tuple[Workspace, Path]:
    ws = Workspace(tmp_path / "lab", name="Lab")
    ws.materialize()
    source = tmp_path / "data.csv"
    source.write_text("a\n1\n")
    return ws, source


def test_an_attempt_pins_the_digest_its_inputs_had_at_start(lab: tuple[Workspace, Path]) -> None:
    ws, source = lab
    project = ws.add_project("p")
    asset = project.import_asset("data", source)
    run = project.add_experiment("e").add_run(params={"t": 1}, inputs=(asset.id,))

    with run.start():
        pass
    source.write_text("a\n2\n")
    replaced = project.assets.replace_bytes(asset.id, source)
    with run.start(mode=ExecutionMode.RERUN):
        pass

    first, second = run.executions
    assert first.inputs == (InputPin(asset_id=asset.id, digest=asset.content.digest),)
    assert second.inputs == (InputPin(asset_id=asset.id, digest=replaced.content.digest),)
    assert asset.content.digest != replaced.content.digest


def test_a_run_without_inputs_writes_no_key(lab: tuple[Workspace, Path]) -> None:
    ws, _ = lab
    run = ws.add_project("p").add_experiment("e").add_run(params={"t": 1})

    with run.start():
        pass

    record = json.loads(
        (Path(str(run.run_dir)) / "executions" / "e01" / "execution.json").read_text()
    )
    assert "inputs" not in record
    assert run.executions[0].inputs == ()


def test_a_pin_is_a_start_time_fact_nothing_else_writes() -> None:
    assert "inputs" in _IMMUTABLE_FIELDS


def test_an_input_that_names_no_asset_is_not_pinned(lab: tuple[Workspace, Path]) -> None:
    ws, source = lab
    project = ws.add_project("p")
    asset = project.import_asset("data", source)
    run = project.add_experiment("e").add_run(params={"t": 1}, inputs=(asset.id,))
    project.assets.remove(asset.id)

    assert run.input_pins() == ()
