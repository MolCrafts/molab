"""CLI knowledge commands open trees with Knowledge(root)."""

from __future__ import annotations

import inspect
from pathlib import Path

import pytest
from typer.testing import CliRunner

from molab.cli.knowledge_cmd import knowledge_app
from molab.knowledge import Note


class TestKnowledgeInit:
    def test_init_root_has_no_meta_or_note_json(self, tmp_path: Path) -> None:
        target = tmp_path / "wiki"
        result = CliRunner().invoke(knowledge_app, ["init", str(target)])
        assert result.exit_code == 0
        assert target.is_dir()
        assert not (target / "meta.json").exists()
        assert not (target / "note.json").exists()

    def test_init_wiki_title_lands_at_the_wiki_root(self, tmp_path: Path) -> None:
        target = tmp_path / "wiki"
        result = CliRunner().invoke(knowledge_app, ["init", str(target), "--title", "Cooling"])
        assert result.exit_code == 0, result.output
        assert (target / "cooling.md").is_file()
        assert not (target / "knowledges").exists()

    def test_init_workspace_root_lands_in_knowledges(self, tmp_path: Path) -> None:
        from molab.workspace import Workspace

        ws = Workspace(tmp_path / "lab", name="lab")
        ws.materialize()
        result = CliRunner().invoke(knowledge_app, ["init", str(ws.root), "--title", "Cooling"])
        assert result.exit_code == 0, result.output
        assert (Path(str(ws.root)) / "knowledges" / "cooling.md").is_file()

    def test_init_inside_a_workspace_exits(self, tmp_path: Path) -> None:
        from molab.workspace import Workspace

        ws = Workspace(tmp_path / "lab", name="lab")
        ws.materialize()
        experiment = ws.add_project("p").add_experiment("e")
        before = {path for path in Path(str(experiment.resolve())).rglob("*") if path.is_file()}
        result = CliRunner().invoke(
            knowledge_app, ["init", str(experiment.resolve()), "--title", "Cooling"]
        )
        assert result.exit_code == 1
        assert "lives on a host" in result.output
        after = {path for path in Path(str(experiment.resolve())).rglob("*") if path.is_file()}
        assert after == before


class TestKnowledgeRead:
    def test_read_uses_open(self) -> None:
        from molab.cli import knowledge_cmd

        read_src = inspect.getsource(knowledge_cmd.knowledge_read)
        assert "_open_document" in read_src
        assert "_open_document(root / rel" in read_src

    def test_read_prints_note_body(self, tmp_path: Path) -> None:
        from molab.workspace import Workspace

        ws = Workspace(tmp_path / "ws", name="lab")
        ws.materialize()
        note = Note(Path(str(ws.root)) / "idea")
        note.write("# Cooling rate\n")
        result = CliRunner().invoke(knowledge_app, ["read", "idea", "--workspace", str(ws.root)])
        assert result.exit_code == 0
        assert "Cooling rate" in result.stdout

    def test_read_prints_the_markdown_file(self, tmp_path: Path) -> None:
        from molab.workspace import Workspace

        ws = Workspace(tmp_path / "ws", name="lab")
        ws.materialize()
        note = Note(Path(str(ws.root)) / "knowledges" / "idea")
        note.write("# Cooling rate\n")
        result = CliRunner().invoke(
            knowledge_app, ["read", "knowledges/idea.md", "--workspace", str(ws.root)]
        )
        assert result.exit_code == 0, result.output
        assert f"file: {note.path}" in result.stdout
        assert str(note.path).endswith("knowledges/idea.md")
        assert "index.md" not in result.stdout


