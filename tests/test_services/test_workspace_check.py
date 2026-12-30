"""``services.workspace_check`` — the one home of the rules agent hooks enforce (D91).

The harness hook only forwards; everything it decides comes from here. The
Verdict JSON is that contract, so its shape is pinned field by field.
"""

from __future__ import annotations

import json
import os
import time
from pathlib import Path
from typing import Any

import pytest

from molab import frontmatter, htmldoc
from molab.knowledge import Note
from molab.knowledge.write import write_knowledge
from molab.services.path_check import check_command, check_path
from molab.services.workspace_check import (
    SNAPSHOT_TTL,
    Verdict,
    baseline_path,
    changed_scope,
    check_tree,
    check_workspace,
    snapshot,
    snapshot_name,
    write_baseline,
)
from molab.workspace import Workspace

VERDICT_KEYS = {
    "in_workspace",
    "allowed",
    "rule",
    "reason",
    "command",
    "path",
    "root",
    "issues",
}
ISSUE_KEYS = {"rule", "severity", "path", "hint", "detail"}


@pytest.fixture
def lab(tmp_path: Path) -> dict[str, Any]:
    """Workspace records through the run level."""
    ws = Workspace(tmp_path / "lab")
    ws.materialize()
    exp = ws.add_project("alpha").add_experiment("sweep")
    run = exp.add_run(params={"t": 1})
    root = Path(str(ws.resolve()))
    return {
        "ws": ws,
        "root": root,
        "exp": root / "projects/alpha/experiments/sweep",
        "run": Path(str(run.resolve())),
        "attempt": Path(str(run.resolve())) / "executions" / "e01",
    }


@pytest.fixture
def sealed_lab(lab: dict[str, Any]) -> dict[str, Any]:
    """Only the rules that inspect attempts need to create one."""
    ws = lab["ws"]
    run = ws.project("alpha").get_experiment("sweep").list_runs()[0]
    with run.start():
        pass
    return lab


def _verdict(path: Path, content: str | None = "x", op: str = "write") -> Verdict:
    return check_path(path, op, content)


def _deny(verdict: Verdict, rule: str) -> None:
    assert verdict.allowed is False, verdict
    assert verdict.in_workspace is True
    assert verdict.rule == rule
    assert verdict.reason
    assert verdict.command and verdict.command.startswith("molab ")


class TestVerdictShape:
    def test_the_json_carries_exactly_the_contract_fields(self, lab: dict[str, Any]) -> None:
        refused = _verdict(lab["exp"] / "analysis.py").model_dump(mode="json")
        assert set(refused) == VERDICT_KEYS
        assert isinstance(refused["in_workspace"], bool)
        assert isinstance(refused["allowed"], bool)
        assert isinstance(refused["rule"], str)
        assert isinstance(refused["reason"], str)
        assert isinstance(refused["command"], str)
        assert refused["path"] == "projects/alpha/experiments/sweep/analysis.py"
        assert refused["root"] == os.path.realpath(lab["root"])
        assert refused["issues"] == []

        (lab["exp"] / "stray.txt").write_text("x")
        tree = check_tree(lab["root"]).model_dump(mode="json")
        assert set(tree) == VERDICT_KEYS
        assert tree["allowed"] is False
        assert tree["root"] == os.path.realpath(lab["root"])
        assert tree["issues"]
        assert all(set(issue) == ISSUE_KEYS for issue in tree["issues"])

    def test_outside_a_workspace_everything_is_allowed(self, tmp_path: Path) -> None:
        verdict = _verdict(tmp_path / "anything.json")
        assert (verdict.in_workspace, verdict.allowed, verdict.rule, verdict.root) == (
            False,
            True,
            None,
            None,
        )
        tree = check_tree(tmp_path)
        assert (tree.in_workspace, tree.allowed, tree.root) == (False, True, None)


