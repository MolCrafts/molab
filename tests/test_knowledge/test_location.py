"""``Note(host, name).path`` — the one derivation of where a document lands."""

from __future__ import annotations

from pathlib import Path

import pytest

from molab.knowledge.concept import Concept
from molab.knowledge.concepts import Finding, Note, Plan, Report
from molab.knowledge.knowledge_item import SourceRef
from molab.knowledge.location import (
    bare_container,
    document_slug,
    enclosing_workspace_root,
    host_of,
    is_workspace_root,
)
from molab.workspace import Experiment, Workspace


def _container(host: Experiment) -> Path:
    """``<host>/knowledges`` — the container a document class lands documents in."""
    return Path(str(host.resolve())) / "knowledges"


def _sourced() -> list[SourceRef]:
    """One dummy source so a sourced class can be constructed for its path."""
    return [SourceRef(kind="file", ref="x")]


class TestFolder:
    """One host + one name + the concrete class ⇒ that document's own path."""

    def test_a_file_document_class_lands_on_the_markdown_path(self, experiment: Experiment) -> None:
        assert Note(experiment, "Tg Cooling").path == _container(experiment) / "tg-cooling.md"

    def test_the_class_decides_the_form_not_a_suffix_in_the_name(
        self, experiment: Experiment
    ) -> None:
        assert (
            Finding(experiment, "tg-rise", sources=_sourced()).path
            == _container(experiment) / "tg-rise.md"
        )
        with pytest.raises(TypeError, match="not a knowledge document"):
            Concept(experiment, "tg-rise")

    def test_a_str_host_is_used_as_given(self, tmp_path: Path) -> None:
        host = str(tmp_path / "wiki")
        assert Note(host, "x").path == Path(host) / "knowledges" / "x.md"

    def test_a_path_host_with_a_dotdot_segment_is_returned_verbatim(self, tmp_path: Path) -> None:
        # Proof the path host is not resolved: a Folder would collapse it.
        host = tmp_path / "wiki" / ".." / "wiki"

        landed = Plan(host, "plan-book", sources=_sourced()).path

        assert landed == Path(str(host)) / "knowledges" / "plan-book.md"
        assert ".." in landed.parts

    def test_an_already_slugged_name_is_idempotent(self, experiment: Experiment) -> None:
        assert Note(experiment, "My Idea").path == Note(experiment, "my-idea").path

    def test_the_derivation_is_pure(self, tmp_path: Path) -> None:
        Note(tmp_path, "x")

        assert not (tmp_path / "knowledges").exists()

    def test_a_concept_host_is_rejected(self, tmp_path: Path) -> None:
        # A Concept has resolve() and fs, and is not a Folder host.
        with pytest.raises(TypeError, match="Folder"):
            Note(Note(tmp_path / "other"), "x")

    def test_a_duck_typed_resolve_and_fs_is_rejected(self, tmp_path: Path) -> None:
        # The host protocol is a Folder, never a resolve()/fs look-alike.
        class Duck:
            def resolve(self) -> Path:
                return tmp_path

            @property
            def fs(self) -> object:
                return object()

        with pytest.raises(TypeError, match="Folder"):
            Note(Duck(), "x")

    def test_a_uuid7_suffix_survives_the_slug(self, tmp_path: Path) -> None:
        name = "failure-analysis-0190f0e2-7c1a-7d4e-9b2a-3c4d5e6f7a8b"
        assert Report(tmp_path, name, sources=_sourced()).path.name == f"{name}.md"


class TestDocumentSlug:
    def test_a_long_name_stops_at_200_characters(self) -> None:
        assert document_slug("a" * 210) == "a" * 200

    def test_a_cjk_name_is_kept(self) -> None:
        assert document_slug("降温速率") == "降温速率"


class TestHostOf:
    def test_knowledges_files_belong_to_the_grandparent(self, tmp_path: Path) -> None:
        lab = tmp_path / "lab"
        experiment = lab / "projects" / "p" / "experiments" / "e"
        assert host_of(lab / "knowledges" / "x.md") == lab
        assert host_of(experiment / "knowledges" / "x.md") == experiment

    def test_a_wiki_file_belongs_to_the_wiki(self, tmp_path: Path) -> None:
        wiki = tmp_path / "wiki"
        assert host_of(wiki / "x.md") == wiki


@pytest.fixture
def wiki(tmp_path: Path) -> Path:
    """A plain directory beside the ``lab`` workspace."""
    path = tmp_path / "wiki"
    path.mkdir()
    return path


class TestEnclosingWorkspaceRoot:
    def test_a_workspace_member_resolves_and_a_wiki_does_not(
        self, lab: Workspace, experiment: Experiment, wiki: Path
    ) -> None:
        assert enclosing_workspace_root(lab.root, fs=lab.fs) == lab.root
        assert enclosing_workspace_root(experiment.resolve(), fs=lab.fs) == lab.root
        assert (
            enclosing_workspace_root(Path(lab.root) / "knowledges" / "x.md", fs=lab.fs) == lab.root
        )
        assert enclosing_workspace_root(wiki, fs=lab.fs) is None

    def test_the_lookup_goes_through_the_workspace_accessor(
        self, lab: Workspace, monkeypatch: pytest.MonkeyPatch
    ) -> None:
        calls: list[object] = []
        original = Workspace.enclosing_root

        def spy(path: object, *, fs: object = None) -> object:
            calls.append(path)
            return original(path, fs=fs)  # type: ignore[arg-type]

        monkeypatch.setattr(Workspace, "enclosing_root", staticmethod(spy))
        assert enclosing_workspace_root(lab.root, fs=lab.fs) == lab.root
        assert calls == [lab.root]


def test_only_the_root_itself_is_a_workspace_root(
    lab: Workspace, experiment: Experiment, wiki: Path
) -> None:
    assert is_workspace_root(lab.root, fs=lab.fs) is True
    assert is_workspace_root(experiment.resolve(), fs=lab.fs) is False
    assert is_workspace_root(wiki, fs=lab.fs) is False


def test_a_bare_container_is_root_knowledges_or_the_wiki_itself(
    lab: Workspace, experiment: Experiment, wiki: Path
) -> None:
    assert bare_container(lab.root, fs=lab.fs) == Path(lab.root) / "knowledges"
    assert bare_container(wiki, fs=lab.fs) == wiki
    with pytest.raises(TypeError, match="inside workspace"):
        bare_container(experiment.resolve(), fs=lab.fs)