class TestKnowledgeWrite:
    def test_write_lands_a_note_on_the_run(self, tmp_path: Path) -> None:
        from molab.workspace import Workspace

        ws = Workspace(tmp_path / "lab", name="lab")
        ws.materialize()
        run = ws.add_project("p").add_experiment("e").add_run(params={"seed": 1})
        result = CliRunner().invoke(
            knowledge_app,
            [
                "write",
                "rdf",
                "5 ns later the RDF converged",
                "--on",
                run.id,
                "--workspace",
                str(ws.root),
            ],
        )
        assert result.exit_code == 0, result.output
        landed = Path(str(run.resolve())) / "knowledges" / "rdf.md"
        assert landed.is_file()
        assert "RDF converged" in landed.read_text(encoding="utf-8")
        assert "knowledges/rdf.md" in result.stdout

    def test_write_format_html_lands_an_html_document(self, tmp_path: Path) -> None:
        from molab.workspace import Workspace

        ws = Workspace(tmp_path / "lab", name="lab")
        ws.materialize()
        args = ["write", "page", "<p>hello</p>", "--workspace", str(ws.root)]
        result = CliRunner().invoke(knowledge_app, [*args, "--format", "html"])
        assert result.exit_code == 0, result.output
        landed = Path(str(ws.root)) / "knowledges" / "page.html"
        assert landed.read_text(encoding="utf-8").startswith("<!doctype html>")
        assert "knowledges/page.html" in result.stdout

        again = CliRunner().invoke(knowledge_app, [*args, "--format", "md"])
        assert again.exit_code == 1
        assert "already exists" in again.output
        bad = CliRunner().invoke(knowledge_app, [*args, "--format", "rst"])
        assert bad.exit_code == 1
        assert "--format" in bad.output

    def test_write_plan_records_a_file_and_a_doi(self, tmp_path: Path) -> None:
        from molab.workspace import Workspace

        ws = Workspace(tmp_path / "lab", name="lab")
        ws.materialize()
        brief = tmp_path / "brief.pdf"
        brief.write_text("plan", encoding="utf-8")
        doi = "10.1021/jp409664d"
        result = CliRunner().invoke(
            knowledge_app,
            [
                "write",
                "PBIX plan",
                "The question.",
                "--class",
                "Plan",
                "--source",
                str(brief),
                "--source",
                doi,
                "--workspace",
                str(ws.root),
            ],
        )
        assert result.exit_code == 0, result.output
        text = (Path(str(ws.root)) / "knowledges" / "pbix-plan.md").read_text(encoding="utf-8")
        assert "brief.pdf" in text
        assert "https://doi.org/10.1021/jp409664d" in text
        assert "class: Plan" in text

    def test_write_record_file_cites_the_plan(self, tmp_path: Path) -> None:
        from molab.knowledge import Hypothesis
        from molab.workspace import Workspace

        ws = Workspace(tmp_path / "lab", name="lab")
        ws.materialize()
        root = str(ws.root)
        brief = tmp_path / "brief.pdf"
        brief.write_text("plan", encoding="utf-8")
        plan = CliRunner().invoke(
            knowledge_app,
            [
                "write",
                "PBIX plan",
                "The question.",
                "--class",
                "Plan",
                "--source",
                str(brief),
                "--workspace",
                root,
            ],
        )
        assert plan.exit_code == 0, plan.output
        plan_path = Path(root) / "knowledges" / "pbix-plan.md"
        record = tmp_path / "claim.json"
        record.write_text('{"verdict": "supported"}', encoding="utf-8")
        claim = CliRunner().invoke(
            knowledge_app,
            [
                "write",
                "PBIX claim",
                "Fragments pack.",
                "--class",
                "Hypothesis",
                "--source",
                str(plan_path),
                "--fields",
                str(record),
                "--workspace",
                root,
            ],
        )
        assert claim.exit_code == 0, claim.output
        doc = Hypothesis(Path(root) / "knowledges" / "pbix-claim.md")
        assert doc.verdict() == "supported"
        assert [Path(edge.target).resolve() for edge in doc.links()] == [plan_path.resolve()]

    def test_list_rename_and_delete(self, tmp_path: Path) -> None:
        from molab.workspace import Workspace

        ws = Workspace(tmp_path / "lab", name="lab")
        ws.materialize()
        root = str(ws.root)
        wrote = CliRunner().invoke(knowledge_app, ["write", "idea", "cooling", "--workspace", root])
        assert wrote.exit_code == 0, wrote.output
        listed = CliRunner().invoke(knowledge_app, ["list", "--workspace", root])
        assert listed.exit_code == 0, listed.output
        assert "Note\tknowledges/idea.md" in listed.stdout
        renamed = CliRunner().invoke(
            knowledge_app, ["rename", "knowledges/idea.md", "cooling", "--workspace", root]
        )
        assert renamed.exit_code == 0, renamed.output
        assert (Path(root) / "knowledges" / "cooling.md").is_file()
        deleted = CliRunner().invoke(
            knowledge_app, ["delete", "knowledges/cooling.md", "--workspace", root]
        )
        assert deleted.exit_code == 0, deleted.output
        assert not (Path(root) / "knowledges" / "cooling.md").exists()

    def test_rename_move_and_delete_are_history_commits(self, tmp_path: Path) -> None:
        import subprocess

        from molab.workspace import Workspace
        from molab.workspace.history import GitHistory

        ws = Workspace(tmp_path / "lab", name="lab")
        ws.materialize()
        root = str(ws.root)
        assert GitHistory(root).init()
        project = ws.add_project("alpha")
        runner = CliRunner()
        assert (
            runner.invoke(knowledge_app, ["write", "idea", "x", "--workspace", root]).exit_code == 0
        )
        steps = [
            ["rename", "knowledges/idea.md", "cooling"],
            ["move", "knowledges/cooling.md", "--on", f"molab:project/{project.id}"],
            ["delete", "projects/alpha/knowledges/cooling.md"],
        ]
        for step in steps:
            result = runner.invoke(knowledge_app, [*step, "--workspace", root])
            assert result.exit_code == 0, result.output

        def committed(*args: str) -> str:
            return subprocess.run(
                ["git", "-C", root, *args], capture_output=True, text=True, check=True
            ).stdout

        assert committed("log", "--format=%s").splitlines()[:3] == [
            "knowledge.deleted: delete cooling",
            "knowledge.moved: move cooling",
            "knowledge.moved: rename idea to cooling",
        ]
        assert committed("ls-files", "knowledges", "projects/alpha/knowledges") == (
            "projects/alpha/knowledges/goal.md\n"
        )
        assert committed("status", "--porcelain", "--", "knowledges", "projects") == ""

    @pytest.mark.parametrize("level", ["project", "experiment"])
    @pytest.mark.parametrize("container", ["", "/knowledges", "/knowledges/"])
    def test_write_on_a_relative_host_directory(
        self, tmp_path: Path, level: str, container: str
    ) -> None:
        """A workspace-relative ``--on`` (the host or its knowledges/) is that host."""
        from molab.workspace import Workspace
        from molab.workspace.refs import ref_of

        ws = Workspace(tmp_path / "lab", name="lab")
        ws.materialize()
        project = ws.add_project("membranes")
        host = project if level == "project" else project.add_experiment("sweep")
        host_dir = Path(str(host.resolve()))
        rel = host_dir.relative_to(Path(str(ws.root))).as_posix()
        (host_dir / "knowledges").mkdir(exist_ok=True)
        result = CliRunner().invoke(
            knowledge_app,
            [
                "write", "plain", "Water uptake plateaus.",
                "--on", rel + container,
                "--class", "Observation",
                "--created-by", "tack",
                "--workspace", str(ws.root),
            ],
        )  # fmt: skip
        assert result.exit_code == 0, result.output
        landed = host_dir / "knowledges" / "plain.md"
        assert landed.is_file()
        assert str(ref_of(host)) in landed.read_text(encoding="utf-8")
        assert not (host_dir / "knowledges" / "knowledges").exists()

    @pytest.mark.parametrize(
        ("doc_class", "record", "field", "stored"),
        [
            ("Hypothesis", None, "verdict", "open"),
            ("Hypothesis", '{"verdict": "supported"}', "verdict", "supported"),
        ],
    )
    def test_write_a_hypothesis(
        self, tmp_path: Path, doc_class: str, record: str | None, field: str, stored: str
    ) -> None:
        from molab.knowledge.concepts import _open_document
        from molab.workspace import Workspace

        ws = Workspace(tmp_path / "lab", name="lab")
        ws.materialize()
        ws.add_project("membranes")
        result = CliRunner().invoke(
            knowledge_app,
            [
                "write", "claim", "Uptake plateaus.",
                "--on", "projects/membranes",
                "--class", doc_class,
                *(["--fields", record] if record else []),
                "--workspace", str(ws.root),
            ],
        )  # fmt: skip
        assert result.exit_code == 0, result.output
        doc = _open_document(
            tmp_path / "lab" / "projects" / "membranes" / "knowledges" / "claim.md"
        )
        assert type(doc).__name__ == doc_class
        assert getattr(doc, field)() == stored

    @pytest.mark.parametrize(
        ("doc_class", "record"),
        [("Hypothesis", '{"verdict": "maybe"}')],
    )
    def test_write_refuses_an_unknown_verdict(
        self, tmp_path: Path, doc_class: str, record: str
    ) -> None:
        from molab.workspace import Workspace

        ws = Workspace(tmp_path / "lab", name="lab")
        ws.materialize()
        ws.add_project("membranes")
        result = CliRunner().invoke(
            knowledge_app,
            [
                "write", "claim", "Uptake plateaus.",
                "--on", "projects/membranes",
                "--class", doc_class,
                "--fields", record,
                "--workspace", str(ws.root),
            ],
        )  # fmt: skip
        assert result.exit_code != 0
        landed = tmp_path / "lab" / "projects" / "membranes" / "knowledges" / "claim.md"
        assert not landed.exists()

    def test_write_on_a_non_host_directory_exits(self, tmp_path: Path) -> None:
        from molab.workspace import Workspace

        ws = Workspace(tmp_path / "lab", name="lab")
        ws.materialize()
        project = ws.add_project("membranes")
        assets = Path(str(project.resolve())) / "assets"
        assets.mkdir(exist_ok=True)
        rel = assets.relative_to(Path(str(ws.root))).as_posix()
        result = CliRunner().invoke(
            knowledge_app,
            ["write", "obs", "text", "--on", rel, "--class", "Observation",
             "--workspace", str(ws.root)],
        )  # fmt: skip
        assert result.exit_code == 1
        assert "is not a project" in result.output
        assert not (assets / "knowledges").exists()