class TestCheckPathDeny:
    def test_machine_state(self, lab: dict[str, Any]) -> None:
        _deny(_verdict(lab["root"] / ".molab" / "locks" / "x"), "path.machine")
        _deny(_verdict(lab["root"] / ".git" / "config"), "path.machine")

    def test_a_record_frontmatter_change(self, lab: dict[str, Any]) -> None:
        index = lab["run"] / "index.md"
        meta, body = frontmatter.split(index.read_text())
        meta["parameters"] = {"t": 2}
        _deny(_verdict(index, frontmatter.dump(meta, body), "edit"), "index.frontmatter")

        meta, body = frontmatter.split(index.read_text())
        meta["index"] = {"parent": "../../index.md"}
        verdict = _verdict(index, frontmatter.dump(meta, body), "edit")
        _deny(verdict, "index.frontmatter")
        assert (
            verdict.command
            == "molab workspace record write -p alpha -e sweep --run t=1 --from FILE"
        )

    def test_an_unknown_record_change_is_refused(self, lab: dict[str, Any]) -> None:
        _deny(_verdict(lab["exp"] / "index.md", None, "edit"), "index.frontmatter")

    def test_a_new_record(self, lab: dict[str, Any]) -> None:
        verdict = _verdict(lab["root"] / "projects" / "beta" / "index.md", "# Beta\n")
        _deny(verdict, "index.create")
        assert verdict.command == "molab project create NAME"
        run_verdict = _verdict(lab["exp"] / "runs" / "new" / "index.md", "---\ntype: x\n---\n")
        _deny(run_verdict, "index.create")
        assert run_verdict.command.startswith("molab runs create -p alpha -e sweep")

    @pytest.mark.parametrize(
        "rel",
        ["assets/data/asset.json", "assets/data/versions/v001.json", "assets/data/blob.bin"],
    )
    def test_the_asset_store(self, lab: dict[str, Any], rel: str) -> None:
        verdict = _verdict(lab["root"] / "projects/alpha" / rel, "{}")
        _deny(verdict, "asset.owned")
        assert verdict.command == "molab asset import NAME SRC --project alpha"

    def test_a_former_record_file_is_a_stray(self, lab: dict[str, Any]) -> None:
        verdict = _verdict(lab["run"] / "run.json", "{}")
        _deny(verdict, "layout.stray")
        assert "'run.json' is not a legal file at the run level" in verdict.reason
        _deny(_verdict(lab["exp"] / "meta.json", "{}"), "layout.stray")
        _deny(_verdict(lab["root"] / "projects/alpha/project.json", "{}"), "layout.stray")

    @pytest.mark.parametrize(
        "rel",
        [
            "execution.json",
            "workflow.json",
            "run.log",
            "traceback.txt",
            "source/workflow.py",
            "metrics.mlp.jsonl",
            "jobs/slurm-1.out",
            "checkpoints/c1.pt",
        ],
    )
    def test_what_an_attempt_owns(self, sealed_lab: dict[str, Any], rel: str) -> None:
        verdict = _verdict(sealed_lab["attempt"] / rel)
        _deny(verdict, "execution.owned")
        assert "molab runs adopt" in verdict.command

    @pytest.mark.parametrize("rel", ["out/nve/log.lammps", "out/new.json", "work/tmp.txt"])
    def test_the_task_tier_of_a_sealed_attempt(self, sealed_lab: dict[str, Any], rel: str) -> None:
        # What a finished attempt wrote is the evidence of what ran.
        target = sealed_lab["attempt"] / rel
        target.parent.mkdir(parents=True, exist_ok=True)
        _deny(_verdict(target), "execution.sealed")
        target.write_text("old")
        verdict = _verdict(target, "new", "edit")
        _deny(verdict, "execution.sealed")
        assert "--rerun" in verdict.command

    def test_an_attempt_record_that_is_not_a_record_reads_as_unsealed(
        self, sealed_lab: dict[str, Any]
    ) -> None:
        (sealed_lab["attempt"] / "execution.json").write_text("[]", encoding="utf-8")
        assert _verdict(sealed_lab["attempt"] / "out" / "x.dat").allowed

    def test_a_new_attempt_by_hand(self, lab: dict[str, Any]) -> None:
        _deny(_verdict(lab["run"] / "executions" / "e02" / "out" / "x.dat"), "execution.owned")

    def test_a_knowledge_document_without_a_known_class(self, lab: dict[str, Any]) -> None:
        doc = lab["exp"] / "knowledges" / "idea.md"
        _deny(_verdict(doc, "# no class\n"), "knowledge.class")
        _deny(_verdict(doc, "---\nclass: Essay\n---\nx\n"), "knowledge.class")
        verdict = _verdict(doc, "# no class\n")
        assert "--class" in verdict.command
        _deny(_verdict(lab["exp"] / "knowledges" / "data.csv"), "knowledge.stray")

    def test_a_new_stray(self, sealed_lab: dict[str, Any]) -> None:
        verdict = _verdict(sealed_lab["exp"] / "analysis.py")
        _deny(verdict, "layout.stray")
        assert "projects/alpha/experiments/sweep/scratch/" in verdict.reason
        assert "molab runs adopt" in verdict.reason
        _deny(_verdict(sealed_lab["root"] / "notes" / "todo.md"), "layout.stray")
        _deny(_verdict(sealed_lab["run"] / "plot.png"), "layout.stray")
        _deny(_verdict(sealed_lab["attempt"] / "notes.txt"), "layout.stray")


