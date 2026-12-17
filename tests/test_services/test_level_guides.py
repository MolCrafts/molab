"""Every level has an ``AGENTS.md`` that leads an agent one level down (format spec §5).

The workspace, each project, experiment and run carry a guide whose managed
block molab renders from the same declarations it acts on. A guide depends
only on its level's kind, names the level's legal entries exactly as the
validator does, points down to the next guide and up to the one above.
"""

from __future__ import annotations

import functools
import shlex
import subprocess
from pathlib import Path
from typing import Any

import pytest
import typer

from molab.services.agent_guide import BEGIN_MARKER, END_MARKER, sync_agent_files
from molab.services.level_guide import LEVEL_COMMANDS, LEVELS
from molab.services.path_check import check_path
from molab.services.workspace_check import check_workspace, host_extra
from molab.workspace import Workspace
from molab.workspace.history import GitHistory
from molab.workspace.layout_names import legal_names


@pytest.fixture
def lab(tmp_path: Path) -> Workspace:
    ws = Workspace(tmp_path / "lab", name="lab")
    ws.materialize()
    experiment = ws.add_project("p").add_experiment("e")
    experiment.add_run(params={"t": 1})
    experiment.add_run(params={"t": 2})
    return ws


def _dirs(ws: Workspace) -> dict[str, Path]:
    root = Path(str(ws.resolve()))
    experiment = root / "projects" / "p" / "experiments" / "e"
    return {
        "workspace": root,
        "project": root / "projects" / "p",
        "experiment": experiment,
        "run": experiment / "runs" / "t=1",
    }


def _guide(directory: Path) -> str:
    return (directory / "AGENTS.md").read_text(encoding="utf-8")


@functools.cache
def _cli() -> Any:
    from molab.cli import app

    return typer.main.get_command(app)


def _leaf(argv: list[str]) -> Any:
    command: Any = _cli()
    for token in argv:
        children = getattr(command, "commands", None)
        if children is None:
            return command
        if token not in children:
            return None
        command = children[token]
    return None if getattr(command, "commands", None) is not None else command


class TestEveryLevel:
    def test_creating_a_level_writes_its_guide(self, lab: Workspace) -> None:
        for level, directory in _dirs(lab).items():
            text = _guide(directory)
            assert text.count(BEGIN_MARKER) == 1 and END_MARKER in text, level
            assert f"### This level: {level}" in text, level

    def test_each_guide_points_down_to_the_next_and_up_to_the_last(self, lab: Workspace) -> None:
        dirs = _dirs(lab)
        assert "**Entering a project, read its `AGENTS.md` first.**" in _guide(dirs["workspace"])
        assert "**Entering an experiment, read its `AGENTS.md` first.**" in _guide(dirs["project"])
        assert "**Entering a run, read its `AGENTS.md` first.**" in _guide(dirs["experiment"])
        run = _guide(dirs["run"])
        assert "`execution.json`" in run and "`traceback.txt`" in run
        for level in ("project", "experiment", "run"):
            assert "`../../AGENTS.md`" in _guide(dirs[level]), level
        assert "### Go up" not in _guide(dirs["workspace"])

    def test_a_guide_names_what_the_validator_accepts(self, lab: Workspace) -> None:
        for level, directory in _dirs(lab).items():
            text = _guide(directory)
            directories, files = legal_names(level, extra=host_extra())
            for name in directories:
                assert f"`{name}/`" in text, (level, name)
            for name in files:
                assert f"`{name}`" in text, (level, name)

    def test_a_guide_depends_only_on_its_kind(self, lab: Workspace) -> None:
        runs = _dirs(lab)["experiment"] / "runs"
        assert _guide(runs / "t=1") == _guide(runs / "t=2")

    @pytest.mark.parametrize("level", LEVELS)
    def test_every_command_a_level_offers_exists(self, level: str) -> None:
        for _task, command in LEVEL_COMMANDS[level]:
            argv = shlex.split(command)
            assert argv[0] == "molab", command
            words = [w for w in argv[1:] if not w.startswith("-") and w.islower()]
            assert any(_leaf(words[:n]) is not None for n in range(1, 4)), command

    def test_a_fresh_tree_checks_clean(self, lab: Workspace) -> None:
        sync_agent_files(lab)
        rules = {v.rule for v in check_workspace(lab).errors}
        assert not {"agents.missing", "agents.stale"} & rules, rules


class TestSync:
    def test_sync_restores_every_level_and_keeps_user_text(self, lab: Workspace) -> None:
        dirs = _dirs(lab)
        sync_agent_files(lab)
        (dirs["run"] / "AGENTS.md").unlink()
        experiment = dirs["experiment"] / "AGENTS.md"
        experiment.write_text(
            "Run these on GPU nodes.\n\n"
            + experiment.read_text(encoding="utf-8").replace("Go down", "Go sideways"),
            encoding="utf-8",
        )

        issues = {(v.rule, v.path) for v in check_workspace(lab).errors}
        assert ("agents.missing", "projects/p/experiments/e/runs/t=1/AGENTS.md") in issues
        assert ("agents.stale", "projects/p/experiments/e/AGENTS.md") in issues

        assert sync_agent_files(lab).levels_updated == 2
        assert experiment.read_text(encoding="utf-8").startswith("Run these on GPU nodes.\n")
        assert "Go sideways" not in experiment.read_text(encoding="utf-8")
        assert (dirs["run"] / "AGENTS.md").is_file()
        assert sync_agent_files(lab).levels_updated == 0
        rules = {v.rule for v in check_workspace(lab).errors}
        assert not {"agents.missing", "agents.stale"} & rules

    def test_a_broken_record_still_has_its_guide_checked(self, lab: Workspace) -> None:
        run = _dirs(lab)["run"]
        record = run / "index.md"
        record.write_text(record.read_text().replace("id:", "ident:", 1), encoding="utf-8")
        (run / "AGENTS.md").unlink()

        issues = {(v.rule, v.path) for v in check_workspace(lab).errors}

        assert ("agents.missing", "projects/p/experiments/e/runs/t=1/AGENTS.md") in issues


class TestCheckPath:
    def test_the_managed_block_is_molabs(self, lab: Workspace) -> None:
        guide = _dirs(lab)["run"] / "AGENTS.md"
        text = guide.read_text(encoding="utf-8")

        changed = check_path(guide, "edit", text.replace("Go down", "Go sideways"))

        assert changed.allowed is False
        assert changed.rule == "agents.managed"
        assert changed.command == "molab workspace agents sync"

    @pytest.mark.parametrize("level", LEVELS)
    def test_the_text_outside_it_is_yours(self, lab: Workspace, level: str) -> None:
        guide = _dirs(lab)[level] / "AGENTS.md"
        text = guide.read_text(encoding="utf-8")

        assert check_path(guide, "edit", "# Our rules\n\n" + text).allowed


def test_the_creation_commit_carries_the_guide(tmp_path: Path) -> None:
    ws = Workspace(tmp_path / "lab", name="lab")
    ws.materialize()
    GitHistory(ws.root).init()
    run = ws.add_project("p").add_experiment("e").add_run(params={"t": 1})

    tracked = subprocess.run(
        ["git", "ls-files"], cwd=str(ws.root), capture_output=True, text=True, check=True
    ).stdout.splitlines()
    rel = Path(str(run.run_dir)).relative_to(Path(str(ws.root))).as_posix()

    assert f"{rel}/AGENTS.md" in tracked
    assert "projects/p/experiments/e/AGENTS.md" in tracked
