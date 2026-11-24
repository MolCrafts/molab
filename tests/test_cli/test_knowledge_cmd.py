"""CLI knowledge commands open trees with Knowledge(root)."""

from __future__ import annotations

import inspect
from pathlib import Path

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


class TestKnowledgeSearch:
    def test_search_uses_knowledge_handle(self) -> None:
        from molab.cli import knowledge_cmd

        search_src = inspect.getsource(knowledge_cmd.knowledge_search)
        assert "Knowledge(ws_root).search" in search_src
        assert "Bun" + "dle" not in inspect.getsource(knowledge_cmd)
        assert "class name" in search_src
        assert '"workspace.json"' not in inspect.getsource(knowledge_cmd)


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
        result = CliRunner().invoke(knowledge_app, ["read", "idea", "--path", str(ws.root)])
        assert result.exit_code == 0
        assert "Cooling rate" in result.stdout

    def test_read_prints_the_markdown_file(self, tmp_path: Path) -> None:
        from molab.workspace import Workspace

        ws = Workspace(tmp_path / "ws", name="lab")
        ws.materialize()
        note = Note(Path(str(ws.root)) / "knowledges" / "idea")
        note.write("# Cooling rate\n")
        result = CliRunner().invoke(
            knowledge_app, ["read", "knowledges/idea.md", "--path", str(ws.root)]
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
                "--path",
                str(ws.root),
            ],
        )
        assert result.exit_code == 0, result.output
        landed = Path(str(run.resolve())) / "knowledges" / "rdf.md"
        assert landed.is_file()
        assert "RDF converged" in landed.read_text(encoding="utf-8")
        assert "knowledges/rdf.md" in result.stdout

    def test_list_rename_and_delete(self, tmp_path: Path) -> None:
        from molab.workspace import Workspace

        ws = Workspace(tmp_path / "lab", name="lab")
        ws.materialize()
        root = str(ws.root)
        wrote = CliRunner().invoke(knowledge_app, ["write", "idea", "cooling", "--path", root])
        assert wrote.exit_code == 0, wrote.output
        listed = CliRunner().invoke(knowledge_app, ["list", "--path", root])
        assert listed.exit_code == 0, listed.output
        assert "Note\tknowledges/idea.md" in listed.stdout
        renamed = CliRunner().invoke(
            knowledge_app, ["rename", "knowledges/idea.md", "cooling", "--path", root]
        )
        assert renamed.exit_code == 0, renamed.output
        assert (Path(root) / "knowledges" / "cooling.md").is_file()
        deleted = CliRunner().invoke(
            knowledge_app, ["delete", "knowledges/cooling.md", "--path", root]
        )
        assert deleted.exit_code == 0, deleted.output
        assert not (Path(root) / "knowledges" / "cooling.md").exists()


class TestSourcesAdd:
    def test_a_legacy_directory_holds_no_documents(self, tmp_path: Path, monkeypatch) -> None:
        monkeypatch.setattr("molab.knowledge.sources.USER_DIR", tmp_path / "user")
        root = tmp_path / "wiki"
        (root / "x").mkdir(parents=True)
        (root / "x" / "note.json").write_text("{}\n", encoding="utf-8")

        result = CliRunner().invoke(knowledge_app, ["sources", "add", "lab-wiki", str(root)])

        assert result.exit_code == 0, result.output
        # Click wraps the note when the path is wider than the terminal.
        assert "holds no knowledge documents yet" in " ".join(result.stdout.split())

    def test_a_markdown_file_is_a_document(self, tmp_path: Path, monkeypatch) -> None:
        monkeypatch.setattr("molab.knowledge.sources.USER_DIR", tmp_path / "user")
        root = tmp_path / "wiki"
        root.mkdir()
        (root / "a.md").write_text("# A\n", encoding="utf-8")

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
        args = ["import", "literature", "--path", str(ws.root), *extra]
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
        assert len(landed) == 2
        assert project.data_assets.list() == []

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
        return CliRunner().invoke(knowledge_app, [*args, "--path", str(ws.root), *extra])

    def _record(self, project, name: str = "doe-2003"):
        from molab.knowledge import Literature

        return Literature(project, name)

    def test_copy_keeps_the_source(self, tmp_path: Path) -> None:
        ws, project, pdf = self._setup(tmp_path)
        result = self._run(
            ws, pdf, "--title", "T", "--author", "Doe, J.",
            "--author", "Roe, R.", "--year", "2003", "--doi", "10.1/x", "--volume", "7",
        )  # fmt: skip
        assert result.exit_code == 0, result.output
        assert pdf.read_bytes() == self.BYTES
        (asset,) = project.data_assets.list()
        assert Path(project.data_assets.payload_path(asset.id)).read_bytes() == self.BYTES
        (version,) = project.data_assets.versions(asset.id)
        assert version.origin.action == "copy"
        doc = self._record(project)
        assert doc.record.pdf_asset_id == asset.id
        assert doc.record.authors == ("Doe, J.", "Roe, R.")
        assert doc.record.doi == "10.1/x"
        assert doc.frontmatter()["volume"] == "7"

    def test_move_removes_the_source(self, tmp_path: Path) -> None:
        ws, project, pdf = self._setup(tmp_path)
        result = self._run(ws, pdf, "--title", "T", "--action", "move")
        assert result.exit_code == 0, result.output
        assert not pdf.exists()
        (asset,) = project.data_assets.list()
        assert Path(project.data_assets.payload_path(asset.id)).read_bytes() == self.BYTES
        assert project.data_assets.versions(asset.id)[0].origin.action == "move"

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
        assert len(project.data_assets.list()) == 1
        doc = self._record(project)
        assert doc.record.title == "T"
        assert doc.record.year == 2003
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
            assert project.data_assets.list() == []

    def test_other_bytes_under_one_name_are_refused(self, tmp_path: Path) -> None:
        ws, project, pdf = self._setup(tmp_path)
        assert self._run(ws, pdf, "--title", "T").exit_code == 0
        pdf.write_bytes(b"%PDF-1.4 two")
        result = self._run(ws, pdf, "--action", "move")
        assert result.exit_code == 1
        assert pdf.exists()
        assert len(project.data_assets.list()) == 1