class TestCheckPathAllow:
    @pytest.mark.parametrize(
        "rel",
        [
            "projects/alpha/experiments/sweep/scratch/probe.py",
            "projects/alpha/experiments/sweep/scratch/x/run.json",
            "projects/alpha/experiments/sweep/scratch/y/meta.json",
            "projects/alpha/experiments/sweep/workflow.py",
            # AGENTS.md: only outside its molab block (test_level_guides.py).
            "CLAUDE.md",
            ".gitignore",
            ".claude/settings.json",
        ],
    )
    def test_places_an_agent_may_write(self, lab: dict[str, Any], rel: str) -> None:
        verdict = _verdict(lab["root"] / rel)
        assert verdict.allowed, verdict
        assert verdict.rule is None

    @pytest.mark.parametrize(
        "rel", ["out/nve/meta.json", "out/nve/run.json", "out/nve/log.lammps", "work/tmp.txt"]
    )
    def test_a_task_tier_of_a_running_attempt(self, lab: dict[str, Any], rel: str) -> None:
        # A solver's own meta.json / run.json is science payload, not a record.
        run = lab["ws"].get_project("alpha").get_experiment("sweep").add_run(params={"t": 2})
        with run.start():
            assert _verdict(Path(str(run.resolve())) / "executions" / "e01" / rel).allowed

    def test_a_body_only_change_of_a_record(self, lab: dict[str, Any]) -> None:
        index = lab["exp"] / "index.md"
        meta, body = frontmatter.split(index.read_text())
        assert _verdict(index, frontmatter.dump(meta, body + "\nMore notes.\n"), "edit").allowed

    def test_an_existing_stray_is_old_debt(self, lab: dict[str, Any]) -> None:
        old = lab["exp"] / "analysis.py"
        old.write_text("print(1)\n")
        assert _verdict(old, "print(2)\n", "edit").allowed
        # …but a new file inside an old stray directory is a new stray.
        (lab["exp"] / "old-dir").mkdir()
        assert not _verdict(lab["exp"] / "old-dir" / "new.py").allowed

    def test_a_knowledge_document_with_a_class(self, lab: dict[str, Any]) -> None:
        doc = lab["exp"] / "knowledges" / "idea.md"
        assert _verdict(doc, "---\nclass: Note\n---\n# Idea\n").allowed

    def test_an_html_knowledge_document_with_a_class(self, lab: dict[str, Any]) -> None:
        doc = lab["exp"] / "knowledges" / "idea.html"
        assert _verdict(doc, htmldoc.dump({"class": "Note"}, "<p>x</p>")).allowed
        _deny(_verdict(doc, "<p>no record</p>"), "knowledge.class")

    def test_a_figure_under_knowledges_figs(self, lab: dict[str, Any]) -> None:
        assert _verdict(lab["exp"] / "knowledges" / "figs" / "plot.png").allowed
        _deny(_verdict(lab["exp"] / "knowledges" / "figs" / "a" / "b.png"), "knowledge.stray")
        _deny(_verdict(lab["exp"] / "knowledges" / "notes" / "a.md"), "knowledge.stray")

    def test_one_name_in_a_second_format_is_refused(self, lab: dict[str, Any]) -> None:
        container = lab["exp"] / "knowledges"
        container.mkdir(parents=True, exist_ok=True)
        (container / "idea.md").write_text("---\nclass: Note\n---\n")
        verdict = _verdict(container / "idea.html", htmldoc.dump({"class": "Note"}, ""))
        _deny(verdict, "knowledge.duplicate")
        assert "idea.md" in verdict.reason

    def test_an_invalid_op_is_refused(self, lab: dict[str, Any]) -> None:
        with pytest.raises(ValueError, match="op must be"):
            check_path(lab["root"] / "x", "delete", None)


