"""The CLI paths an agent is given (D90 / D91).

``runs adopt`` records a job that ran outside molab; ``index show|write``
reads a record and writes its body; ``scratch clean`` empties old scratch;
``agents sync`` writes the guide; ``check path|command|tree`` answer the hooks with
the JSON the harness reads.
"""

from __future__ import annotations

import json
import os
import time
from pathlib import Path
from typing import Any, ClassVar

import pytest
from typer.testing import CliRunner

from molab import frontmatter
from molab.cli import app
from molab.workspace import Workspace

runner = CliRunner()


def _invoke(*args: str, stdin: str | None = None) -> Any:
    result = runner.invoke(app, list(args), input=stdin)
    assert result.exit_code == 0, result.output
    return result


@pytest.fixture
def lab(tmp_path: Path) -> Path:
    ws = Workspace(tmp_path / "lab")
    ws.materialize()
    ws.add_project("alpha").add_experiment("sweep").add_run(params={"t": 1})
    return Path(str(ws.resolve()))


@pytest.fixture
def job(tmp_path: Path) -> Path:
    """Files a hand-launched job left behind."""
    out = tmp_path / "job"
    (out / "nve").mkdir(parents=True)
    (out / "nve" / "traj.dat").write_text("frames")
    (out / "slurm-42.out").write_text("done")
    (out / "md.log").write_text("step 1")
    (out / "md.py").write_text("print('md')\n")
    return out


