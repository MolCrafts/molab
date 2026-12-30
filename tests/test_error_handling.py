"""A broad catch in ``src/`` never swallows an error silently (G3).

A handler of ``Exception`` / ``BaseException`` (or a bare ``except``) must do
one of: re-raise, log (a logger call or ``add_warning``), or use the bound
exception (it becomes a value the caller reports). Anything else carries a
``# broad-ok: <why>`` marker on the ``except`` line, so each exception to the
rule sits next to its reason. ``contextlib.suppress`` of a broad class is
refused outright: name the error, or write the handler.
"""

from __future__ import annotations

import ast
from collections.abc import Iterator
from pathlib import Path

SRC = Path(__file__).resolve().parents[1] / "src" / "molab"
BROAD = {"Exception", "BaseException"}
REPORTS = {"warning", "error", "exception", "info", "debug", "critical", "warn", "add_warning"}
MARKER = "broad-ok:"


def _names(node: ast.expr | None) -> set[str]:
    if node is None:
        return {"BaseException"}  # a bare ``except:``
    items = node.elts if isinstance(node, ast.Tuple) else [node]
    return {getattr(item, "id", getattr(item, "attr", "")) for item in items}


def _handles(handler: ast.ExceptHandler) -> bool:
    for node in ast.walk(handler):
        if isinstance(node, ast.Raise):
            return True
        if isinstance(node, ast.Call):
            func = node.func
            name = func.attr if isinstance(func, ast.Attribute) else getattr(func, "id", "")
            if name in REPORTS:
                return True
        if handler.name and isinstance(node, ast.Name) and node.id == handler.name:
            return True
    return False


def _violations(path: Path, root: Path = SRC.parent) -> Iterator[str]:
    lines = path.read_text(encoding="utf-8").splitlines()
    where = path.relative_to(root)
    for node in ast.walk(ast.parse("\n".join(lines), filename=str(path))):
        if (
            isinstance(node, ast.ExceptHandler)
            and _names(node.type) & BROAD
            and MARKER not in lines[node.lineno - 1]
            and not _handles(node)
        ):
            yield f"{where}:{node.lineno} swallows a broad exception"
        if isinstance(node, ast.Call):
            func = node.func
            name = func.attr if isinstance(func, ast.Attribute) else getattr(func, "id", "")
            if name == "suppress" and any(_names(arg) & BROAD for arg in node.args):
                yield f"{where}:{node.lineno} suppresses a broad exception"


def test_no_broad_exception_is_swallowed() -> None:
    found = [v for path in sorted(SRC.rglob("*.py")) for v in _violations(path)]
    assert found == []


def test_the_rule_sees_a_silent_handler(tmp_path: Path) -> None:
    module = tmp_path / "m.py"
    module.write_text(
        "try:\n    x()\nexcept Exception:\n    pass\n"
        "try:\n    x()\nexcept Exception:  # broad-ok: reason\n    pass\n"
        "import contextlib\nwith contextlib.suppress(Exception):\n    x()\n",
        encoding="utf-8",
    )
    found = list(_violations(module, tmp_path))
    assert [v.split(" ", 1)[1] for v in found] == [
        "swallows a broad exception",
        "suppresses a broad exception",
    ]