class TestCheckPathAgreesWithValidateOnSource:
    """A file beside workflow.py is legal exactly when an attempt would capture it.

    check_path judges the tree as it will be after the write, so its verdict is
    what ``validate`` says once the file is there.
    """

    SCRIPT = "from helper import k\nfrom pkg import units\nwf = None\n"

    @pytest.mark.parametrize(
        ("rel", "content"),
        [
            ("helper.py", "k = 1\n"),
            ("pkg/__init__.py", ""),
            ("pkg/units.py", "KB = 1.0\n"),
            ("notes.py", "print('not imported')\n"),
            ("loose/data.py", "X = 1\n"),
        ],
    )
    def test_check_path_says_what_validate_says_after_the_write(
        self, lab: dict[str, Any], rel: str, content: str
    ) -> None:
        exp = lab["exp"]
        (exp / "workflow.py").write_text(self.SCRIPT)
        target = exp / rel

        verdict = _verdict(target, content)
        target.parent.mkdir(parents=True, exist_ok=True)
        target.write_text(content)
        top = (exp / rel.split("/")[0]).relative_to(lab["root"]).as_posix()
        stray = any(v.rule == "layout.stray" and v.path == top for v in lab["ws"].validate().errors)

        assert verdict.allowed is not stray, verdict
        assert stray is (rel.split("/")[0] in {"notes.py", "loose"})


class TestSnapshots:
    def test_since_reports_only_errors_added_after_the_snapshot(self, lab: dict[str, Any]) -> None:
        (lab["exp"] / "old.txt").write_text("debt")
        taken = check_tree(lab["root"], snapshot="session-1")
        assert taken.allowed and taken.path == ".molab/check/session-1.json"

        assert check_tree(lab["root"], since="session-1").allowed
        (lab["exp"] / "new.txt").write_text("fresh")

        verdict = check_tree(lab["root"], since="session-1")

        assert verdict.allowed is False
        assert [(i.rule, i.path) for i in verdict.issues] == [
            ("layout.stray", "projects/alpha/experiments/sweep/new.txt")
        ]
        assert verdict.rule == "layout.stray"

    def test_a_missing_snapshot_falls_back_to_the_baseline(self, lab: dict[str, Any]) -> None:
        ws = lab["ws"]
        (lab["exp"] / "old.txt").write_text("debt")
        verdict = check_tree(lab["root"], since="never-taken")
        assert verdict.allowed
        assert verdict.reason == "no snapshot; cannot tell what is new"

        write_baseline(ws)
        assert check_tree(lab["root"], since="never-taken").allowed
        (lab["exp"] / "new.txt").write_text("fresh")
        fallback = check_tree(lab["root"], since="never-taken")
        assert not fallback.allowed
        assert "baseline" in fallback.reason
        assert not check_tree(lab["root"], new_only=True).allowed

    def test_new_only_without_a_baseline_cannot_tell(self, lab: dict[str, Any]) -> None:
        (lab["exp"] / "old.txt").write_text("debt")
        assert not baseline_path(lab["ws"]).exists()
        verdict = check_tree(lab["root"], new_only=True)
        assert verdict.allowed
        assert verdict.reason == "no snapshot; cannot tell what is new"

    def test_names_are_sanitized(self, lab: dict[str, Any]) -> None:
        assert snapshot_name("../../etc/passwd") == "______etc_passwd"
        assert snapshot_name("") == "default"
        written = snapshot(lab["ws"], "a/b c")
        assert written.name == "a_b_c.json"
        assert written.parent == lab["root"] / ".molab" / "check"

    def test_old_snapshots_are_dropped_on_write(self, lab: dict[str, Any]) -> None:
        old = snapshot(lab["ws"], "old")
        stamp = time.time() - SNAPSHOT_TTL.total_seconds() - 86400
        os.utime(old, (stamp, stamp))
        recent = snapshot(lab["ws"], "recent")

        assert not old.exists()
        assert recent.exists()
        data = json.loads(recent.read_text())
        assert data["errors"] == []