class TestSourcesAdd:
    def test_a_legacy_directory_holds_no_documents(self, tmp_path: Path, monkeypatch) -> None:
        monkeypatch.setattr("molab.paths.user_dir", lambda: tmp_path / "user")
        root = tmp_path / "wiki"
        (root / "x").mkdir(parents=True)
        (root / "x" / "note.json").write_text("{}\n", encoding="utf-8")

        result = CliRunner().invoke(knowledge_app, ["sources", "add", "lab-wiki", str(root)])

        assert result.exit_code == 0, result.output
        # Click wraps the note when the path is wider than the terminal.
        assert "holds no knowledge documents yet" in " ".join(result.stdout.split())

    def test_a_markdown_file_naming_its_class_is_a_document(
        self, tmp_path: Path, monkeypatch
    ) -> None:
        monkeypatch.setattr("molab.paths.user_dir", lambda: tmp_path / "user")
        root = tmp_path / "wiki"
        root.mkdir()
        (root / "a.md").write_text("---\nclass: Note\n---\n# A\n", encoding="utf-8")

        result = CliRunner().invoke(knowledge_app, ["sources", "add", "lab-wiki", str(root)])

        assert result.exit_code == 0, result.output
        assert "holds no knowledge documents yet" not in result.stdout

    def test_the_command_does_not_name_a_legacy_head(self) -> None:
        from molab.cli import knowledge_cmd

        assert "note.json" not in inspect.getsource(knowledge_cmd)


