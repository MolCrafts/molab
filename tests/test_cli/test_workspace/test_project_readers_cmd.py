"""``molab project readers {add,ls,test,remove}``: one spelling, JSON on stdout, errors on stderr."""

from __future__ import annotations

import json
from pathlib import Path

import pytest
from typer.testing import CliRunner

import molab.cli
from molab.workspace import Workspace
from tests.test_plugins.test_metrics_ingest.test_project_readers import READER


@pytest.fixture
def lab(tmp_path: Path) -> Workspace:
    ws = Workspace(tmp_path / "lab", name="lab")
    ws.materialize()
    project = ws.add_project("p")
    run = project.add_experiment("e").add_run(params={})
    with run.start() as ctx:
        task = ctx.task_workdir("train")
        task.mkdir(parents=True, exist_ok=True)
        (task / "train.log").write_text("# train\n0 2.0\n10 1.0\n", encoding="utf-8")
        ctx.mark_succeeded()
    readers = Path(str(project.path)) / "work" / "readers"
    readers.mkdir(parents=True)
    (readers / "train_log.py").write_text(READER, encoding="utf-8")
    return ws


def _cli(ws: Workspace, *args: str):
    return CliRunner().invoke(molab.cli.app, ["project", "readers", *args, "-ws", str(ws.root)])


def test_add_ls_test_remove(lab: Workspace) -> None:
    source = "work/readers/train_log.py:TrainLogReader"

    added = _cli(lab, "add", source, "--name", "train", "--pattern", "**/train.log", "--json")
    listed = _cli(lab, "ls", "-p", "p", "--json")
    tried = _cli(lab, "test", "train", "--json")
    removed = _cli(lab, "remove", "train")

    assert added.exit_code == 0, added.output
    assert json.loads(added.stdout)["matched"] == 1
    rows = {row["name"]: row for row in json.loads(listed.stdout)}
    assert rows["train"]["kind"] == "project"
    assert rows["train"]["sniff_failed"] == 0
    result = json.loads(tried.stdout)
    assert (result["read"], result["series"]) == (1, ["loss"])
    assert removed.exit_code == 0, removed.output
    assert "train" not in {row["name"] for row in json.loads(_cli(lab, "ls", "--json").stdout)}


def test_a_reader_that_does_not_load_is_an_error_on_stderr(lab: Workspace) -> None:
    result = _cli(lab, "add", "work/readers/train_log.py:Nope", "--name", "x", "--pattern", "*")

    assert result.exit_code == 1
    assert result.stdout == ""
    assert "Error:" in result.stderr


def test_several_projects_need_p(lab: Workspace) -> None:
    lab.add_project("q")

    result = _cli(lab, "ls")

    assert result.exit_code == 1
    assert "Projects: p, q" in result.stderr
