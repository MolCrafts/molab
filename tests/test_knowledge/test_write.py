"""``molab.knowledge.write`` — the sourced writer, the note mount, source normalization.

Three behaviors are load-bearing here and each has its own guard below:

- the destination comes from ``Observation(host, name).path`` and the
  bytes land through ``Concept.write`` (one derivation, one persistence path);
- every cite resolves through the one link writer — a document by its path, a
  project / experiment / run / asset by its ref, a bare path as given — and a
  cite that names nothing refuses the whole write before anything lands;
- ``Note.mount`` materializes a document even with an empty body, and a repeat
  call (including ``body=""``) never truncates an existing body.
"""

from __future__ import annotations

from pathlib import Path
from typing import Any

import pytest

from molab.knowledge import Hypothesis, Knowledge, Literature, Note, Observation, Plan, SourceRef
from molab.knowledge.write import write_knowledge
from molab.workspace.domain import Asset
from molab.workspace.folder import Folder


def _write(experiment: Any, **overrides: Any) -> Knowledge:
    kwargs: dict[str, Any] = {
        "name": "observation-demo",
        "of": Observation,
        "sources": [SourceRef.of(experiment)],
        "created_by": "tester",
        "text": "# Observation\n\nhello\n",
    }
    kwargs.update(overrides)
    return write_knowledge(experiment, **kwargs)


class TestWriteKnowledge:
    def test_writes_the_sourced_document_at_the_derived_path(self, experiment: Any) -> None:
        item = _write(experiment, title="demo")

        assert isinstance(item, Observation)
        assert not isinstance(item, Folder)
        assert (
            item.path
            == Observation(experiment, "observation-demo", sources=[SourceRef.of(experiment)]).path
        )
        assert Path(item.path).name == "observation-demo.md"
        assert Path(item.path).parent == Path(str(experiment.resolve())) / "knowledges"
        assert item.exists()
        assert item.read().startswith("# Observation")

    def test_sources_and_author_round_trip_through_the_head(self, experiment: Any) -> None:
        item = _write(experiment)

        reopened = Observation(item.path)

        assert isinstance(reopened, Observation)
        from molab.workspace.refs import ref_of

        assert [(s.kind, s.ref) for s in reopened.sources] == [
            ("experiment", str(ref_of(experiment)))
        ]
        assert "created_by: tester" in item.path.read_text()

    def test_a_repeat_write_is_idempotent_on_the_name(self, experiment: Any) -> None:
        _write(experiment, text="first\n")
        second = _write(experiment, text="second\n")

        assert "second" in second.read()
        assert "first" not in Observation(second.path).read()
        landed = sorted(p.name for p in (Path(str(experiment.resolve())) / "knowledges").iterdir())
        assert landed == ["observation-demo.md"]

    def test_a_knowledge_target_is_cross_referenced(self, experiment: Any) -> None:
        other = Note.mount(experiment, "Background", body="# BG\n")

        item = _write(experiment, cite=[(other, "cites")])

        cited = [(Path(e.target).name, e.role) for e in item.links() if e.role == "cites"]
        assert cited == [("background.md", "cites")]

    def test_a_folder_target_is_normalized_to_its_directory(self, experiment: Any) -> None:
        item = _write(experiment, cite=[(experiment, "derived_from")])

        from molab.workspace.refs import ref_of

        edges = item.links()
        assert [(e.target, e.role) for e in edges] == [(str(ref_of(experiment)), "derived_from")]

    def test_a_folder_cite_asks_enclosing_root_once(
        self, experiment: Any, monkeypatch: pytest.MonkeyPatch
    ) -> None:
        from molab.workspace import Workspace

        calls: list[object] = []
        original = Workspace.enclosing_root

        def spy(path: object, *, fs: object = None) -> object:
            calls.append(path)
            return original(path, fs=fs)  # type: ignore[arg-type]

        monkeypatch.setattr(Workspace, "enclosing_root", staticmethod(spy))

        item = _write(experiment, cite=[(experiment, "derived_from")])

        assert calls == [str(item.path)]
        from molab.workspace.refs import ref_of

        assert [(edge.target, edge.role) for edge in item.links()] == [
            (str(ref_of(experiment)), "derived_from")
        ]

    def test_a_bare_path_target_keeps_its_edge(self, experiment: Any, tmp_path: Path) -> None:
        outside = tmp_path / "outside-family"
        outside.mkdir()

        item = _write(experiment, cite=[(str(outside), "references")])

        assert (str(outside), "references") in [(e.target, e.role) for e in item.links()]

    @pytest.mark.parametrize(
        ("target", "role", "error"),
        [(object(), "references", TypeError), ("knowledges/x.md", "bogus", ValueError)],
    )
    def test_an_unresolvable_cite_refuses_the_write(
        self, experiment: Any, target: object, role: str, error: type[Exception]
    ) -> None:
        with pytest.raises(error):
            _write(experiment, cite=[(target, role)])

        assert not list(Path(str(experiment.resolve())).glob("knowledges/observation-demo.*"))

    def test_a_domain_asset_cite_writes_exactly_one_edge(
        self, experiment: Any, tmp_path: Path
    ) -> None:
        source = tmp_path / "mydata.txt"
        source.write_text("payload-bytes")
        asset = experiment.assets.import_asset("mydata", source)
        assert isinstance(asset, Asset)

        from molab.workspace.refs import ref_of

        item = _write(experiment, cite=[(asset, "references")])

        assert [edge.target for edge in item.links() if edge.role == "references"] == [
            str(ref_of(asset))
        ]