class TestRunsAdopt:
    def test_round_trip_seals_e01_with_source_and_validates_clean(
        self, lab: Path, job: Path
    ) -> None:
        result = _invoke(
            "runs", "adopt", "alpha", "sweep", "t=1",
            "--product", f"nve={job / 'nve'}",
            "--job", str(job / "slurm-42.out"),
            "--log", str(job / "md.log"),
            "--source", str(job / "md.py"),
            "--job-id", "42",
            "--created-by", "software:claude",
            "--json",
            "-ws", str(lab),
        )  # fmt: skip

        payload = json.loads(result.stdout)
        assert payload["execution_id"] == "e01"
        assert payload["status"] == "succeeded"
        assert payload["run_created"] is False
        attempt = lab / payload["path"]
        assert (attempt / "out" / "nve" / "traj.dat").read_text() == "frames"
        assert (attempt / "jobs" / "slurm-42.out").exists()
        assert (attempt / "run.log").read_text() == "step 1"
        assert (attempt / "source" / "md.py").exists()
        record = json.loads((attempt / "execution.json").read_text())
        assert record["sealed_at"]
        assert record["executor"]["job_ids"] == ["42"]
        assert record["created_by"] == {"id": "claude", "type": "software", "name": "claude"}
        assert not (job / "md.py").exists()

        checked = runner.invoke(app, ["check", "tree", str(lab)])
        assert checked.exit_code == 0, checked.output
        # No error; the one warning says the result came from a job molab did not see run.
        assert "0 error(s), 1 warning(s)" in checked.output
        assert "experiment.adopted_results" in checked.output
        strict = runner.invoke(app, ["check", "tree", str(lab), "--strict"])
        assert strict.exit_code == 1

    def test_params_create_the_run_first(self, lab: Path, job: Path) -> None:
        result = _invoke(
            "runs", "adopt", "alpha", "sweep", "t=9",
            "--params", '{"t": 9}',
            "--log", str(job / "md.log"),
            "--started", "2026-10-01T10:00:00+00:00",
            "--finished", "2026-10-01T12:00:00+00:00",
            "--status", "failed",
            "--json",
            "-ws", str(lab),
        )  # fmt: skip

        payload = json.loads(result.stdout)
        assert payload["run_created"] is True
        assert payload["run"] == "projects/alpha/experiments/sweep/runs/t=9"
        assert payload["status"] == "failed"
        assert payload["started_at"].startswith("2026-10-01T10:00:00")

    def test_an_unknown_run_without_params_is_refused(self, lab: Path, job: Path) -> None:
        result = runner.invoke(
            app,
            [
                "runs",
                "adopt",
                "alpha",
                "sweep",
                "nope",
                "--log",
                str(job / "md.log"),
                "--source",
                str(job / "md.py"),
                "-ws",
                str(lab),
            ],
        )
        assert result.exit_code == 1
        assert "--params" in result.output
        assert (job / "md.log").exists()

    def test_a_succeeded_job_without_its_script_is_refused(self, lab: Path, job: Path) -> None:
        result = runner.invoke(
            app,
            [
                "runs",
                "adopt",
                "alpha",
                "sweep",
                "t=1",
                "--log",
                str(job / "md.log"),
                "-ws",
                str(lab),
            ],
        )
        assert result.exit_code == 2
        assert "--source" in result.output
        assert (job / "md.log").exists()
        assert not (lab / "projects/alpha/experiments/sweep/runs/t=1/executions/e01").exists()

    def test_an_adopted_attempt_is_recorded_as_not_observed(self, lab: Path, job: Path) -> None:
        result = _invoke(
            "runs", "adopt", "alpha", "sweep", "t=1",
            "--log", str(job / "md.log"),
            "--source", str(job / "md.py"),
            "--json",
            "-ws", str(lab),
        )  # fmt: skip
        payload = json.loads(result.stdout)
        assert payload["observed"] is False
        record = json.loads((lab / payload["path"] / "execution.json").read_text())
        assert record["observed"] is False

    def test_a_later_attempt_needs_a_mode(self, lab: Path, tmp_path: Path) -> None:
        first = tmp_path / "first.log"
        first.write_text("one\n")
        second = tmp_path / "second.log"
        second.write_text("two\n")
        for name in ("first.py", "second.py", "third.py"):
            (tmp_path / name).write_text("print('md')\n")
        adopted = _invoke(
            "runs",
            "adopt",
            "alpha",
            "sweep",
            "t=1",
            "--log",
            str(first),
            "--source",
            str(tmp_path / "first.py"),
            "--json",
            "-ws",
            str(lab),
        )
        assert json.loads(adopted.stdout)["execution_id"] == "e01"

        refused = runner.invoke(
            app,
            [
                "runs", "adopt", "alpha", "sweep", "t=1",
                "--log", str(second),
                "--source", str(tmp_path / "second.py"),
                "-ws", str(lab),
            ],
        )  # fmt: skip
        assert refused.exit_code == 1
        assert second.exists()

        again = _invoke(
            "runs",
            "adopt",
            "alpha",
            "sweep",
            "t=1",
            "--log",
            str(second),
            "--source",
            str(tmp_path / "third.py"),
            "--mode",
            "rerun",
            "--json",
            "-ws",
            str(lab),
        )
        payload = json.loads(again.stdout)
        assert payload["execution_id"] == "e02"
        assert payload["mode"] == "rerun"
        record = json.loads((lab / payload["path"] / "execution.json").read_text())
        assert record["mode"] == "rerun"
        assert record["based_on_execution_id"] == "e01"


