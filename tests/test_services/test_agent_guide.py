"""``services.agent_guide`` — the AGENTS.md block is rendered from code and kept in place."""

from __future__ import annotations

import functools
import shlex
from pathlib import Path
from typing import Any

import pytest
import typer

from molab.services.agent_guide import (
    AGENT_COMMANDS,
    AGENT_CONTEXT,
    AGENT_PYTHON,
    BEGIN_MARKER,
    END_MARKER,
    render_agent_guide,
    splice_block,
    sync_agent_files,
)
from molab.services.workspace_check import baseline_path
from molab.workspace import Workspace


@pytest.fixture
def ws(tmp_path: Path) -> Workspace:
    workspace = Workspace(tmp_path / "lab", name="lab")
    workspace.materialize()
    return workspace


@functools.cache
def _cli() -> Any:
    from molab.cli import app

    return typer.main.get_command(app)


def _leaf(argv: list[str]) -> Any:
    """The command *argv* (after ``molab``) reaches in the CLI, or ``None``.

    typer ships its own click, so a group is recognised by its ``commands``.
    """
    command: Any = _cli()
    for token in argv:
        children = getattr(command, "commands", None)
        if children is None:
            return command
        if token not in children:
            return None
        command = children[token]
    return None if getattr(command, "commands", None) is not None else command


class TestRender:
    def test_every_command_in_the_table_exists(self) -> None:
        for _task, line in AGENT_COMMANDS:
            argv = shlex.split(line)
            assert argv[0] == "molab"
            leaf = _leaf(argv[1:])
            assert leaf is not None, line
            options = {opt for param in leaf.params for opt in param.opts}
            flags = {token.strip("[]") for token in argv if token.lstrip("[").startswith("--")}
            assert flags <= options, (line, flags - options)

    def test_every_python_line_imports(self, ws: Workspace) -> None:
        import molab

        block = render_agent_guide(ws)
        for task, line in AGENT_PYTHON:
            module, _, names = line.partition(" import ")
            assert module == "from molab"
            for name in names.split(","):
                assert hasattr(molab, name.strip()), line
            assert f"| {task} | `{line}` |" in block

    def test_every_context_call_resolves_on_both_contexts(self, ws: Workspace) -> None:
        from molab.workflow import TaskContext
        from molab.workspace.execution_context import ExecutionContext
        from molab.workspace.tracked_metrics import BufferedMetrics, TrackedMetrics

        assert isinstance(ExecutionContext.metrics, property)
        assert isinstance(TaskContext.metrics, property)
        block = render_agent_guide(ws)
        for task, line in AGENT_CONTEXT:
            head, _, args = line.partition("(")
            if head == "ctx.figure":
                assert args == "name, spec)"
                assert callable(ExecutionContext.figure) and callable(TaskContext.figure)
                assert f"| {task} | `{line}` |" in block
                continue
            assert args == "...)", line
            root, attribute, method = head.split(".")
            assert (root, attribute) == ("ctx", "metrics"), line
            assert callable(getattr(TrackedMetrics, method)), line
            assert callable(getattr(BufferedMetrics, method)), line
            assert f"| {task} | `{line}` |" in block

    def test_code_is_offered_only_as_a_workflow(self, ws: Workspace) -> None:
        """The guide's path for computation is a workflow run by molab; it does not
        steer agents to plain scripts tracked from outside."""
        block = render_agent_guide(ws)
        assert "| Execute a workflow | `molab run workflow.py` |" in block
        assert "plain script" not in block
        assert "from molab import track" not in block
        assert "molab runs adopt PROJECT EXPERIMENT RUN --from DIR" not in block

    def test_the_block_is_derived_from_the_layout_constants(self, ws: Workspace) -> None:
        block = render_agent_guide(ws)
        assert block.startswith(BEGIN_MARKER) and block.rstrip().endswith(END_MARKER)
        for name in ("scratch/", "executions/e01/", "execution.json", "knowledges/<slug>.md"):
            assert name in block
        for klass in ("Note", "Literature", "Report", "Finding", "Plan", "Observation"):
            assert f"`{klass}`" in block
        assert "| `Hypothesis` | What do we claim will turn out to be true? |" in block
        assert "standing choice" not in block
        from molab.workspace.execution_dirs import list_execution_dirs

        for directory in list_execution_dirs():
            assert f"{directory.name}/" in block
        assert "index.children" not in block
        assert "The tree is the index" in block
        assert "molab check tree --new-only" in block
        assert "### Tools" in block
        assert "molplot for figures" in block
        assert "report that gap and continue" in block


class TestSplice:
    def test_text_outside_the_markers_is_kept(self) -> None:
        text = f"# Mine\n\nbefore\n{BEGIN_MARKER}\nold\n{END_MARKER}\nafter\n"
        out = splice_block(text, f"{BEGIN_MARKER}\nnew\n{END_MARKER}\n")
        assert out == f"# Mine\n\nbefore\n{BEGIN_MARKER}\nnew\n{END_MARKER}\nafter\n"

    def test_a_file_without_markers_gains_the_block_at_the_end(self) -> None:
        out = splice_block("# Mine\n", "B\n")
        assert out == "# Mine\n\nB\n"
        assert splice_block("", "B\n") == "B\n"


