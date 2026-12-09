"""``services.session_check`` — a session is held to the files it wrote, and to nothing else."""

from __future__ import annotations

import os
import time
from pathlib import Path
from typing import Any

import pytest

from molab import frontmatter
from molab.services import session_check
from molab.services.workspace_check import SNAPSHOT_TTL
from molab.workspace import Workspace


@pytest.fixture(autouse=True)
def _sessions(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> Path:
    home = tmp_path / "sessions"
    monkeypatch.setenv(session_check.SESSION_DIR_ENV, str(home))
    return home


def _lab(path: Path) -> dict[str, Any]:
    ws = Workspace(path)
    ws.materialize()
    exp = ws.add_project("alpha").add_experiment("sweep")
    exp.add_run(params={"t": 1})
    root = Path(str(ws.resolve()))
    return {"root": root, "exp": root / "projects/alpha/experiments/sweep"}


@pytest.fixture
def lab(tmp_path: Path) -> dict[str, Any]:
    return _lab(tmp_path / "lab")


def _break_record(index: Path) -> None:
    """Make an ``index.md`` record illegal the way a shell edit would, behind the gate's back."""
    meta, body = frontmatter.split(index.read_text(encoding="utf-8"))
    meta.pop("id")
    index.write_text(frontmatter.dump(meta, body), encoding="utf-8")


class TestWriteSet:
    def test_an_allowed_write_in_a_workspace_is_recorded(self, lab: dict[str, Any]) -> None:
        target = lab["exp"] / "scratch" / "try.py"
        verdict = session_check.check_path("s1", target, "write", "x")
        assert verdict.allowed
        assert session_check.written("s1") == {
            os.path.realpath(lab["root"]): ("projects/alpha/experiments/sweep/scratch/try.py",)
        }

    def test_a_refused_write_is_not_recorded(self, lab: dict[str, Any]) -> None:
        verdict = session_check.check_path("s1", lab["exp"] / "analysis.py", "write", "x")
        assert verdict.allowed is False
        assert session_check.written("s1") == {}

    def test_a_write_outside_any_workspace_is_not_recorded(self, tmp_path: Path) -> None:
        assert session_check.check_path("s1", tmp_path / "notes.txt", "write", "x").allowed
        assert session_check.written("s1") == {}
        assert not session_check.session_dir().exists()

    def test_a_command_records_every_file_it_names(self, lab: dict[str, Any]) -> None:
        command = "mkdir -p scratch/a && cp /tmp/x.py scratch/a/x.py && echo hi > scratch/log.txt"
        assert session_check.check_command("s1", command, lab["exp"]).allowed
        base = "projects/alpha/experiments/sweep/scratch"
        assert set(session_check.written("s1")[os.path.realpath(lab["root"])]) == {
            f"{base}/a",
            f"{base}/a/x.py",
            f"{base}/log.txt",
        }

    def test_a_refused_or_unreadable_command_records_nothing(self, lab: dict[str, Any]) -> None:
        assert (
            session_check.check_command("s1", "cp /tmp/x.py plot.py", lab["exp"]).allowed is False
        )
        assert session_check.check_command("s1", "mv 'unterminated", lab["exp"]).allowed
        assert session_check.written("s1") == {}

    def test_the_verdict_is_the_plain_checks_verdict(self, lab: dict[str, Any]) -> None:
        from molab.services import workspace_check

        target = lab["exp"] / "analysis.py"
        assert session_check.check_path("s1", target, "write", "x") == workspace_check.check_path(
            target, "write", "x"
        )
        command = "cp /tmp/x.py plot.py"
        assert session_check.check_command(
            "s1", command, lab["exp"]
        ) == workspace_check.check_command(command, lab["exp"])

    def test_sessions_do_not_share_a_write_set(self, lab: dict[str, Any]) -> None:
        session_check.check_path("s1", lab["exp"] / "scratch" / "a.py", "write", "x")
        session_check.check_path("s2", lab["exp"] / "scratch" / "b.py", "write", "x")
        assert [len(paths) for paths in session_check.written("s1").values()] == [1]
        assert session_check.written("s2") != session_check.written("s1")

    def test_a_repeated_write_is_one_row(self, lab: dict[str, Any], _sessions: Path) -> None:
        for _ in range(3):
            session_check.check_path("s1", lab["exp"] / "scratch" / "a.py", "write", "x")
        assert len((_sessions / "s1.jsonl").read_text().splitlines()) == 1

    def test_old_write_sets_are_dropped_when_a_session_starts(
        self, lab: dict[str, Any], _sessions: Path
    ) -> None:
        _sessions.mkdir()
        old = _sessions / "old.jsonl"
        old.write_text("")
        stale = time.time() - SNAPSHOT_TTL.total_seconds() - 60
        os.utime(old, (stale, stale))
        session_check.check_path("s1", lab["exp"] / "scratch" / "a.py", "write", "x")
        assert not old.exists()


class TestCheckSession:
    def test_a_session_that_wrote_nothing_owes_nothing(self, lab: dict[str, Any]) -> None:
        (lab["exp"] / "stray.txt").write_text("someone else's")
        verdict = session_check.check_session("s1")
        assert (verdict.in_workspace, verdict.allowed) == (False, True)

    def test_legal_files_are_allowed(self, lab: dict[str, Any]) -> None:
        target = lab["exp"] / "scratch" / "try.py"
        session_check.check_path("s1", target, "write", "x")
        target.parent.mkdir(exist_ok=True)
        target.write_text("x")
        verdict = session_check.check_session("s1")
        assert (verdict.in_workspace, verdict.allowed) == (True, True)
        assert verdict.root == os.path.realpath(lab["root"])

    def test_an_error_on_a_file_the_session_wrote_blocks(self, lab: dict[str, Any]) -> None:
        index = lab["exp"] / "index.md"
        # The gate judges a write before it happens; this judges what is on disk afterwards.
        session_check._record(
            "s1", [(os.path.realpath(lab["root"]), "projects/alpha/experiments/sweep/index.md")]
        )
        _break_record(index)
        verdict = session_check.check_session("s1")
        assert verdict.allowed is False
        assert verdict.rule
        # A record's error is anchored at its level; the level's record is the file the session wrote.
        assert [(issue.rule, issue.path) for issue in verdict.issues] == [
            ("index.frontmatter", "projects/alpha/experiments/sweep")
        ]
        assert "this session wrote" in verdict.reason

    def test_errors_on_other_files_are_not_the_sessions(self, lab: dict[str, Any]) -> None:
        target = lab["exp"] / "scratch" / "try.py"
        session_check.check_path("s1", target, "write", "x")
        target.parent.mkdir(exist_ok=True)
        target.write_text("x")
        # Someone else, or a rule that changed, left errors in the same experiment and beyond.
        (lab["exp"] / "stray.txt").write_text("x")
        _break_record(lab["root"] / "projects" / "alpha" / "index.md")
        assert session_check.check_session("s1").allowed

    def test_a_broken_record_is_not_owed_by_a_session_that_wrote_another_file_there(
        self, lab: dict[str, Any]
    ) -> None:
        target = lab["exp"] / "scratch" / "try.py"
        session_check.check_path("s1", target, "write", "x")
        target.parent.mkdir(exist_ok=True)
        target.write_text("x")
        _break_record(lab["exp"] / "index.md")
        assert session_check.check_session("s1").allowed

    def test_a_file_under_a_directory_the_session_made_is_its_own(
        self, lab: dict[str, Any]
    ) -> None:
        root = os.path.realpath(lab["root"])
        session_check._record("s1", [(root, "projects/alpha/experiments/sweep/extra")])
        (lab["exp"] / "extra").mkdir()
        (lab["exp"] / "extra" / "a.py").write_text("x")
        verdict = session_check.check_session("s1")
        assert verdict.allowed is False
        assert all(
            issue.path.startswith("projects/alpha/experiments/sweep/extra")
            for issue in verdict.issues
        )

    def test_a_file_written_and_then_removed_owes_nothing(self, lab: dict[str, Any]) -> None:
        root = os.path.realpath(lab["root"])
        session_check._record("s1", [(root, "projects/alpha/experiments/sweep/gone.py")])
        (lab["exp"] / "stray.txt").write_text("x")
        verdict = session_check.check_session("s1")
        assert (verdict.in_workspace, verdict.allowed) == (False, True)

    def test_fixing_the_file_clears_the_block(self, lab: dict[str, Any]) -> None:
        index = lab["exp"] / "index.md"
        good = index.read_text()
        session_check._record(
            "s1", [(os.path.realpath(lab["root"]), "projects/alpha/experiments/sweep/index.md")]
        )
        _break_record(index)
        assert session_check.check_session("s1").allowed is False
        index.write_text(good)
        assert session_check.check_session("s1").allowed

    def test_two_workspaces_give_absolute_paths(self, lab: dict[str, Any], tmp_path: Path) -> None:
        other = _lab(tmp_path / "other")
        for item in (lab, other):
            rel = "projects/alpha/experiments/sweep/index.md"
            session_check._record("s1", [(os.path.realpath(item["root"]), rel)])
            _break_record(item["exp"] / "index.md")
        verdict = session_check.check_session("s1")
        assert verdict.allowed is False and verdict.root is None
        assert {issue.path for issue in verdict.issues} == {
            f"{os.path.realpath(item['root'])}/projects/alpha/experiments/sweep"
            for item in (lab, other)
        }

    def test_a_workspace_that_is_gone_is_skipped(self, lab: dict[str, Any], tmp_path: Path) -> None:
        session_check._record("s1", [(str(tmp_path / "nowhere"), "projects/p/index.md")])
        assert session_check.check_session("s1").allowed
