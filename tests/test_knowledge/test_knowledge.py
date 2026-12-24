"""One title rule, read the same way by every reader of a knowledge document."""

from __future__ import annotations

from pathlib import Path

import pytest

from molab.knowledge import Note


class TestTitle:
    """One title rule: frontmatter ``title``, else the first H1, else ``name``, else the stem."""

    @pytest.mark.parametrize(
        ("text", "title"),
        [
            ("---\nclass: Note\nname: Glass Notes\n---\nplain prose, glass\n", "Glass Notes"),
            ("---\nclass: Note\ntitle: Tg study\n---\n# Heading\n\nglass\n", "Tg study"),
            ("---\nclass: Note\nname: Glass Notes\n---\n# Heading\n\nglass\n", "Heading"),
            ("---\nclass: Note\n---\nplain prose, glass\n", "glass"),
        ],
    )
    def test_every_reader_agrees(self, tmp_path: Path, text: str, title: str) -> None:
        from molab.knowledge import Knowledge
        from molab.knowledge.embed import summarize_entity

        container = tmp_path / "knowledges"
        container.mkdir()
        (container / "glass.md").write_text(text, encoding="utf-8")
        note = Note(container / "glass.md")

        assert note.title() == title
        assert Knowledge(container).search("glass").hits[0].entry.title == title
        assert summarize_entity(note).title == title

    def test_an_html_page_title_follows_the_same_rule(self, tmp_path: Path) -> None:
        from molab.knowledge.write import write_knowledge

        page = write_knowledge(
            tmp_path,
            name="Glass",
            of=Note,
            created_by="t",
            text="<molab-markdown>\n# Cooling\n</molab-markdown>\n",
            format="html",
        )

        assert page.title() == "Cooling"
        assert "<title>Cooling</title>" in Path(page.path).read_text(encoding="utf-8")