class TestImportLiteratureZotero:
    def _setup(self, tmp_path: Path):
        from molab.workspace import Workspace
        from tests.test_workspace.test_zotero_concepts import _make_zotero_db

        ws = Workspace(tmp_path / "lab", name="lab")
        ws.materialize()
        zot = tmp_path / "zot"
        zot.mkdir()
        return ws, _make_zotero_db(zot)

    def _run(self, ws, *extra: str):
        args = ["import", "literature", "--workspace", str(ws.root), *extra]
        return CliRunner().invoke(knowledge_app, args)

    def test_lands_markdown_under_the_workspace(self, tmp_path: Path) -> None:
        ws, db = self._setup(tmp_path)
        result = self._run(ws, "--zotero", str(db))
        assert result.exit_code == 0, result.output
        landed = list((Path(str(ws.root)) / "knowledges").glob("*.md"))
        assert len(landed) == 2
        assert not (Path(str(ws.root)) / "references").exists()

    def test_project_hosts_the_records(self, tmp_path: Path) -> None:
        ws, db = self._setup(tmp_path)
        project = ws.add_project("p")
        result = self._run(ws, "--zotero", str(db.parent), "--project", "p")
        assert result.exit_code == 0, result.output
        landed = list((Path(str(project.resolve())) / "knowledges").glob("*.md"))
        assert {path.name for path in landed} == {"aaaa.md", "bbbb.md", "goal.md"}
        assert project.assets.list() == []

    def test_options_of_the_other_source_are_refused(self, tmp_path: Path) -> None:
        ws, db = self._setup(tmp_path)
        ws.add_project("p")
        pdf = tmp_path / "paper.pdf"
        pdf.write_bytes(b"%PDF-1.4")
        library = ("--zotero", str(db))
        for extra in (
            (),
            (*library, "--pdf", str(pdf)),
            ("a-name", *library),
            (*library, "--action", "move"),
            (*library, "--title", "T"),
            (*library, "--created-by", "me"),
            (*library, "--project", "absent"),
            ("--zotero", str(tmp_path / "absent")),
            ("--pdf", str(pdf), "--project", "p"),
            ("a-name", "--pdf", str(pdf)),
        ):
            result = self._run(ws, *extra)
            assert result.exit_code == 1, (extra, result.output)
            assert "Error:" in result.output
        assert not (Path(str(ws.root)) / "knowledges").exists()
        assert pdf.exists()

    def test_the_old_command_is_gone(self) -> None:
        result = CliRunner().invoke(knowledge_app, ["import-zotero", "--help"])
        assert result.exit_code == 2