class TestCheckWorkspace:
    def test_knowledge_is_legal_and_its_issues_fold_in(self, lab: dict[str, Any]) -> None:
        ws = lab["ws"]
        write_knowledge(ws, name="n", of=Note, created_by="t", text="x")
        assert check_workspace(ws).ok, check_workspace(ws).violations

        (lab["root"] / "knowledges" / "bare.md").write_text("no class\n")
        rules = {(v.rule, v.path) for v in check_workspace(ws).errors}
        assert ("knowledge.class", "knowledges/bare.md") in rules
        assert not any(rule == "layout.stray" for rule, _ in rules)

    def test_the_report_keeps_the_validate_json_keys(self, lab: dict[str, Any]) -> None:
        payload = check_workspace(lab["ws"]).to_dict()
        assert {
            "ok",
            "root",
            "summary",
            "error_count",
            "warning_count",
            "violations",
            "next_actions",
        } <= set(payload)


class TestHookCost:
    """The session hooks compare errors only and check only what changed."""

    def _age(self, path: Path, seconds: float) -> None:
        stamp = time.time() - seconds
        for item in [path, *path.rglob("*")]:
            os.utime(item, (stamp, stamp), follow_symlinks=False)

    def test_changed_scope_names_only_the_touched_experiment(
        self, sealed_lab: dict[str, Any]
    ) -> None:
        ws = sealed_lab["ws"]
        ws.project("alpha").add_experiment("quiet")
        self._age(sealed_lab["root"] / "projects", 3600)
        since = time.time() - 60
        assert changed_scope(ws, since) == frozenset()

        (sealed_lab["attempt"] / "execution.json").touch()
        assert changed_scope(ws, since) == {"projects/alpha/experiments/sweep"}

    def test_a_new_stray_in_a_project_level_is_scoped_to_the_project(
        self, lab: dict[str, Any]
    ) -> None:
        self._age(lab["root"] / "projects", 3600)
        (lab["root"] / "projects/alpha/notes.txt").write_text("x")
        assert changed_scope(lab["ws"], time.time() - 60) == {"projects/alpha"}

    def test_scratch_and_task_output_are_not_changes(self, sealed_lab: dict[str, Any]) -> None:
        (sealed_lab["exp"] / "scratch").mkdir()
        (sealed_lab["attempt"] / "out").mkdir(exist_ok=True)
        self._age(sealed_lab["root"] / "projects", 3600)
        (sealed_lab["exp"] / "scratch" / "deep").mkdir()
        (sealed_lab["exp"] / "scratch" / "deep" / "traj.dcd").write_text("x")
        (sealed_lab["attempt"] / "out" / "log.lammps").write_text("x")
        assert changed_scope(sealed_lab["ws"], time.time() - 60) == frozenset()

    def test_since_skips_warnings_and_unchanged_experiments(self, lab: dict[str, Any]) -> None:
        ws = lab["ws"]
        ws.project("alpha").add_experiment("quiet")
        quiet = lab["root"] / "projects/alpha/experiments/quiet"
        (quiet / "old.txt").write_text("debt")
        check_tree(lab["root"], snapshot="s")
        self._age(lab["root"] / "projects", 3600)
        os.utime(lab["root"] / ".molab/check/s.json")

        assert check_tree(lab["root"], since="s").reason.startswith("no new layout errors")
        (lab["exp"] / "new.txt").write_text("fresh")
        verdict = check_tree(lab["root"], since="s")
        assert [(i.rule, i.path) for i in verdict.issues] == [
            ("layout.stray", "projects/alpha/experiments/sweep/new.txt")
        ]

    def test_errors_only_drops_the_warning_rules(self, lab: dict[str, Any]) -> None:
        scratch = lab["exp"] / "scratch" / "probe"
        scratch.mkdir(parents=True)
        self._age(lab["exp"] / "scratch", 30 * 86400)
        assert any(v.rule == "scratch.stale" for v in check_workspace(lab["ws"]).warnings)
        assert check_workspace(lab["ws"], errors_only=True).warnings == ()

    def test_scope_limits_the_report(self, lab: dict[str, Any]) -> None:
        ws = lab["ws"]
        ws.project("alpha").add_experiment("quiet")
        (lab["root"] / "projects/alpha/experiments/quiet/old.txt").write_text("debt")
        (lab["exp"] / "new.txt").write_text("fresh")
        scoped = check_workspace(ws, scope={"projects/alpha/experiments/sweep"})
        assert {v.path for v in scoped.errors} == {"projects/alpha/experiments/sweep/new.txt"}
        assert len(check_workspace(ws).errors) == 2