class TestSync:
    def test_sync_is_idempotent_and_preserves_user_content(self, ws: Workspace) -> None:
        root = Path(str(ws.resolve()))
        (root / "AGENTS.md").write_text("# Lab rules\n\nAsk before deleting.\n")
        (root / "CLAUDE.md").write_text("Use SI units.")

        first = sync_agent_files(ws)
        agents = (root / "AGENTS.md").read_text()
        claude = (root / "CLAUDE.md").read_text()
        second = sync_agent_files(ws)

        assert first.agents_written and first.baseline_written
        assert "**/experiments/*/scratch/" in first.ignore_rules_added
        assert agents.startswith("# Lab rules\n\nAsk before deleting.\n")
        assert agents.count(BEGIN_MARKER) == 1
        assert claude == "Use SI units."
        assert not (second.agents_written or second.baseline_written)
        assert second.ignore_rules_added == ()
        assert (root / "AGENTS.md").read_text() == agents
        assert (root / "CLAUDE.md").read_text() == claude
        assert baseline_path(ws).exists()

    def test_a_synced_workspace_validates_clean(self, ws: Workspace) -> None:
        from molab.services.workspace_check import check_workspace

        sync_agent_files(ws)
        assert check_workspace(ws).ok, check_workspace(ws).violations

    def test_project_scaffold_is_the_same_for_cli_and_sdk(self, ws: Workspace) -> None:
        from typer.testing import CliRunner

        from molab.cli import app
        from molab.knowledge import Goal
        from molab.services.workspace_check import check_workspace

        sdk = ws.add_project("sdk")
        runner = CliRunner()
        result = runner.invoke(app, ["project", "create", "cli", "-ws", str(ws.root)])
        assert result.exit_code == 0, result.output
        cli = ws.project("cli")
        for project in (sdk, cli):
            root = project.resolve()
            guide = (root / "AGENTS.md").read_text(encoding="utf-8")
            assert "(knowledges/goal.md)" in guide
            assert not (root / "CLAUDE.md").exists()
            assert (root / "work").is_dir()
            goal = Goal(project, "goal")
            assert "## Acceptance criteria" in goal.read()
            assert goal.frontmatter()["class"] == "Goal"
        assert Goal(sdk, "goal").read() == Goal(cli, "goal").read()
        result = runner.invoke(
            app,
            ["knowledge", "read", "projects/cli/knowledges/goal.md", "--workspace", str(ws.root)],
        )
        assert result.exit_code == 0 and "Acceptance criteria" in result.output, result.output
        result = runner.invoke(
            app,
            [
                "knowledge",
                "write",
                "milestone-audit",
                "Verify the stored benchmark.",
                "--on",
                "projects/cli",
                "--class",
                "Goal",
                "--workspace",
                str(ws.root),
            ],
        )
        assert result.exit_code == 0, result.output
        assert Goal(cli, "milestone-audit").read().strip() == "Verify the stored benchmark."
        assert check_workspace(ws).ok, check_workspace(ws).violations

    def test_project_sync_repairs_missing_files_and_keeps_existing_content(
        self, ws: Workspace
    ) -> None:
        from molab.knowledge import Goal

        project = ws.add_project("p")
        root = Path(str(project.resolve()))
        goal = Goal(project, "goal")
        goal.write("Verify the result.\n")
        contents = Path(goal.path).read_bytes()
        agents = root / "AGENTS.md"
        agents.write_bytes(b"Custom rules\r\n" + agents.read_bytes())
        (root / "CLAUDE.md").write_text("Custom memory.", encoding="utf-8")
        (root / "work").rmdir()

        assert ws.project("p").id == project.id
        assert not (root / "work").exists()
        assert sync_agent_files(ws).levels_updated == 1
        assert (root / "work").is_dir()
        assert agents.read_bytes().startswith(b"Custom rules\r\n")
        assert (root / "CLAUDE.md").read_text(encoding="utf-8") == "Custom memory."
        assert Path(goal.path).read_bytes() == contents
        assert sync_agent_files(ws).levels_updated == 0

        agents.unlink()
        assert ws.add_project("p").id == project.id
        assert agents.is_file()
        assert Path(goal.path).read_bytes() == contents

    def test_older_project_goal_name_collision_preserves_its_note(self, ws: Workspace) -> None:
        from molab.knowledge import Goal, Note

        project = ws.add_project("p")
        path = Path(Goal(project, "goal").path)
        path.unlink()
        note = Note(project, "goal")
        note.write("# My note\n")

        assert sync_agent_files(ws).levels_updated == 1
        assert note.read() == "# My note\n"
        assert Goal(project, "project-goal").exists()
        assert "(knowledges/project-goal.md)" in (project.resolve() / "AGENTS.md").read_text(
            encoding="utf-8"
        )
        assert sync_agent_files(ws).levels_updated == 0

    def test_portable_work_and_goal_edits_pass_workspace_checks(self, ws: Workspace) -> None:
        from molab.knowledge import Goal
        from molab.knowledge.validate import validate_knowledge
        from molab.services.path_check import check_path

        project = ws.add_project("p")
        root = project.resolve()
        artifact = root / "work" / "analysis" / "meta.json"
        assert check_path(artifact, content='{"count": 3}').allowed
        artifact.parent.mkdir()
        artifact.write_text('{"count": 3}', encoding="utf-8")
        goal = Path(Goal(project, "goal").path)
        updated = (
            goal.read_text(encoding="utf-8") + "\n[Verification](../work/analysis/meta.json)\n"
        )
        assert check_path(goal, op="edit", content=updated).allowed
        goal.write_text(updated, encoding="utf-8")
        assert validate_knowledge(ws) == []


def test_scratch_section_decides_by_use_of_the_output(ws: Workspace) -> None:
    """A scheduled test may live in scratch; a job whose output is used is a run from submission."""
    block = render_agent_guide(ws)
    section = block.split("### `scratch/`", 1)[1].split("### ", 1)[0]
    assert "may go through the scheduler" in section
    assert "from the moment it is submitted" in section
    assert "molab.track()" in section