class TestIndexShowWrite:
    def test_write_replaces_the_body_and_keeps_the_frontmatter(self, lab: Path) -> None:
        index = lab / "projects" / "alpha" / "experiments" / "sweep" / "index.md"
        meta_before, _ = frontmatter.split(index.read_text())

        _invoke(
            "workspace", "index", "write", "-p", "alpha", "-e", "sweep", "--from", "-", "-ws", str(lab),
            stdin="# Sweep\n\nWhy we ran it.\n",
        )  # fmt: skip

        meta_after, body = frontmatter.split(index.read_text())
        assert meta_after == meta_before
        assert body == "# Sweep\n\nWhy we ran it.\n"
        shown = _invoke(
            "workspace", "index", "show", "-p", "alpha", "-e", "sweep", "--body", "-ws", str(lab)
        )
        assert shown.stdout == "# Sweep\n\nWhy we ran it.\n"
        head = _invoke(
            "workspace",
            "index",
            "show",
            "-p",
            "alpha",
            "-e",
            "sweep",
            "--frontmatter",
            "-ws",
            str(lab),
        )
        assert frontmatter.split(head.stdout)[0] == meta_before
        assert "Why we ran it" not in head.stdout

    def test_write_refuses_text_whose_frontmatter_differs(self, lab: Path, tmp_path: Path) -> None:
        index = lab / "index.md"
        meta, _ = frontmatter.split(index.read_text())
        meta["name"] = "renamed"
        source = tmp_path / "new.md"
        source.write_text(frontmatter.dump(meta, "body\n"))
        before = index.read_text()

        result = runner.invoke(
            app, ["workspace", "index", "write", "--from", str(source), "-ws", str(lab)]
        )

        assert result.exit_code == 1
        assert index.read_text() == before

    def test_show_with_no_flags_is_the_root(self, lab: Path) -> None:
        shown = _invoke("workspace", "index", "show", "-ws", str(lab))
        assert shown.stdout == (lab / "index.md").read_text()

    def test_sync_rebuilds_the_knowledge_sections(self, lab: Path) -> None:
        container = lab / "knowledges"
        container.mkdir()
        (container / "hand.md").write_text("---\nclass: Note\n---\n# Hand\n")

        result = _invoke("workspace", "index", "sync", "-ws", str(lab))

        assert "1 knowledge section(s)" in " ".join(result.output.split())
        meta, _ = frontmatter.split((lab / "index.md").read_text())
        assert meta["index"]["knowledges"] == [
            {"path": "knowledges/hand.md", "class": "Note", "title": "Hand"}
        ]


class TestScratchClean:
    def test_dry_run_writes_nothing(self, lab: Path) -> None:
        scratch = lab / "projects" / "alpha" / "experiments" / "sweep" / "scratch"
        scratch.mkdir()
        old = scratch / "probe.py"
        old.write_text("x")
        stamp = time.time() - 10 * 86400
        os.utime(old, (stamp, stamp))
        before = sorted(str(p) for p in lab.rglob("*"))

        result = _invoke(
            "experiment", "scratch", "clean", "--older-than", "7d", "--dry-run", "-ws", str(lab)
        )

        assert "probe.py" in result.output
        assert sorted(str(p) for p in lab.rglob("*")) == before

        _invoke(
            "experiment", "scratch", "clean", "--older-than", "7d", "-p", "alpha", "-ws", str(lab)
        )
        assert not old.exists()

    def test_a_bad_duration_is_a_usage_error(self, lab: Path) -> None:
        result = runner.invoke(
            app, ["experiment", "scratch", "clean", "--older-than", "soon", "-ws", str(lab)]
        )
        assert result.exit_code == 2


class TestAgentsSync:
    def test_agents_sync_is_idempotent_and_keeps_outside_content(self, lab: Path) -> None:
        (lab / "AGENTS.md").write_text("# House rules\n")
        _invoke("workspace", "agents", "sync", "-ws", str(lab))
        first = (lab / "AGENTS.md").read_text()
        second = _invoke("workspace", "agents", "sync", "-ws", str(lab))

        assert first.startswith("# House rules\n")
        assert "<!-- molab:begin -->" in first
        assert "up to date" in " ".join(second.output.split())
        assert (lab / "AGENTS.md").read_text() == first
        assert not (lab / "CLAUDE.md").exists()

    def test_init_runs_agents_sync_last(self, tmp_path: Path) -> None:
        _invoke("init", str(tmp_path / "fresh"))
        root = tmp_path / "fresh"
        assert "<!-- molab:end -->" in (root / "AGENTS.md").read_text()
        assert (root / ".molab" / "validate-baseline.json").exists()
        assert "**/experiments/*/scratch/" in (root / ".gitignore").read_text()