class TestImportLiteraturePdf:
    BYTES = b"%PDF-1.4 one"

    def _setup(self, tmp_path: Path):
        from molab.workspace import Workspace

        ws = Workspace(tmp_path / "lab", name="lab")
        ws.materialize()
        project = ws.add_project("p")
        pdf = tmp_path / "paper.pdf"
        pdf.write_bytes(self.BYTES)
        return ws, project, pdf

    def _run(self, ws, pdf: Path, *extra: str, name: str = "doe-2003"):
        args = ["import", "literature", name, "--pdf", str(pdf), "--project", "p"]
        return CliRunner().invoke(knowledge_app, [*args, "--workspace", str(ws.root), *extra])

    def _record(self, project, name: str = "doe-2003"):
        from molab.knowledge import Literature

        return Literature(project, name)

    def test_copy_keeps_the_source(self, tmp_path: Path) -> None:
        ws, project, pdf = self._setup(tmp_path)
        result = self._run(
            ws, pdf, "--title", "T", "--author", "Doe, J.",
            "--author", "Roe, R.", "--year", "2003", "--doi", "10.1/x", "--volume", "7",
            "--issue", "2", "--pages", "12-16",
        )  # fmt: skip
        assert result.exit_code == 0, result.output
        assert pdf.read_bytes() == self.BYTES
        (asset,) = project.assets.list()
        assert Path(project.assets.payload_path(asset.id)).read_bytes() == self.BYTES
        assert asset.media_type == "application/pdf"
        assert asset.tags["import_action"] == "copy"
        fields = self._record(project).fields()
        assert fields.pdf_asset_id == asset.id
        assert fields.authors == ("Doe, J.", "Roe, R.")
        assert fields.doi == "10.1/x"
        assert fields.volume == "7"
        assert fields.issue == "2"
        assert fields.pages == "12-16"

    def test_move_removes_the_source(self, tmp_path: Path) -> None:
        ws, project, pdf = self._setup(tmp_path)
        result = self._run(ws, pdf, "--title", "T", "--action", "move")
        assert result.exit_code == 0, result.output
        assert not pdf.exists()
        (asset,) = project.assets.list()
        assert Path(project.assets.payload_path(asset.id)).read_bytes() == self.BYTES
        assert asset.tags["import_action"] == "move"
        assert self._record(project).fields().pdf_asset_id == asset.id

    def test_move_reuses_identical_bytes_from_another_project(self, tmp_path: Path) -> None:
        ws, project, pdf = self._setup(tmp_path)
        other = ws.add_project("other")
        asset = other.import_asset("other-paper", pdf)

        result = self._run(ws, pdf, "--title", "T", "--action", "move")

        assert result.exit_code == 0, result.output
        assert pdf.read_bytes() == self.BYTES
        assert project.assets.list() == []
        assert self._record(project).fields().pdf_asset_id == asset.id

    def test_rerun_merges_and_keeps_the_body(self, tmp_path: Path) -> None:
        ws, project, pdf = self._setup(tmp_path)
        body = tmp_path / "body.md"
        body.write_text("# T\n\nMine.\n")
        first = self._run(
            ws, pdf, "--title", "T", "--from", str(body)
        )  # fmt: skip
        assert first.exit_code == 0, first.output
        again = self._run(ws, pdf, "--year", "2003", "--action", "move")
        assert again.exit_code == 0, again.output
        assert pdf.exists()
        assert len(project.assets.list()) == 1
        doc = self._record(project)
        assert doc.fields().title == "T"
        assert doc.fields().year == 2003
        assert "Mine." in doc.read()

    def test_refusals_leave_everything_in_place(self, tmp_path: Path) -> None:
        ws, project, pdf = self._setup(tmp_path)
        Note(project, "a-note").write("# N\n")
        fake = tmp_path / "fake.pdf"
        fake.write_text("html")
        link = tmp_path / "link.pdf"
        link.symlink_to(pdf)
        move = ("--title", "T", "--action", "move")
        for source, name, extra in (
            (fake, "doe-2003", move),
            (link, "doe-2003", move),
            (pdf, "a-note", move),
            (pdf, "Not A Slug", move),
            (pdf, "doe-2003", ("--action", "move")),
        ):
            result = self._run(ws, source, *extra, name=name)
            assert result.exit_code == 1, (name, result.output)
            assert source.exists()
            assert project.assets.list() == []

    def test_other_bytes_under_one_name_are_refused(self, tmp_path: Path) -> None:
        ws, project, pdf = self._setup(tmp_path)
        assert self._run(ws, pdf, "--title", "T").exit_code == 0
        pdf.write_bytes(b"%PDF-1.4 two")
        result = self._run(ws, pdf, "--action", "move")
        assert result.exit_code == 1
        assert pdf.exists()
        (asset,) = project.assets.list()
        assert Path(project.assets.payload_path(asset.id)).read_bytes() == self.BYTES