class TestCheckCommand:
    def test_a_move_beside_the_experiment_is_refused(self, lab: dict[str, Any]) -> None:
        target = lab["exp"] / "plot.py"
        verdict = check_command(f"mv /tmp/a.py {target}", lab["root"])
        _deny(verdict, "layout.stray")
        assert verdict.root == os.path.realpath(lab["root"])

    def test_a_move_into_scratch_is_allowed(self, lab: dict[str, Any]) -> None:
        target = lab["exp"] / "scratch" / "plot.py"
        verdict = check_command(f"mv /tmp/a.py {target}", lab["root"])
        assert verdict.allowed
        assert verdict.in_workspace
        assert verdict.root == os.path.realpath(lab["root"])

    def test_making_the_experiment_scratch_directory_is_allowed(self, lab: dict[str, Any]) -> None:
        # Regression (2026-12-16): the directory does not exist yet, so it was judged as a
        # file named ``scratch`` beside the experiment and refused as a stray.
        target = lab["exp"] / "scratch"
        assert not target.exists()
        verdict = check_command(f"mkdir -p {target} && echo x > {target}/a.txt", lab["root"])
        assert verdict.allowed, verdict.reason

    def test_a_file_named_scratch_is_still_a_stray(self, lab: dict[str, Any]) -> None:
        target = lab["exp"] / "scratch"
        _deny(check_command(f"touch {target}", lab["root"]), "layout.stray")
        _deny(check_command(f"echo x > {target}", lab["root"]), "layout.stray")

    def test_making_a_stray_directory_is_still_refused(self, lab: dict[str, Any]) -> None:
        _deny(check_command(f"mkdir {lab['exp'] / 'plots'}", lab["root"]), "layout.stray")

    def test_an_unparsed_command_is_allowed_and_names_the_workspace(
        self, lab: dict[str, Any]
    ) -> None:
        verdict = check_command("mv 'unterminated", lab["root"])
        assert verdict.allowed
        assert verdict.in_workspace
        assert "could not be parsed" in verdict.reason
        assert verdict.root == os.path.realpath(lab["root"])

    def test_outside_a_workspace_an_unparsed_command_is_allowed(self, tmp_path: Path) -> None:
        verdict = check_command("mv 'unterminated", tmp_path)
        assert verdict.allowed
        assert verdict.in_workspace is False
        assert verdict.root is None


