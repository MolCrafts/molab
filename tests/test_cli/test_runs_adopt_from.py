"""``molab runs adopt … --from DIR`` folds a ``molab.track()`` directory (D94).

A script with no molab around it wrote stdout, metrics and staged files
into an offline directory. What the sealed attempt carries is owned by
``tests/test_workspace/test_track.py``; this file pins the CLI's part: the
times come from ``track.json`` unless a flag names them, and a bad directory
is refused before the run changes.
"""

from __future__ import annotations

import json
from datetime import datetime
from pathlib import Path

import pytest
from typer.testing import CliRunner

from molab.cli import app
from molab.workspace import Workspace, tracking_state
from molab.workspace.tracking_staging import TRACK_RECORD, OfflineTracker

runner = CliRunner()


@pytest.fixture(autouse=True)
def _no_process_tracker(monkeypatch):
    monkeypatch.setattr(tracking_state, "_PROCESS", None)


@pytest.fixture
def lab(tmp_path: Path) -> Path:
    ws = Workspace(tmp_path / "lab")
    ws.materialize()
    ws.add_project("alpha").add_experiment("sweep")
    return Path(str(ws.resolve()))


@pytest.fixture
def tracked(tmp_path: Path) -> Path:
    """What ``molab.track(dir)`` left behind in a script outside molab."""
    root = tmp_path / "scratch-run" / "molab-track"
    tracker = OfflineTracker(root)
    tracker.write_stdio("stdout", "epoch 1\nepoch 2\n")
    tracker.metrics.scalar("loss", 0.5, 1)
    tracker.metrics.scalar("loss", 0.2, 2)
    plot = tmp_path / "scratch-run" / "loss.png"
    plot.write_bytes(b"\x89PNG")
    tracker.register(plot, title="loss.png", media_type="image/png")
    tracker.register({"best": 0.2}, title="summary.json")
    tracker.close()
    return root


def test_from_dir_is_timed_from_track_json(lab: Path, tracked: Path) -> None:
    meta = json.loads((tracked / TRACK_RECORD).read_text())
    result = runner.invoke(
        app,
        [
            "runs", "adopt", "lr=0.1", "-p", "alpha", "-e", "sweep",
            "--from", str(tracked),
            "--params", '{"lr": 0.1}',
            "--json",
            "-ws", str(lab),
        ],
    )  # fmt: skip
    assert result.exit_code == 0, result.output
    payload = json.loads(result.stdout)
    assert payload["run_created"] is True
    assert payload["status"] == "succeeded"
    assert datetime.fromisoformat(payload["started_at"]) == datetime.fromisoformat(
        meta["started_at"]
    )
    assert datetime.fromisoformat(payload["finished_at"]) == datetime.fromisoformat(
        meta["finished_at"]
    )

    attempt = lab / payload["path"]
    assert (attempt / "stdout.log").read_text() == "epoch 1\nepoch 2\n"


def test_explicit_times_win_over_track_json(lab: Path, tracked: Path) -> None:
    result = runner.invoke(
        app,
        [
            "runs", "adopt", "lr=0.2", "-p", "alpha", "-e", "sweep",
            "--from", str(tracked),
            "--params", '{"lr": 0.2}',
            "--started", "2026-10-01T10:00:00+00:00",
            "--json",
            "-ws", str(lab),
        ],
    )  # fmt: skip
    assert result.exit_code == 0, result.output
    payload = json.loads(result.stdout)
    assert payload["started_at"].startswith("2026-10-01T10:00:00")


def test_a_bad_manifest_line_refuses_before_the_run_changes(lab: Path, tracked: Path) -> None:
    manifest = tracked / "work" / "_molab" / "staged.jsonl"
    manifest.write_text(manifest.read_text(encoding="utf-8") + "not-json\n", encoding="utf-8")
    before = sorted(p.relative_to(tracked) for p in tracked.rglob("*"))
    run = Workspace(lab).get_project("alpha").get_experiment("sweep").add_run(params={"lr": 0.3})

    result = runner.invoke(
        app,
        [
            "runs",
            "adopt",
            "lr=0.3",
            "-p",
            "alpha",
            "-e",
            "sweep",
            "--from",
            str(tracked),
            "-ws",
            str(lab),
        ],
    )
    assert result.exit_code == 1
    assert "not JSON" in result.output
    assert sorted(p.relative_to(tracked) for p in tracked.rglob("*")) == before
    assert run.executions == []


def test_a_missing_directory_is_refused(lab: Path, tmp_path: Path) -> None:
    result = runner.invoke(
        app,
        [
            "runs", "adopt", "lr=0.4", "-p", "alpha", "-e", "sweep",
            "--from", str(tmp_path / "nope"),
            "--params", '{"lr": 0.4}',
            "-ws", str(lab),
        ],
    )  # fmt: skip
    assert result.exit_code == 1
    assert "not a directory" in " ".join(result.output.split())
