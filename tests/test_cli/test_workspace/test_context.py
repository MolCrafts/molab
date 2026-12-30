"""``molab workspace context`` consumes the services knowledge projection.

knowledge-crossref-07: the CLI defines no projection of its own — it hands the
complete ``WorkspaceContext`` from ``molab.services.knowledge_context`` to
``_render``, so the printed rows stay what the server's ``GET /context``
reports. Goldens are the **file form** (D17): a Note lands as
``knowledges/<name>.md``, never a directory holding ``note.json``.
"""

from __future__ import annotations

import inspect
from pathlib import Path

from typer.testing import CliRunner

from molab.cli import app
from molab.cli.workspace import context as context_cmd
from molab.knowledge import Note
from molab.knowledge.write import write_knowledge
from molab.workspace import Workspace


def _with_note(tmp_path: Path, name: str, text: str) -> Workspace:
    ws = Workspace(tmp_path / "ws", name="lab")
    ws.materialize()
    experiment = ws.add_project("p").add_experiment("e")
    write_knowledge(experiment, name=name, of=Note, created_by="cli", text=text)
    return ws


class TestContextConsumesProjection:
    def test_reads_the_services_projection(self) -> None:
        src = inspect.getsource(context_cmd)
        assert "context_with_knowledge" in src
        assert "molab.services.knowledge_context" in src

    def test_defines_no_second_projection(self) -> None:
        src = inspect.getsource(context_cmd)
        assert "project_knowledge" not in src
        assert "model_copy" not in src


class TestContextRendersKnowledgeRows:
    """The projected rows themselves are owned by
    ``tests/test_services/test_knowledge_context.py``."""

    def test_prints_the_knowledge_count(self, tmp_path: Path) -> None:
        ws = _with_note(tmp_path, "cooling-rate", "# Cooling rate\n\nQuenched at 100 K/ps.\n")

        result = CliRunner().invoke(app, ["workspace", "context", "--workspace", str(ws.root)])

        assert result.exit_code == 0, result.output
        assert "knowledge:   2" in result.stdout