class TestHygiene:
    def _ws(self, tmp_path: Path) -> Workspace:
        ws = Workspace(root=tmp_path / "ws", name="W")
        ws.materialize()
        return ws

    def test_a_stale_agent_guide_is_an_error(self, tmp_path: Path) -> None:
        from molab.services.agent_guide import sync_agent_files

        ws = self._ws(tmp_path)
        sync_agent_files(ws)
        assert "agents.stale" not in {v.rule for v in check_workspace(ws).errors}
        guide = Path(str(ws.resolve())) / "AGENTS.md"
        guide.write_text(
            guide.read_text(encoding="utf-8").replace("Layout", "Old layout"), encoding="utf-8"
        )
        assert "agents.stale" in {v.rule for v in check_workspace(ws).errors}

    def test_a_product_outside_its_run_slot_is_an_error(self, tmp_path: Path) -> None:
        ws = self._ws(tmp_path)
        run = ws.add_project("p").add_experiment("e").add_run(params={"model": "a"})
        with run.start() as ctx:
            asset = ctx.register(b"bytes", title="network.data")
        assets = Path(str(run.experiment.path)) / "assets"
        (slot,) = [path for path in assets.iterdir() if path.is_dir()]
        assert slot.name == "model-a--network-data"
        assert not {v.rule for v in check_workspace(ws).errors} & {"asset.slot", "asset.evidence"}
        slot.rename(assets / "networkdata-2")
        found = [v for v in check_workspace(ws).errors if v.rule == "asset.slot"]
        assert [v.path for v in found] == ["projects/p/experiments/e/assets/networkdata-2"]
        assert asset.id


