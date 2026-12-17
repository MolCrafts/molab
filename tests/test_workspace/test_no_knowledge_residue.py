"""``molab.workspace`` carries no knowledge vocabulary and owns no knowledge verb.

Workspace never imports knowledge and carries no knowledge vocabulary
(AGENTS.md hard invariants). The knowledge verbs moved to ``molab.knowledge``
(crossref-03..08); this pins the workspace end of that cut. Every byte of
every source file — identifiers, literals, docstrings and comments — and every
file name under ``src/molab/workspace/`` is in scope; the allowlist is empty.
"""

from __future__ import annotations

import importlib
import importlib.util
from pathlib import Path

import molab
import molab.workspace

WORKSPACE = Path(molab.__file__).resolve().parent / "workspace"

#: Modules the workspace shed. ``find_spec`` is the source of truth: a module
#: absent from disk but still importable (a stale ``.pyc``, a re-export) would
#: be a failed severance, not a green one.
SEVERED_MODULES = (
    "molab.workspace.knowledge",
    "molab.workspace.knowledge_write",
    "molab.workspace.knowledge_mount",
    "molab.workspace.harvest",
    "molab.workspace.doc_embed",
    "molab.workspace.bundle",
    "molab.workspace.copilot",
)

#: Public names the cut removed (``summarize_entity`` was a re-export outside
#: ``__all__``).
SEVERED_NAMES = (
    "PLAN_BOOK_NAME",
    "EntitySummary",
    "Finding",
    "Knowledge",
    "Observation",
    "Plan",
    "Report",
    "SourceKind",
    "SourceRef",
    "KnowledgeRef",
    "summarize_entity",
)

#: Knowledge attributes no workspace entity may answer.
SEVERED_VERBS = (
    "add_knowledge",
    "knowledge",
    "set_knowledge",
    "del_knowledge",
    "has_knowledge",
    "knowledges",
    "harvest",
)


def test_workspace_source_names_no_knowledge() -> None:
    offenders = [
        str(py.relative_to(WORKSPACE))
        for py in sorted(WORKSPACE.rglob("*.py"))
        if "__pycache__" not in py.parts
        and ("knowledge" in py.stem.lower() or "knowledge" in py.read_text("utf-8").lower())
    ]
    assert not offenders, "workspace still names knowledge:\n  " + "\n  ".join(offenders)


def test_the_knowledge_surface_is_severed() -> None:
    assert [m for m in SEVERED_MODULES if importlib.util.find_spec(m) is not None] == []
    assert [n for n in SEVERED_NAMES if hasattr(molab.workspace, n)] == []
    assert set(SEVERED_NAMES).isdisjoint(molab.workspace.__all__)
    answered = [
        f"{cls.__name__}.{verb}"
        for cls in (molab.workspace.Project, molab.workspace.Experiment, molab.workspace.Run)
        for verb in SEVERED_VERBS
        if hasattr(cls, verb)
    ]
    assert answered == []


def test_every_public_name_resolves() -> None:
    workspace = importlib.import_module("molab.workspace")

    assert workspace.__all__
    for name in workspace.__all__:
        assert getattr(workspace, name, None) is not None, name