class TestMountNote:
    def test_the_first_mount_materializes_without_a_body(self, experiment: Any) -> None:
        note = Note.mount(experiment, "An Idea")

        assert isinstance(note, Note)
        assert note.path == Note(experiment, "An Idea").path
        assert note.exists(), "an empty-body mount must still materialize the document"
        assert note.read() == ""

    def test_the_body_lands_on_the_creating_call(self, experiment: Any) -> None:
        note = Note.mount(experiment, "An Idea", body="# Kept\n")

        assert note.read() == "# Kept\n"

    def test_a_repeat_call_is_idempotent_and_never_truncates(self, experiment: Any) -> None:
        first = Note.mount(experiment, "My Idea", body="# Kept\n")
        second = Note.mount(experiment, "my-idea", body="")
        third = Note.mount(experiment, "my-idea")

        assert second.path == first.path == third.path
        assert second.read() == "# Kept\n"
        assert third.read() == "# Kept\n"

    def test_a_mounted_note_is_visible_to_a_bundle_walk(self, lab: Any, experiment: Any) -> None:
        Note.mount(experiment, "log-notes")

        walked = {
            Path(c.path).relative_to(lab.root).as_posix()
            for c in Knowledge(lab.root).walk()
            if type(c).__name__ == "Note"
        }
        experiment_rel = Path(str(experiment.resolve())).relative_to(lab.root).as_posix()

        assert walked == {f"{experiment_rel}/knowledges/log-notes.md"}