class TestMixedWorkflow:
    """Runs of one experiment are compared; code that differs between them is a variable."""

    @pytest.fixture
    def exp(self, lab: dict[str, Any]) -> Any:
        return lab["ws"].get_project("alpha").add_experiment("fresh")

    @staticmethod
    def _ran(exp: Any, t: int, digest: str | None, **start: Any) -> Any:
        run = exp.add_run(params={"t": t})
        with run.start(workflow_hash=digest, **start):
            pass
        return run

    @staticmethod
    def _mixed(lab: dict[str, Any], **kwargs: Any) -> list[Any]:
        report = check_workspace(lab["ws"], **kwargs)
        assert report.ok, report.errors
        return [item for item in report.warnings if item.rule == "experiment.mixed_workflow"]

    def test_runs_that_two_workflow_versions_executed_warn(
        self, lab: dict[str, Any], exp: Any
    ) -> None:
        self._ran(exp, 1, "sha256:" + "a" * 64)
        self._ran(exp, 2, "sha256:" + "a" * 64)
        self._ran(exp, 3, "sha256:" + "b" * 64)

        (found,) = self._mixed(lab)

        assert found.path == "projects/alpha/experiments/fresh"
        assert "2 workflow versions" in found.detail
        assert "aaaaaaaa (2 runs)" in found.detail
        assert "bbbbbbbb (1 run)" in found.detail
        assert found.hint

    def test_one_version_is_clean(self, lab: dict[str, Any], exp: Any) -> None:
        self._ran(exp, 1, "sha256:" + "a" * 64)
        self._ran(exp, 2, "sha256:" + "a" * 64)
        assert self._mixed(lab) == []

    def test_a_run_no_workflow_executed_counts_as_its_own_version(
        self, lab: dict[str, Any], exp: Any
    ) -> None:
        self._ran(exp, 1, "sha256:" + "a" * 64)
        self._ran(exp, 2, None)
        (found,) = self._mixed(lab)
        assert "no recorded workflow (1 run)" in found.detail

    def test_the_latest_succeeded_attempt_of_a_run_decides(
        self, lab: dict[str, Any], exp: Any
    ) -> None:
        from molab.workspace.domain import ExecutionMode

        first = self._ran(exp, 1, "sha256:" + "a" * 64)
        with first.start(mode=ExecutionMode.RERUN, workflow_hash="sha256:" + "b" * 64):
            pass
        self._ran(exp, 2, "sha256:" + "b" * 64)
        assert self._mixed(lab) == []

    @staticmethod
    def _adopt(run: Any, tmp_path: Path, **kwargs: Any) -> None:
        from datetime import UTC, datetime

        from molab.workspace.domain import ExecutionStatus

        log = tmp_path / f"{run.id}.log"
        log.write_text("done\n", encoding="utf-8")
        now = datetime.now(UTC)
        run.adopt_execution(
            status=ExecutionStatus.SUCCEEDED,
            started_at=now,
            finished_at=now,
            log=str(log),
            **kwargs,
        )

    def test_an_adopted_attempt_does_not_hide_the_workflow_that_built_the_run(
        self, lab: dict[str, Any], exp: Any, tmp_path: Path
    ) -> None:
        from molab.workspace.domain import ExecutionMode

        for t, digest in ((1, "a"), (2, "b")):
            run = self._ran(exp, t, "sha256:" + digest * 64)
            self._adopt(run, tmp_path, mode=ExecutionMode.RERUN)

        (found,) = self._mixed(lab)

        assert "aaaaaaaa (1 run)" in found.detail
        assert "bbbbbbbb (1 run)" in found.detail

    def test_results_taken_from_adopted_attempts_warn(
        self, lab: dict[str, Any], exp: Any, tmp_path: Path
    ) -> None:
        from molab.workspace.domain import ExecutionMode

        self._ran(exp, 1, "sha256:" + "a" * 64)
        self._adopt(self._ran(exp, 2, "sha256:" + "a" * 64), tmp_path, mode=ExecutionMode.RERUN)
        self._adopt(exp.add_run(params={"t": 3}), tmp_path)

        report = check_workspace(lab["ws"])
        (found,) = [item for item in report.warnings if item.rule == "experiment.adopted_results"]

        assert found.path == "projects/alpha/experiments/fresh"
        assert "2 of 3 runs" in found.detail
        assert "t=2" in found.detail and "t=3" in found.detail
        assert found.hint
        assert report.ok

    def test_runs_molab_ran_itself_raise_no_adopted_warning(
        self, lab: dict[str, Any], exp: Any
    ) -> None:
        self._ran(exp, 1, "sha256:" + "a" * 64)
        report = check_workspace(lab["ws"])
        assert [item for item in report.warnings if item.rule == "experiment.adopted_results"] == []

    def test_a_failed_attempt_is_not_compared(self, lab: dict[str, Any], exp: Any) -> None:
        self._ran(exp, 1, "sha256:" + "a" * 64)
        run = exp.add_run(params={"t": 2})
        with run.start(workflow_hash="sha256:" + "b" * 64) as ctx:
            ctx.mark_failed("diverged")
        assert self._mixed(lab) == []

    def test_a_former_record_file_is_left_to_the_layout_rules(
        self, lab: dict[str, Any], exp: Any
    ) -> None:
        self._ran(exp, 1, "sha256:" + "a" * 64)
        (lab["exp"] / "meta.json").write_text("{}", encoding="utf-8")

        report = check_workspace(lab["ws"])

        assert "layout.stray" in {item.rule for item in report.errors}

    def test_the_errors_only_report_skips_it(self, lab: dict[str, Any], exp: Any) -> None:
        self._ran(exp, 1, "sha256:" + "a" * 64)
        self._ran(exp, 2, "sha256:" + "b" * 64)
        assert self._mixed(lab, errors_only=True) == []

    def test_an_experiment_out_of_scope_is_skipped(self, lab: dict[str, Any], exp: Any) -> None:
        self._ran(exp, 1, "sha256:" + "a" * 64)
        self._ran(exp, 2, "sha256:" + "b" * 64)
        assert self._mixed(lab, scope=["projects/alpha/experiments/sweep"]) == []
        assert len(self._mixed(lab, scope=["projects/alpha"])) == 1
