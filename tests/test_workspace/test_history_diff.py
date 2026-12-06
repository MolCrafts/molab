"""``molab history diff``: what changed to the science between two versions (G14, D6)."""

from __future__ import annotations

import json
import shutil
import subprocess
from pathlib import Path

import pytest
from typer.testing import CliRunner

import molab.cli
from molab.workspace import Workspace
from molab.workspace.history import GitHistory
from molab.workspace.history_diff import HistoryDiffError, diff_revisions

pytestmark = pytest.mark.skipif(shutil.which("git") is None, reason="git not on PATH")


def _head(root: Path) -> str:
    return subprocess.run(
        ["git", "rev-parse", "HEAD"], cwd=root, capture_output=True, text=True, check=True
    ).stdout.strip()


@pytest.fixture
def lab(tmp_path: Path) -> Workspace:
    ws = Workspace(tmp_path / "lab", name="lab")
    ws.materialize()
    assert GitHistory(ws.root).init()
    source = tmp_path / "data.csv"
    source.write_text("a\n1\n", encoding="utf-8")
    project = ws.add_project("p")
    project.import_asset("data", source)
    project.add_experiment("e")
    GitHistory(ws.root).sweep()
    return ws


def _kinds(changes: list) -> set[tuple[str, str]]:
    return {(c.kind, c.change) for c in changes}


def test_new_runs_attempts_and_replaced_bytes_are_named(lab: Workspace, tmp_path: Path) -> None:
    root = Path(str(lab.root))
    before = _head(root)
    project = lab.get_project("p")
    run = project.get_experiment("e").add_run(params={"t": 1})
    with run.start() as ctx:
        ctx.mark_succeeded()
    newer = tmp_path / "data2.csv"
    newer.write_text("a\n2\n", encoding="utf-8")
    asset = project.assets.list()[0]
    project.assets.replace_bytes(asset.id, newer)
    GitHistory(root).sweep()

    changes = diff_revisions(root, before, _head(root))

    assert {("run", "added"), ("attempt", "added"), ("asset", "replaced")} <= _kinds(changes)
    (replaced,) = [c for c in changes if c.change == "replaced"]
    assert (replaced.before, replaced.after) == (
        asset.content.digest,
        project.assets.get(asset.id).content.digest,
    )


def test_an_attempts_status_change_is_one_change(lab: Workspace) -> None:
    root = Path(str(lab.root))
    run = lab.get_project("p").get_experiment("e").add_run(params={"t": 1})
    ctx = run.start()
    ctx.__enter__()
    GitHistory(root).sweep()
    running = _head(root)
    ctx.mark_succeeded()
    ctx.__exit__(None, None, None)

    changes = diff_revisions(root, running)  # against the working tree

    (status,) = [c for c in changes if c.kind == "attempt"]
    assert (status.change, status.before, status.after) == ("status", "running", "succeeded")


def test_only_the_narrative_changed(lab: Workspace) -> None:
    root = Path(str(lab.root))
    before = _head(root)
    record = root / "projects" / "p" / "index.md"
    record.write_text(record.read_text(encoding="utf-8") + "\nNotes.\n", encoding="utf-8")

    (change,) = diff_revisions(root, before)

    assert (change.kind, change.change, change.path) == (
        "project",
        "narrative",
        "projects/p/index.md",
    )


def test_an_unknown_revision_is_an_error(lab: Workspace) -> None:
    with pytest.raises(HistoryDiffError):
        diff_revisions(lab.root, "no-such-rev")


def test_the_cli_prints_json(lab: Workspace) -> None:
    root = Path(str(lab.root))
    before = _head(root)
    lab.get_project("p").get_experiment("e").add_run(params={"t": 2})

    result = CliRunner().invoke(
        molab.cli.app, ["history", "diff", before, "--json", "-ws", str(root)]
    )

    assert result.exit_code == 0, result.output
    assert ("run", "added") in {(c["kind"], c["change"]) for c in json.loads(result.output)}
