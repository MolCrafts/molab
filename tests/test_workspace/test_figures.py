import json
from pathlib import Path

import pytest
from typer.testing import CliRunner

import molab.cli
from molab.workspace import Workspace
from molab.workspace.layout_names import classify_entry

DATA = Path(__file__).parents[1] / "data" / "figures"


def test_run_figure(tmp_path: Path) -> None:
    ws = Workspace(tmp_path / "lab", name="lab")
    ws.materialize()
    run = ws.add_project("md").add_experiment("tg").add_run(params={})
    with run.start() as ctx:
        path = ctx.figure("energy", json.loads((DATA / "point.json").read_text()))
        assert path == run.path / "energy.mlp.vl.json"
        assert classify_entry("run", path.name, False) is None
        ctx.mark_succeeded()
    runner = CliRunner()
    for source, code in [("layer", 0), ("invalid", 1)]:
        result = runner.invoke(
            molab.cli.app,
            ["runs", "figure", run.id, "energy", str(DATA / f"{source}.json"), "-ws", str(ws.root)],
        )
        assert result.exit_code == code, result.output
        assert json.loads(path.read_text()) == json.loads((DATA / "layer.json").read_text())
    with pytest.raises(ValueError):
        run.figure("../escape", json.loads(path.read_text()))
