"""The ``Note`` and ``Literature`` document classes.

Each is one file whose path is its identity, usable with no workspace at all.
Its frontmatter ``class`` is how the file reopens as its subclass.
"""

from __future__ import annotations

from pathlib import Path

import pytest

from molab.knowledge.concept import Concept
from molab.knowledge.concepts import Literature, Note


def _mount[C: Concept](cls: type[C], root: Path, name: str) -> C:
    """Materialize a Concept of *cls* named *name* directly under *root*.

    A Knowledge is one file: writing it stamps the ``class`` frontmatter marker
    ``_open_document`` reads the subclass from. The base class does not.
    """
    concept = cls(root / name)
    concept.write()
    return concept


class TestConceptRegistry:
    """Frontmatter ``class`` is how a file reopens as its subclass."""

    def test_a_write_stamps_the_class_and_reopens_as_the_subclass(self, tmp_path: Path) -> None:
        from molab.knowledge.concepts import _open_document

        note = _mount(Note, tmp_path, "idea")
        ref = _mount(Literature, tmp_path, "smith2024")
        assert note.frontmatter()["class"] == "Note"
        assert ref.frontmatter()["class"] == "Literature"
        assert type(_open_document(note.path)) is Note
        assert type(_open_document(ref.path)) is Literature
        assert not (tmp_path / "index.md").exists()  # no workspace needed

    def test_a_file_without_a_class_is_not_a_document(self, tmp_path: Path) -> None:
        from molab.knowledge import Knowledge
        from molab.knowledge.concepts import _open_document

        container = tmp_path / "knowledges"
        container.mkdir()
        (container / "bare.md").write_text("---\nname: Bare\n---\n# Bare glass\n")
        _mount(Note, container, "kept").write("# Kept glass\n")

        with pytest.raises(ValueError, match="no class"):
            _open_document(container / "bare.md")
        tree = Knowledge(container)
        assert [Path(doc.path).name for doc in tree.walk()] == ["kept.md"]
        assert [hit.entry.path for hit in tree.search("glass").hits] == ["kept.md"]


class TestNote:
    """``Note`` tags and lifecycle status."""

    def test_tags_and_status_round_trip_without_clobbering_each_other(self, tmp_path: Path) -> None:
        note = _mount(Note, tmp_path, "idea")
        note.write(fields={"status": "retired"})
        note.write(tags=["analysis", "rdf"])
        assert note.tags() == ["analysis", "rdf"]
        assert note.status() == "retired"

    def test_bare_marker_reads_back_with_additive_defaults(self, tmp_path: Path) -> None:
        # A legacy note whose meta.json is only {type, id} — no migration needed.
        note = _mount(Note, tmp_path, "idea")
        assert note.tags() == []
        assert note.status() == "proposed"

    def test_a_status_outside_the_lifecycle_is_refused(self, tmp_path: Path) -> None:
        note = _mount(Note, tmp_path, "idea")
        with pytest.raises(ValueError, match="status"):
            note.write(fields={"status": "draft"})
        assert note.status() == "proposed"
