"""``services.session_check`` — a session is held to the files it wrote, and to nothing else."""

from __future__ import annotations

import os
from pathlib import Path
from typing import Any

import pytest

from molab import frontmatter
from molab.services import session_check
from molab.services.transcript import SessionWrites
from molab.workspace import Workspace


@pytest.fixture
def writes() -> SessionWrites:
    return SessionWrites()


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


def _old_format(path: Path) -> Path:
    """A workspace an older molab wrote: its root record carries keys this molab refuses."""
    root = _lab(path)["root"]
    index = root / "index.md"
    meta, body = frontmatter.split(index.read_text(encoding="utf-8"))
    meta["schema_version"] = 1
    index.write_text(frontmatter.dump(meta, body), encoding="utf-8")
    return root


class TestCheckSession:
    def test_a_workspace_in_an_older_format_is_named_not_fatal(
        self, writes: SessionWrites, tmp_path: Path
    ) -> None:
        # A shell command only named the old tree (a find over it); the hook must still answer.
        old = _old_format(tmp_path / "old")
        writes.since[old / "projects"] = 0.0
        verdict = session_check.check_session(writes)
        assert (verdict.in_workspace, verdict.allowed) == (False, True)
        assert os.path.realpath(old) in verdict.reason

    def test_an_older_workspace_does_not_hide_errors_in_another(
        self, writes: SessionWrites, lab: dict[str, Any], tmp_path: Path
    ) -> None:
        old = _old_format(tmp_path / "old")
        writes.since[old / "projects"] = 0.0
        index = lab["exp"] / "index.md"
        writes.files.add(index)
        _break_record(index)
        verdict = session_check.check_session(writes)
        assert verdict.allowed is False
        assert verdict.root == os.path.realpath(lab["root"])
        assert os.path.realpath(old) in verdict.reason

    def test_a_session_that_wrote_nothing_owes_nothing(
        self, writes: SessionWrites, lab: dict[str, Any]
    ) -> None:
        (lab["exp"] / "stray.txt").write_text("someone else's")
        verdict = session_check.check_session(writes)
        assert (verdict.in_workspace, verdict.allowed) == (False, True)

    def test_legal_files_are_allowed(self, writes: SessionWrites, lab: dict[str, Any]) -> None:
        target = lab["exp"] / "scratch" / "try.py"
        writes.files.add(target)
        target.parent.mkdir(exist_ok=True)
        target.write_text("x")
        verdict = session_check.check_session(writes)
        assert (verdict.in_workspace, verdict.allowed) == (True, True)
        assert verdict.root == os.path.realpath(lab["root"])

    def test_an_error_on_a_file_the_session_wrote_blocks(
        self, writes: SessionWrites, lab: dict[str, Any]
    ) -> None:
        index = lab["exp"] / "index.md"
        writes.files.add(index)
        _break_record(index)
        verdict = session_check.check_session(writes)
        assert verdict.allowed is False
        assert verdict.rule
        # A record's error is anchored at its level; the level's record is the file the session wrote.
        assert [(issue.rule, issue.path) for issue in verdict.issues] == [
            ("index.frontmatter", "projects/alpha/experiments/sweep")
        ]
        assert "this session wrote" in verdict.reason

    def test_errors_on_other_files_are_not_the_sessions(
        self, writes: SessionWrites, lab: dict[str, Any]
    ) -> None:
        target = lab["exp"] / "scratch" / "try.py"
        writes.files.add(target)
        target.parent.mkdir(exist_ok=True)
        target.write_text("x")
        # Someone else, or a rule that changed, left errors in the same experiment and beyond;
        # a broken record of the level the session wrote in is not its own either.
        (lab["exp"] / "stray.txt").write_text("x")
        _break_record(lab["exp"] / "index.md")
        _break_record(lab["root"] / "projects" / "alpha" / "index.md")
        assert session_check.check_session(writes).allowed

    def test_a_file_under_a_directory_the_session_made_is_its_own(
        self, writes: SessionWrites, lab: dict[str, Any]
    ) -> None:
        root = os.path.realpath(lab["root"])
        writes.files.add(Path(root, "projects/alpha/experiments/sweep/extra"))
        (lab["exp"] / "extra").mkdir()
        (lab["exp"] / "extra" / "a.py").write_text("x")
        verdict = session_check.check_session(writes)
        assert verdict.allowed is False
        assert all(
            issue.path.startswith("projects/alpha/experiments/sweep/extra")
            for issue in verdict.issues
        )

    def test_a_file_written_and_then_removed_owes_nothing(
        self, writes: SessionWrites, lab: dict[str, Any]
    ) -> None:
        root = os.path.realpath(lab["root"])
        writes.files.add(Path(root, "projects/alpha/experiments/sweep/gone.py"))
        (lab["exp"] / "stray.txt").write_text("x")
        verdict = session_check.check_session(writes)
        assert (verdict.in_workspace, verdict.allowed) == (False, True)

    def test_fixing_the_file_clears_the_block(
        self, writes: SessionWrites, lab: dict[str, Any]
    ) -> None:
        index = lab["exp"] / "index.md"
        good = index.read_text()
        writes.files.add(index)
        _break_record(index)
        assert session_check.check_session(writes).allowed is False
        index.write_text(good)
        assert session_check.check_session(writes).allowed

    def test_two_workspaces_give_absolute_paths(
        self, writes: SessionWrites, lab: dict[str, Any], tmp_path: Path
    ) -> None:
        other = _lab(tmp_path / "other")
        for item in (lab, other):
            rel = "projects/alpha/experiments/sweep/index.md"
            writes.files.add(item["root"] / rel)
            _break_record(item["exp"] / "index.md")
        verdict = session_check.check_session(writes)
        assert verdict.allowed is False and verdict.root is None
        assert {issue.path for issue in verdict.issues} == {
            f"{os.path.realpath(item['root'])}/projects/alpha/experiments/sweep"
            for item in (lab, other)
        }

    def test_a_workspace_that_is_gone_is_skipped(
        self, writes: SessionWrites, lab: dict[str, Any], tmp_path: Path
    ) -> None:
        writes.files.add(tmp_path / "nowhere/projects/p/index.md")
        assert session_check.check_session(writes).allowed


def test_command_names_two_workspaces_from_outside(tmp_path: Path) -> None:
    first = _lab(tmp_path / "first lab")
    second = _lab(tmp_path / "second")
    for lab in first, second:
        (lab["exp"] / "stray.py").touch()
    writes = SessionWrites()
    writes.shell("cd 'first lab' && python job.py --workspace=../second", tmp_path, 0)
    verdict = session_check.check_session(writes)
    assert {issue.path for issue in verdict.issues} == {
        str(lab["exp"] / "stray.py") for lab in (first, second)
    }


def test_an_inline_script_argument_names_no_location(tmp_path: Path) -> None:
    script = "import json\n" + "x = 1\n" * 400  # longer than any file name
    writes = SessionWrites()
    writes.shell(f"python3 -c '{script}'", tmp_path, 0)
    assert writes.since == {tmp_path: 0}
