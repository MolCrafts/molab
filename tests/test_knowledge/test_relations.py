from __future__ import annotations

import json
from pathlib import Path

import pytest

from molab.knowledge.concepts import Note
from molab.knowledge.fields import DigestConflictError, digest_of
from molab.knowledge.relations import mutate_relation, relation_links
from molab.knowledge.validate import validate_knowledge


def test_edit_preserves_narrative_record_examples_images_and_target_spelling(tmp_path):
    doc = Note(tmp_path / "knowledges" / "idea")
    body = (
        "# Idea\n\nSee Result for details.\n"
        "`[example](code.md)`\n\n```md\n[example](fenced.md)\n```\n"
        "![figure](figure.png)\n[anchor](#part)\n"
        "- [@supports Result](./result.md#evidence)\n"
        "- [@cites Paper](https://example.org/paper)\n"
    )
    doc.write(body, tags=["keep"])
    links = relation_links(doc)
    assert len(links) == 2
    assert links[0].target == f"{tmp_path}/knowledges/result.md#evidence"
    mutate_relation(
        doc, action="replace", occurrence=0, role="contradicts", if_match=digest_of(doc)
    )
    assert doc.read() == body.replace("@supports Result", "@contradicts Result")
    assert doc.tags() == ["keep"]
    mutate_relation(doc, action="remove", occurrence=0, if_match=digest_of(doc))
    assert "See Result for details." in doc.read()
    mutate_relation(doc, action="remove", occurrence=0, if_match=digest_of(doc))
    assert "Paper" not in doc.read()
    assert "![figure](figure.png)" in doc.read()
    assert "[example](fenced.md)" in doc.read()


def test_occurrence_and_digest_prevent_wrong_or_stale_edits(tmp_path):
    doc = Note(tmp_path / "knowledges" / "idea")
    doc.write("- [First](result.md)\n- [Second](result.md)\n")
    digest = digest_of(doc)
    mutate_relation(doc, action="replace", occurrence=1, role="supports", if_match=digest)
    assert doc.read() == "- [First](result.md)\n- [@supports Second](result.md)\n"
    with pytest.raises(DigestConflictError):
        mutate_relation(doc, action="remove", occurrence=0, if_match=digest)
    with pytest.raises(ValueError, match="occurrence"):
        mutate_relation(doc, action="remove", occurrence=5, if_match=digest_of(doc))
    with pytest.raises(ValueError, match="sigil"):
        mutate_relation(
            doc,
            action="add",
            target="molab:experiment/E1",
            text="@supports misleading",
            role="references",
            if_match=digest_of(doc),
        )


@pytest.mark.parametrize("suffix", ["md", "html"])
def test_add_uses_canonical_links_for_documents_refs_and_web(tmp_path, suffix):
    doc = Note(tmp_path / "knowledges" / f"idea.{suffix}")
    doc.write("# Idea\n")
    for target, role in [
        (str(tmp_path / "knowledges" / "result.md"), "supports"),
        ("molab:experiment/E1/run/R1", "derived_from"),
        ("https://example.org/paper", "cites"),
    ]:
        mutate_relation(
            doc, action="add", target=target, role=role, text="Evidence", if_match=digest_of(doc)
        )
    assert [link.role for link in relation_links(doc)] == ["supports", "derived_from", "cites"]
    assert [link.label for link in relation_links(doc)] == ["Evidence"] * 3
    mutate_relation(doc, action="remove", occurrence=1, if_match=digest_of(doc))
    assert [link.role for link in relation_links(doc)] == ["supports", "cites"]
    if suffix == "html":
        assert "<molab-markdown>" in doc.read()


@pytest.mark.parametrize(
    "case",
    json.loads(Path(__file__).with_name("relations.json").read_text()),
    ids=lambda case: case["name"],
)
def test_relations_block(tmp_path, case):
    doc = Note(tmp_path / "knowledges" / "idea.md")
    scan = doc.scan_links(case["body"])
    assert scan.narrative == case["narrative"]
    assert [
        {"role": link.role, "target": link.raw_target, "label": link.label}
        for link in scan.relations
    ] == case["links"]
    if case["name"] in {"role sigil in prose", "prose links only"}:
        assert scan.typed_concepts == [(str(tmp_path / "knowledges/a.md"), "references")]


def test_prose_sigil_reports_physical_line(lab):
    path = Path(lab.root) / "knowledges" / "idea.md"
    path.parent.mkdir(exist_ok=True)
    path.write_text(
        "---\nclass: Note\nname: Idea\n---\n\nSee [@supports A](a.md).\n- [@cites B](b.md)\n"
    )
    errors = [issue for issue in validate_knowledge(lab) if issue["rule"] == "knowledge.role"]
    assert len(errors) == 1
    assert errors[0]["severity"] == "error"
    assert "knowledges/idea.md:6" in errors[0]["detail"]