class TestNormalizeSources:
    def test_a_source_ref_passes_through(self, experiment: Any) -> None:
        ref = SourceRef(kind="asset", ref="molab:asset/deadbeef")

        assert SourceRef.normalize([ref], default_host=experiment) == [ref]

    def test_folders_map_to_their_own_kind(self, lab: Any, experiment: Any, run: Any) -> None:
        project = lab.get_project("p")

        from molab.workspace.refs import ref_of

        got = SourceRef.normalize([run, experiment, project], default_host=experiment)

        assert [(s.kind, s.ref) for s in got] == [
            ("run", str(ref_of(run))),
            ("experiment", str(ref_of(experiment))),
            ("project", str(ref_of(project))),
        ]

    def test_strings_are_classified_by_shape(self, run: Any) -> None:
        from molab.workspace.refs import ref_of

        run_ref = str(ref_of(run))
        got = SourceRef.normalize(
            [
                "DOI:10.1234/xyz",
                "10.4321/q",
                "https://example.org/paper",
                run_ref,
                "molab:asset/deadbeef",
                "notes/raw.txt",
            ],
            default_host=run,
        )

        assert [(s.kind, s.ref) for s in got] == [
            ("reference", "https://doi.org/10.1234/xyz"),
            ("reference", "https://doi.org/10.4321/q"),
            ("reference", "https://example.org/paper"),
            ("run", run_ref),
            ("asset", "molab:asset/deadbeef"),
            ("file", "notes/raw.txt"),
        ]

    def test_an_empty_request_defaults_to_the_host(self, experiment: Any) -> None:
        assert SourceRef.normalize(None, default_host=experiment) == [SourceRef.of(experiment)]

    def test_a_literature_class_writes_through_the_same_path(self, experiment: Any) -> None:
        lit = write_knowledge(
            experiment,
            name="Smith 2024",
            of=Literature,
            sources=[SourceRef(kind="reference", ref="10.1/x")],
            created_by="tester",
            text="# Smith 2024\n",
        )

        assert Path(lit.path).name == "smith-2024.md"
        assert Literature(lit.path).read().startswith("# Smith 2024")


class TestWriteKnowledgePath:
    def test_a_workspace_root_and_a_bare_handle_land_in_knowledges(
        self, lab: Any, tmp_path: Path
    ) -> None:
        from molab.knowledge.write import write_knowledge

        rooted = write_knowledge(lab, name="Lab Notes", of=Note, created_by="t", text="# Lab\n")
        assert rooted.path == Path(lab.root) / "knowledges" / "lab-notes.md"
        via_handle = write_knowledge(
            Knowledge(lab.root), name="Root Note", of=Note, created_by="t", text="# Root\n"
        )
        assert via_handle.path == Path(lab.root) / "knowledges" / "root-note.md"

        wiki = tmp_path / "wiki"
        wiki.mkdir()
        page = write_knowledge(Knowledge(wiki), name="Tg", of=Note, created_by="t", text="# Tg\n")
        assert page.path == wiki / "tg.md"

    def test_literature_needs_no_sources_and_keeps_its_fields(self, lab: Any) -> None:
        from molab.knowledge.write import write_knowledge

        item = write_knowledge(
            lab,
            name="Paper",
            of=Literature,
            created_by="t",
            text="",
            fields={"title": "T"},
        )
        assert item.frontmatter()["title"] == "T"

    def test_a_sourced_class_still_requires_sources(self, experiment: Any) -> None:
        from molab.knowledge.write import write_knowledge

        with pytest.raises(ValueError):
            write_knowledge(experiment, name="f", of=Observation, created_by="t", text="# F\n")

    def test_an_empty_rewrite_keeps_the_body(self, lab: Any) -> None:
        from molab.knowledge.write import write_knowledge

        item = write_knowledge(lab, name="Lab Notes", of=Note, created_by="t", text="# Lab\n")
        write_knowledge(lab, name="Lab Notes", of=Note, created_by="t", text="")
        assert item.read() == "# Lab\n"

    def test_history_records_every_write_and_never_blocks(
        self, lab: Any, tmp_path: Path, monkeypatch: pytest.MonkeyPatch
    ) -> None:
        from molab.knowledge.write import write_knowledge
        from molab.workspace.history import GitHistory

        calls: list[tuple[str, str, str]] = []

        def spy(self: object, event: str, **kwargs: Any) -> str:
            subject = kwargs["subject"]
            calls.append((event, subject.type, subject.id))
            return "sha"

        monkeypatch.setattr(GitHistory, "record", spy)
        write_knowledge(lab, name="Lab Notes", of=Note, created_by="t", text="# Lab\n")
        assert calls == [("knowledge.created", "Note", "knowledges/lab-notes.md")]
        write_knowledge(lab, name="Lab Notes", of=Note, created_by="t", text="# Lab 2\n")
        assert calls[-1] == ("knowledge.rewritten", "Note", "knowledges/lab-notes.md")

        wiki = tmp_path / "wiki"
        wiki.mkdir()
        before = len(calls)
        write_knowledge(Knowledge(wiki), name="Tg", of=Note, created_by="t", text="# Tg\n")
        assert len(calls) == before

        def boom(self: object, event: str, **kwargs: Any) -> str:
            raise RuntimeError("history down")

        monkeypatch.setattr(GitHistory, "record", boom)
        made = write_knowledge(lab, name="Still", of=Note, created_by="t", text="# Still\n")
        assert made.path.name == "still.md"

    def test_replaces_deletes_the_old_document_and_relinks_its_readers(self, lab: Any) -> None:
        from molab.knowledge.write import write_knowledge

        # A numbered copy is written by hand: the write path refuses that name.
        old = Path(str(lab.root)) / "knowledges" / "fragments-v3.md"
        old.parent.mkdir(parents=True, exist_ok=True)
        old.write_text("---\nclass: Note\nname: Fragments v3\n---\n# v3\n", encoding="utf-8")
        reader = write_knowledge(
            lab,
            name="Reader",
            of=Note,
            created_by="t",
            text="- [@derived_from fragments](fragments-v3.md)\n",
        )
        new = write_knowledge(
            lab,
            name="Fragments",
            of=Note,
            created_by="t",
            text="# current\n",
            replaces=[old],
        )
        assert not old.exists()
        assert Path(str(new.path)).exists()
        assert "(fragments.md)" in Path(str(reader.path)).read_text(encoding="utf-8")

    def test_replaces_refuses_the_document_being_written(self, lab: Any) -> None:
        from molab.knowledge.write import write_knowledge

        item = write_knowledge(lab, name="Plan", of=Note, created_by="t", text="# p\n")
        with pytest.raises(ValueError, match="being written"):
            write_knowledge(
                lab, name="Plan", of=Note, created_by="t", text="# q\n", replaces=[item.path]
            )


