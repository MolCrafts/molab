"""``molab.workspace`` carries no knowledge vocabulary and owns no knowledge verb.

Workspace never imports knowledge and carries no knowledge vocabulary
(AGENTS.md hard invariants). The knowledge verbs moved to ``molab.knowledge``
(crossref-03..08); this pins the workspace end of that cut. Every byte of
every source file — identifiers, literals, docstrings and comments — and every
file name under ``src/molab/workspace/`` is in scope; the allowlist is empty.
"""

from __future__ import annotations

import importlib
from pathlib import Path

import molab

WORKSPACE = Path(molab.__file__).resolve().parent / "workspace"


def test_workspace_source_names_no_knowledge() -> None:
    offenders = [
        str(py.relative_to(WORKSPACE))
        for py in sorted(WORKSPACE.rglob("*.py"))
        if "__pycache__" not in py.parts
        and ("knowledge" in py.stem.lower() or "knowledge" in py.read_text("utf-8").lower())
    ]
    assert not offenders, "workspace still names knowledge:\n  " + "\n  ".join(offenders)


def test_every_public_name_resolves() -> None:
    workspace = importlib.import_module("molab.workspace")

    assert workspace.__all__
    for name in workspace.__all__:
        assert getattr(workspace, name, None) is not None, name
