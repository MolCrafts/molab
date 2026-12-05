"""``molab init`` writes a workspace a later command can open."""

from __future__ import annotations

import json
import shutil

import pytest
import typer
from typer.testing import CliRunner

from molab import frontmatter
from molab.cli.init_cmd import init
from molab.workspace import Workspace
from tests.support.records import read_record


@pytest.fixture
def app():
    cli = typer.Typer()
    cli.command("init")(init)
    cli.command("noop")(lambda: None)
    return cli


def test_init_writes_the_workspace_marker(tmp_path, app):
    target = tmp_path / "lab"
    result = CliRunner().invoke(app, ["init", str(target), "--name", "lab"])
    assert result.exit_code == 0, result.output
    marker = read_record(target)
    assert marker["name"] == "lab"
    assert marker["type"] == "workspace.root"


@pytest.mark.skipif(shutil.which("git") is None, reason="git is not installed")
def test_init_starts_the_history(tmp_path, app):
    target = tmp_path / "lab"
    CliRunner().invoke(app, ["init", str(target)])
    assert (target / ".git").is_dir()
    assert "**/assets/*/payload*" in (target / ".gitignore").read_text()


def test_init_is_idempotent_and_keeps_the_id(tmp_path, app):
    target = tmp_path / "lab"
    CliRunner().invoke(app, ["init", str(target)])
    first = read_record(target)["id"]
    CliRunner().invoke(app, ["init", str(target)])
    assert read_record(target)["id"] == first


def test_init_adopts_an_existing_directory_and_keeps_its_notes(tmp_path, app):
    target = tmp_path / "lab"
    target.mkdir()
    (target / "index.md").write_text("plain notes\n", encoding="utf-8")
    (target / "datasets").mkdir()
    (target / "datasets" / "a.txt").write_text("a", encoding="utf-8")

    result = CliRunner().invoke(app, ["init", str(target), "--name", "lab"])

    assert result.exit_code == 0, result.output
    record = read_record(target)
    assert record["type"] == "workspace.root"
    assert record["name"] == "lab"
    assert (
        frontmatter.split((target / "index.md").read_text(encoding="utf-8"))[1] == "plain notes\n"
    )
    assert (target / "datasets" / "a.txt").read_text(encoding="utf-8") == "a"
    assert Workspace.enclosing_root(target / "datasets" / "a.txt") == target


def test_init_refuses_a_tree_an_older_molab_wrote(tmp_path, app):
    target = tmp_path / "lab"
    target.mkdir()
    (target / "workspace.json").write_text(json.dumps({"id": "lab"}), encoding="utf-8")
    before = sorted(path.name for path in target.iterdir())

    result = CliRunner().invoke(app, ["init", str(target), "--name", "lab"])

    assert result.exit_code == 1
    assert "workspace.json" in result.output
    assert sorted(path.name for path in target.iterdir()) == before


def test_init_never_rewrites_a_sealed_attempt(tmp_path, app):
    from pathlib import Path

    from molab.workspace.domain import ExecutionStatus

    target = tmp_path / "lab"
    ws = Workspace(target, name="lab")
    run = ws.add_project("p").add_experiment("e").add_run(params={"seed": 1})
    execution = run.create_execution()
    run.cancel(execution.id)
    record_path = Path(str(run.path)) / "executions" / execution.id / "execution.json"
    before = record_path.read_bytes()

    result = CliRunner().invoke(app, ["init", str(target)])

    assert result.exit_code == 0, result.output
    assert record_path.read_bytes() == before
    reread = Workspace.load(target).get_project("p").get_experiment("e").get_run(run.id)
    assert [item.status for item in reread.executions] == [ExecutionStatus.CANCELLED]
