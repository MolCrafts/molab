"""Layer-0 primitives import nothing from molab and only their declared dependencies.

``molab.ids`` / ``molab.atomicio`` / ``molab.htmldoc`` / ``molab.texdoc`` sit
below every layer (okf-01-01) so ``molab.knowledge`` and ``molab.workspace`` can
both cite them. Asserted on the module's own AST: a runtime ``sys.modules``
probe is confounded by the eager ``molab/__init__.py``.
"""

from __future__ import annotations

import ast
import sys
from pathlib import Path

import pytest

SRC = Path(__file__).resolve().parents[1] / "src" / "molab"
STDLIB = frozenset(sys.stdlib_module_names)


@pytest.mark.parametrize(
    ("module", "third_party"),
    [("ids", set()), ("atomicio", {"mollog"}), ("htmldoc", set()), ("texdoc", set())],
)
def test_a_primitive_imports_only_stdlib_and_its_declared_deps(
    module: str, third_party: set[str]
) -> None:
    roots: set[str] = set()
    for node in ast.walk(ast.parse((SRC / f"{module}.py").read_text(encoding="utf-8"))):
        if isinstance(node, ast.Import):
            roots.update(alias.name.split(".")[0] for alias in node.names)
        elif isinstance(node, ast.ImportFrom) and node.module and node.level == 0:
            roots.add(node.module.split(".")[0])
    assert roots - STDLIB <= third_party, f"molab.{module} imports {roots - STDLIB - third_party}"
