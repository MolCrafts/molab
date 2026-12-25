"""Class names map to the seven document classes, beside those classes.

The names are the vocabulary a config, a CLI flag or an agent-tool payload
already spells. The mapping is not a method of the base class, and an unknown
name fails loudly with the candidates listed.
"""

from __future__ import annotations

from pathlib import Path

import pytest

from molab.knowledge import (
    Decision,
    Finding,
    Goal,
    Hypothesis,
    Literature,
    Manuscript,
    Milestone,
    Note,
    Observation,
    Plan,
    Report,
    Roadmap,
    Todo,
)
from molab.knowledge.concepts import _product

_EXPECTED: tuple[tuple[str, type], ...] = (
    ("Note", Note),
    ("Goal", Goal),
    ("Literature", Literature),
    ("Report", Report),
    ("Finding", Finding),
    ("Plan", Plan),
    ("Roadmap", Roadmap),
    ("Todo", Todo),
    ("Milestone", Milestone),
    ("Observation", Observation),
    ("Hypothesis", Hypothesis),
    ("Decision", Decision),
    ("Manuscript", Manuscript),
)


class TestParseKnowledgeClass:
    def test_each_class_name_maps_to_its_subclass(self) -> None:
        assert {name: _product(name) for name, _cls in _EXPECTED} == dict(_EXPECTED)

    def test_an_unknown_name_is_refused_with_the_candidates(self) -> None:
        with pytest.raises(ValueError) as excinfo:
            _product("Chart")

        message = str(excinfo.value)
        assert "unknown knowledge class 'Chart'" in message
        assert ", ".join(sorted(name for name, _cls in _EXPECTED)) in message


class TestSourcedKnowledgeSources:
    def test_a_new_document_requires_a_source(self, tmp_path: Path) -> None:
        with pytest.raises(ValueError, match="requires at least one SourceRef"):
            Finding(tmp_path, "tg-rise")
        with pytest.raises(ValueError, match="requires at least one SourceRef"):
            Finding(tmp_path / "unsourced.md")

    def test_a_reopened_doc_reads_the_run_edge(self, tmp_path: Path) -> None:
        from molab.knowledge.knowledge_item import SourceRef

        finding = Finding(
            tmp_path / "f",
            sources=[SourceRef(kind="run", ref="molab:experiment/E1/run/R1")],
        )
        finding.write("# F\n")

        reopened = Finding(finding.path)

        assert reopened.sources == [SourceRef(kind="run", ref="molab:experiment/E1/run/R1")]

    def test_a_references_edge_is_not_a_source(self, tmp_path: Path) -> None:

        path = tmp_path / "r.md"
        path.write_text("---\nclass: Finding\n---\n\n- [R1](molab:experiment/E1/run/R1)\n")

        assert Finding(path).sources == []

    def test_a_frontmatter_row_alone_is_ignored(self, tmp_path: Path) -> None:
        path = tmp_path / "fa.md"
        text = "---\nclass: Finding\nsources:\n- kind: run\n  ref: molab:experiment/E1/run/R1\n---\n\n# A\n"
        path.write_text(text, encoding="utf-8")
        before = path.read_bytes()

        opened = Finding(path)

        assert isinstance(opened, Finding)
        assert opened.sources == []
        assert path.read_bytes() == before

    def test_a_link_is_the_only_source(self, tmp_path: Path) -> None:
        from molab.knowledge.knowledge_item import SourceRef

        path = tmp_path / "fb.md"
        path.write_text(
            "---\nclass: Finding\nsources:\n- kind: run\n  ref: molab:experiment/E1/run/R1\n---\n\n"
            "# B\n- [@derived_from R1](molab:experiment/E1/run/R1)\n",
            encoding="utf-8",
        )

        opened = Finding(path)

        assert opened.sources == [SourceRef(kind="run", ref="molab:experiment/E1/run/R1")]


class TestHarvestTargets:
    def test_the_view_is_finding_observation_report(self) -> None:
        from molab.knowledge.concepts import _PRODUCTS, HARVEST_TARGETS

        assert tuple(HARVEST_TARGETS) == ("Finding", "Observation", "Report")
        for key in HARVEST_TARGETS:
            assert HARVEST_TARGETS[key] is _PRODUCTS[key]


class TestNoteFrontmatterOnly:
    def test_tags_and_status_come_from_frontmatter(self, tmp_path: Path) -> None:
        path = tmp_path / "n.md"
        path.write_text(
            "---\nclass: Note\ntags:\n- tg\nstatus: retired\n---\n\n# N\n",
            encoding="utf-8",
        )
        note = Note(path)

        assert note.tags() == ["tg"]
        assert note.status() == "retired"
