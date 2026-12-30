"""Public surface of ``molab.knowledge`` after the knowledge/workspace flip.

A public name is defined **in** ``molab.knowledge``: no name is handed over from
``molab.workspace``. Retired product names and ``ConceptNotFoundError`` are that layer's own internal
parts, not ``__all__``. The names a caller is allowed to import are pinned below
(see :class:`TestPublicAll` and :class:`TestPublicImports`).
"""

from __future__ import annotations

import importlib
import inspect
from pathlib import Path

import pytest

import molab.knowledge as knowledge
from molab.knowledge import Knowledge, Note
from molab.workspace import Workspace

#: ``module path`` → the attribute a caller imports from it.
PUBLIC_IMPORTS: tuple[tuple[str, str], ...] = (
    ("molab.knowledge.sources", "KnowledgeSourceStore"),
    ("molab.knowledge.sources", "SourceNotFoundError"),
    ("molab.knowledge", "Knowledge"),
    ("molab.knowledge.errors", "KnowledgeNotFoundError"),
)

#: The whole exported surface, pinned — so a name added by 01-03 is not handed
#: out silently (a subset assertion would miss it).
PINNED_ALL: frozenset[str] = frozenset(
    {
        "Decision",
        "Edge",
        "EdgeRole",
        "Finding",
        "GeneratedPart",
        "GeneratedParts",
        "Goal",
        "Knowledge",
        "KnowledgeNotFoundError",
        "KnowledgeScope",
        "KnowledgeSourceStore",
        "Literature",
        "Note",
        "Observation",
        "Hypothesis",
        "Plan",
        "LiteratureFields",
        "Manuscript",
        "Milestone",
        "Report",
        "Roadmap",
        "SearchHit",
        "SearchResult",
        "SourceKind",
        "SourceNotFoundError",
        "SourceRef",
        "SourcedHit",
        "Todo",
        "WikiSource",
    }
)


@pytest.fixture
def wiki(tmp_path: Path) -> Path:
    """A one-note workspace: ``knowledges/tg-cooling.md`` under ``wiki/``."""
    root = tmp_path / "wiki"
    workspace = Workspace(root, name="wiki")
    workspace.materialize()
    Note(workspace, "tg-cooling").write("# Cooling rate\n\nQuench at 10 K/ns to reach Tg.\n")
    return root


class TestPublicImports:
    @pytest.mark.parametrize(("module", "name"), PUBLIC_IMPORTS)
    def test_the_name_resolves_at_the_path_a_caller_spells(self, module: str, name: str) -> None:
        # An alias counts: callers import by path, so a rename must leave one.
        assert hasattr(importlib.import_module(module), name)

    def test_not_found_is_a_lookup_error(self) -> None:
        # The server maps LookupError to 404. A bare Exception here turns every
        # "no such document" into a 500 for every consumer at once.
        from molab.knowledge.errors import KnowledgeNotFoundError

        assert issubclass(KnowledgeNotFoundError, LookupError)


class TestTheSearchHitFields:
    def test_every_field_a_search_hit_carries_is_present(self, wiki: Path) -> None:
        [hit] = Knowledge(wiki).search("cooling").hits

        assert hit.entry.path == "knowledges/tg-cooling.md"
        assert hit.entry.title == "Cooling rate"
        assert hit.entry.cls == "Note"
        assert isinstance(hit.entry.tags, tuple)
        assert hit.score > 0
        assert hit.snippet  # the reason the model was given this hit


class TestTheInformationARefMustYield:
    """What a caller needs off a resolved document, however it comes to be spelled.

    The accessors are named once, here. The refactor replaces these seven method
    calls with attribute reads on an eager value; when it does, this is the only
    test that should need touching, and the assertions below — the *information* —
    must all still hold.
    """

    def test_a_resolved_document_yields_what_the_read_tool_reports(self, wiki: Path) -> None:
        doc = Note(wiki, "tg-cooling")

        title = doc.frontmatter().get("title") or doc.name  # → doc.title
        type_ = type(doc).__name__  # → doc.cls
        tags = doc.tags()  # → doc.tags
        body = doc.read()
        edges = doc.links()  # → doc.edges
        openable = doc.path  # → doc.origin.body_path

        assert title == "tg-cooling"
        assert type_ == "Note"
        assert tuple(tags) == ()
        assert "Quench at 10 K/ns" in body
        assert edges == []
        assert openable.is_file(), "the path handed to the model must be openable"


class TestPublicAll:
    """``molab.knowledge.__all__`` is the Knowledge handle plus the document classes."""

    def test_the_whole_all_set_is_pinned(self) -> None:
        # Equality, not a subset: a name added or an internal (``Concept``,
        # ``ConceptNotFoundError``, ``Backlink`` ...) leaked both fail here.
        assert set(knowledge.__all__) == PINNED_ALL

    def test_every_public_name_is_knowledge_defined(self) -> None:
        """No public name is handed over from ``molab.workspace``.

        Only *defined* exports are checked: a typing alias (``EdgeRole`` /
        ``SourceKind``) owns no defining module of its own — it renders as
        ``typing``.
        """
        for name in knowledge.__all__:
            obj = getattr(knowledge, name)
            if not (inspect.isclass(obj) or inspect.isfunction(obj)):
                continue
            module = getattr(obj, "__module__", "")
            assert module.startswith("molab.knowledge"), f"{name} is defined in {module!r}"
