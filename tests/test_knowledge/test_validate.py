"""``validate_knowledge``.

A document is ``<host>/knowledges/<slug>.md`` naming one of the knowledge
classes. Nothing lists it in the host's ``index.md``: the directory is the list.
"""

from __future__ import annotations

from pathlib import Path
from typing import Any

from molab.knowledge import Finding, Note, SourceRef
from molab.knowledge.validate import RULE_HINTS, validate_knowledge
from molab.knowledge.write import write_knowledge


def _rules(lab: Any) -> list[tuple[str, str, str]]:
    return [(i["rule"], i["path"], i["severity"]) for i in validate_knowledge(lab)]


class TestNoSection:
    def test_a_knowledge_verb_leaves_its_hosts_record_alone(self, lab: Any, run: Any) -> None:
        """A host lists its documents by its ``knowledges/`` directory, not its record."""
        record = Path(str(run.resolve())) / "index.md"
        before = record.read_bytes()
        doc = write_knowledge(run, name="Tg fit", of=Note, created_by="t", text="# Tg\n")
        doc.rename("tg", within=lab.root)
        doc.delete()

        assert record.read_bytes() == before

    def test_a_host_outside_a_workspace_is_fine(self, tmp_path: Path) -> None:
        wiki = tmp_path / "wiki"
        doc = Note(wiki / "knowledges" / "loose.md")
        doc.write("# Loose")
        doc.delete()

        assert not (wiki / "index.md").exists()


class TestValidateKnowledge:
    def test_documents_molab_wrote_are_clean(self, lab: Any, run: Any) -> None:
        write_knowledge(lab, name="n", of=Note, created_by="t", text="x")
        write_knowledge(
            run, name="f", of=Finding, created_by="t", text="x", sources=[SourceRef.of(run)]
        )

        assert validate_knowledge(lab) == []
        assert validate_knowledge(lab.root) == []

    def test_a_missing_or_unknown_class_is_an_error(self, lab: Any, experiment: Any) -> None:
        write_knowledge(experiment, name="ok", of=Note, created_by="t", text="x")
        container = Path(str(experiment.resolve())) / "knowledges"
        (container / "bare.md").write_text("# no frontmatter\n")
        (container / "odd.md").write_text("---\nclass: Essay\n---\nx\n")

        rules = _rules(lab)

        rel = "projects/p/experiments/e/knowledges"
        assert ("knowledge.class", f"{rel}/bare.md", "error") in rules
        assert ("knowledge.class", f"{rel}/odd.md", "error") in rules
        assert not any(path.endswith("ok.md") for _rule, path, _sev in rules)

    def test_a_non_markdown_entry_is_a_stray(self, lab: Any) -> None:
        container = Path(str(lab.root)) / "knowledges"
        container.mkdir()
        (container / "data.csv").write_text("x")
        (container / "nested").mkdir()

        assert sorted(_rules(lab)) == [
            ("knowledge.stray", "knowledges/data.csv", "error"),
            ("knowledge.stray", "knowledges/nested", "error"),
        ]

    def test_html_documents_and_the_figure_directory_are_legal(self, lab: Any) -> None:
        write_knowledge(lab, name="page", of=Note, created_by="t", text="<p>x</p>", format="html")
        figs = Path(str(lab.root)) / "knowledges" / "figs"
        figs.mkdir()
        (figs / "plot.png").write_bytes(b"png")

        assert _rules(lab) == []

    def test_one_name_in_two_formats_is_a_duplicate(self, lab: Any) -> None:
        write_knowledge(lab, name="twin", of=Note, created_by="t", text="x")
        container = Path(str(lab.root)) / "knowledges"
        (container / "twin.html").write_text((container / "twin.md").read_text())

        assert sorted(_rules(lab)) == [
            ("knowledge.class", "knowledges/twin.html", "error"),
            ("knowledge.duplicate", "knowledges/twin.html", "error"),
            ("knowledge.duplicate", "knowledges/twin.md", "error"),
        ]

    def test_every_rule_has_a_hint_naming_a_command(self) -> None:
        for rule in ("knowledge.class", "knowledge.stray"):
            assert "`molab " in RULE_HINTS[rule]

    def test_not_a_workspace_is_empty(self, tmp_path: Path) -> None:
        assert validate_knowledge(tmp_path) == []