class TestCheckJson:
    """The verdict JSON of ``molab check``, which ``molab check hook`` answers from."""

    KEYS: ClassVar[set[str]] = {
        "in_workspace",
        "allowed",
        "rule",
        "reason",
        "command",
        "path",
        "root",
        "issues",
    }

    def test_check_path_refusal_matches_the_hook_fixture(self, lab: Path, tmp_path: Path) -> None:
        content = tmp_path / "content"
        content.write_text("{}")
        target = lab / "projects" / "alpha" / "experiments" / "sweep" / "runs" / "t=1" / "run.json"

        result = _invoke(
            "check", "path", str(target), "--op", "write",
            "--content-file", str(content), "--json",
        )  # fmt: skip

        verdict = json.loads(result.stdout)
        assert set(verdict) == self.KEYS
        assert verdict["root"] == os.path.realpath(lab)
        assert verdict["allowed"] is False
        assert verdict["rule"] == "layout.stray"
        assert "'run.json' is not a legal file at the run level" in verdict["reason"]
        assert verdict["command"].startswith("molab runs adopt")

    def test_check_path_allows_with_exit_zero(self, lab: Path) -> None:
        target = lab / "projects" / "alpha" / "experiments" / "sweep" / "scratch" / "t.py"
        verdict = json.loads(_invoke("check", "path", str(target), "--json").stdout)
        assert verdict["allowed"] is True
        assert verdict["root"] == os.path.realpath(lab)
        outside = json.loads(_invoke("check", "path", "/nonexistent/x", "--json").stdout)
        assert outside["in_workspace"] is False and outside["allowed"] is True
        assert outside["root"] is None

    def test_check_command_refusal_and_an_unparsed_allow(self, lab: Path, tmp_path: Path) -> None:
        target = lab / "projects" / "alpha" / "experiments" / "sweep" / "plot.py"
        refused = json.loads(
            _invoke(
                "check",
                "command",
                "--command",
                f"mv /tmp/a.py {target}",
                "--cwd",
                str(lab),
                "--json",
            ).stdout
        )
        assert set(refused) == self.KEYS
        assert refused["allowed"] is False
        assert refused["rule"] == "layout.stray"
        assert refused["root"] == os.path.realpath(lab)
        allowed = json.loads(
            _invoke(
                "check",
                "command",
                "--command",
                "mv 'unterminated",
                "--cwd",
                str(tmp_path),
                "--json",
            ).stdout
        )
        assert allowed["allowed"] is True
        assert allowed["in_workspace"] is False

    def test_check_session_holds_a_session_to_what_it_wrote(
        self, lab: Path, tmp_path: Path, monkeypatch: pytest.MonkeyPatch
    ) -> None:
        monkeypatch.setenv("MOLAB_SESSION_DIR", str(tmp_path / "sessions"))
        exp = lab / "projects" / "alpha" / "experiments" / "sweep"
        index = exp / "index.md"
        content = tmp_path / "content"
        content.write_text(index.read_text() + "\nA note.\n")

        allowed = json.loads(
            _invoke(
                "check", "path", str(index), "--op", "edit",
                "--content-file", str(content), "--session", "s1", "--json",
            ).stdout
        )  # fmt: skip
        assert allowed["allowed"] is True
        clean = json.loads(_invoke("check", "session", "s1", "--json").stdout)
        assert set(clean) == self.KEYS
        assert (clean["in_workspace"], clean["allowed"]) == (True, True)

        # Another writer leaves a stray; the session then breaks the record it wrote.
        (exp / "stray.txt").write_text("x")
        meta, body = frontmatter.split(index.read_text())
        meta.pop("id")
        index.write_text(frontmatter.dump(meta, body))
        owed = json.loads(_invoke("check", "session", "s1", "--json").stdout)

        assert owed["allowed"] is False
        assert [(i["rule"], i["path"]) for i in owed["issues"]] == [
            ("index.frontmatter", "projects/alpha/experiments/sweep")
        ]
        nothing = json.loads(_invoke("check", "session", "other", "--json").stdout)
        assert (nothing["in_workspace"], nothing["allowed"]) == (False, True)

    def test_check_command_with_a_session_records_its_destinations(
        self, lab: Path, tmp_path: Path, monkeypatch: pytest.MonkeyPatch
    ) -> None:
        monkeypatch.setenv("MOLAB_SESSION_DIR", str(tmp_path / "sessions"))
        exp = lab / "projects" / "alpha" / "experiments" / "sweep"
        _invoke(
            "check", "command", "--command", "mkdir -p scratch/a && touch scratch/a/t.py",
            "--cwd", str(exp), "--session", "s1", "--json",
        )  # fmt: skip
        rows = (tmp_path / "sessions" / "s1.jsonl").read_text().splitlines()
        assert [json.loads(row)["path"] for row in rows] == [
            "projects/alpha/experiments/sweep/scratch/a",
            "projects/alpha/experiments/sweep/scratch/a/t.py",
        ]

    def test_check_hook_answers_an_event_from_stdin(
        self, lab: Path, tmp_path: Path, monkeypatch: pytest.MonkeyPatch
    ) -> None:
        monkeypatch.setenv("MOLAB_SESSION_DIR", str(tmp_path / "sessions"))
        target = lab / "projects" / "alpha" / "experiments" / "sweep" / "plot.py"
        event = {
            "hook_event_name": "PreToolUse",
            "session_id": "s1",
            "cwd": str(lab),
            "tool_name": "Write",
            "tool_input": {"file_path": str(target), "content": "x"},
        }
        denied = json.loads(_invoke("check", "hook", stdin=json.dumps(event)).stdout)
        assert denied["hookSpecificOutput"]["permissionDecision"] == "deny"

        stop = {"hook_event_name": "Stop", "session_id": "s1", "cwd": str(lab)}
        assert _invoke("check", "hook", stdin=json.dumps(stop)).stdout.strip() == ""
        # Exit 1, never 2: an agent treats 2 as a block.
        assert runner.invoke(app, ["check", "hook"], input="not json").exit_code == 1

    def test_check_tree_snapshot_then_since(self, lab: Path) -> None:
        taken = json.loads(_invoke("check", "tree", str(lab), "--snapshot", "s1", "--json").stdout)
        assert set(taken) == self.KEYS and taken["allowed"] is True
        assert taken["root"] == os.path.realpath(lab)

        (lab / "projects" / "alpha" / "x.py").write_text("x")
        refused = runner.invoke(app, ["check", "tree", str(lab), "--since", "s1", "--json"])
        since = json.loads(refused.stdout)

        assert refused.exit_code == 1
        assert since["allowed"] is False
        assert [(i["rule"], i["path"]) for i in since["issues"]] == [
            ("layout.stray", "projects/alpha/x.py")
        ]
        assert all(
            set(i) == {"rule", "severity", "path", "hint", "detail"} for i in since["issues"]
        )

    def test_check_tree_takes_one_mode(self, lab: Path) -> None:
        result = runner.invoke(
            app, ["check", "tree", str(lab), "--snapshot", "a", "--since", "b", "--json"]
        )
        assert result.exit_code == 2