def test_mixed_chinese_titles_keep_distinct_record_identities(tmp_path: Path) -> None:
    brief = tmp_path / "brief.md"
    brief.write_text("Question", encoding="utf-8")
    source = SourceRef(kind="file", ref=str(brief))
    title = "PBIX 冻结核算回放一致性"
    delegation = write_knowledge(
        tmp_path,
        name=title,
        of=Hypothesis,
        sources=[source],
        created_by="test",
        text="delegate",
        fields={"verdict": "open"},
    )
    original = Path(delegation.path).read_bytes()
    plan = write_knowledge(
        tmp_path,
        name=title + "计划",
        of=Plan,
        sources=[source],
        created_by="test",
        text="plan",
    )
    assert plan.path != delegation.path
    assert Path(delegation.path).read_bytes() == original
    with pytest.raises(ValueError, match="already holds"):
        Plan(delegation.path, sources=[source]).write("wrong class")
    assert Path(delegation.path).read_bytes() == original
    assert delegation.frontmatter()["class"] == "Hypothesis"
    with pytest.raises(ValueError, match="already holds"):
        write_knowledge(
            tmp_path,
            name=title,
            of=Plan,
            sources=[source],
            created_by="test",
            text="overwrite",
        )
    assert Path(delegation.path).read_bytes() == original


def test_truncated_titles_do_not_overwrite_a_different_name(tmp_path: Path) -> None:
    item = write_knowledge(tmp_path, name="a" * 201, of=Note, created_by="test", text="first")
    original = Path(item.path).read_bytes()
    with pytest.raises(ValueError, match="collides"):
        write_knowledge(tmp_path, name="a" * 200 + "b", of=Note, created_by="test", text="second")
    assert Path(item.path).read_bytes() == original


def test_legacy_mixed_title_is_rewritten_at_its_existing_path(tmp_path: Path) -> None:
    old = write_knowledge(tmp_path, name="pbix", of=Note, created_by="test", text="old")
    old.write(None, {"name": "PBIX 研究"})
    rewritten = write_knowledge(tmp_path, name="PBIX 研究", of=Note, created_by="test", text="new")
    assert rewritten.path == old.path
    assert rewritten.read() == "new\n"