class TestCheckTreeBaseline:
    def test_new_only_reports_what_the_baseline_lacks(self, lab: Path) -> None:
        (lab / "projects" / "alpha" / "old.txt").write_text("debt")
        before = runner.invoke(app, ["check", "tree", str(lab), "--json"])
        assert before.exit_code == 1
        _invoke("check", "tree", str(lab), "--update-baseline", "--json")

        (lab / "projects" / "alpha" / "new.txt").write_text("fresh")
        result = runner.invoke(app, ["check", "tree", str(lab), "--new-only", "--json"])

        verdict = json.loads(result.stdout)
        assert result.exit_code == 1
        assert [issue["path"] for issue in verdict["issues"]] == ["projects/alpha/new.txt"]


class TestKnowledgeCreatedBy:
    def test_created_by_is_recorded(self, lab: Path) -> None:
        _invoke(
            "knowledge", "write", "Idea", "# An idea",
            "--on", "projects/alpha/experiments/sweep",
            "--class", "Observation",
            "--created-by", "claude",
            "--path", str(lab),
        )  # fmt: skip

        doc = lab / "projects" / "alpha" / "experiments" / "sweep" / "knowledges" / "idea.md"
        meta, _ = frontmatter.split(doc.read_text())
        assert meta["created_by"] == "claude"
        assert meta["class"] == "Observation"
        exp_meta, _ = frontmatter.split(doc.parent.parent.joinpath("index.md").read_text())
        assert exp_meta["index"]["knowledges"][0]["path"] == "knowledges/idea.md"
