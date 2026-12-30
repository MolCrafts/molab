"""``.molab/`` holds only what molab can rebuild or its own running state.

The format spec's rule: deleting every ``.molab/`` changes no experiment fact.
``molab.workspace.machine.MACHINE_ENTRIES`` is the closed list of what may
live there, and the rule is held four ways, each pinned here:

* a write path for an undeclared name is refused (``machine_path``,
  ``lock_path``);
* only the modules listed below name the directory at all, so no code
  composes a ``.molab`` path behind the declaration's back;
* ``molab check tree`` reports an undeclared entry (``machine.undeclared``);
* a workspace whose every ``.molab/`` is deleted answers every question the
  same way, and runs again.

A person's decision about a workspace (its knowledge sources, the projects
they approved for publication) lives in the user directory under the
workspace's id instead.
"""

from __future__ import annotations

import ast
import re
import shutil
from pathlib import Path

import pytest

import molab.paths
from molab import Workflow
from molab.knowledge.sources import KnowledgeScope, KnowledgeSourceStore, WikiSource
from molab.services.workspace_check import check_workspace, snapshot, write_baseline
from molab.workspace import Workspace
from molab.workspace.catalog import refresh_catalog
from molab.workspace.fs_local import LocalFS
from molab.workspace.machine import (
    MACHINE_ENTRIES,
    UndeclaredMachineEntryError,
    lock_path,
    machine_entry,
    machine_path,
)

ROOT = Path(__file__).resolve().parents[2]
SRC = ROOT / "src" / "molab"

#: The modules that may name ``.molab`` at all, and why. Each one *recognizes*
#: the directory (to skip, exclude, refuse or describe it); only ``machine``
#: composes a path into it.
NAMES_THE_DIRECTORY: dict[str, str] = {
    "workspace/naming.py": "defines MOLAB_DIR",
    "workspace/machine.py": "composes every path into .molab/, from the declaration",
    "workspace/layout_names.py": "declares .molab/ a legal name at every level",
    "workspace/env_clean.py": "never walks into it",
    "services/path_check.py": "refuses a write into it",
    "services/workspace_check.py": "reports an undeclared entry in it",
    "services/level_guide.py": "tells an agent never to write into it",
    "services/ro_crate.py": "leaves it out of an export",
    "plugins/submit_molq/staging.py": "never stages it to another host",
    "cli/target_exec.py": "prefixes the name of a remote scratch project root",
    "paths.py": "the user directory, ~/.molcrafts/.molab, a different place",
}


def _names_the_directory(path: Path) -> bool:
    source = path.read_text(encoding="utf-8")
    if "MOLAB_DIR" not in source and ".molab" not in source:
        return False
    for node in ast.walk(ast.parse(source)):
        if isinstance(node, ast.Name) and node.id == "MOLAB_DIR":
            return True
        if isinstance(node, ast.Constant) and node.value in {".molab", ".molab/"}:
            return True
    return False


@pytest.fixture
def lab(tmp_path: Path) -> Workspace:
    """A workspace that has done everything that writes into a ``.molab/``."""
    ws = Workspace(tmp_path / "lab", name="Lab")
    ws.materialize()
    project = ws.add_project("p")
    experiment = project.add_experiment("e")
    source = tmp_path / "data.csv"
    source.write_text("a,b\n1,2\n")
    asset = project.import_asset("data", source)
    source.write_text("a,b\n3,4\n")
    project.assets.replace_bytes(asset.id, source)

    wf = Workflow(name="square")

    @wf.task
    def square() -> int:
        return 7 * 7

    run = experiment.add_run(params={"t": 1})
    run.execute(wf)
    refresh_catalog(ws.fs, str(ws.resolve()))
    snapshot(ws, "session")
    write_baseline(ws)
    KnowledgeSourceStore(ws.resolve()).add(
        WikiSource(name="lab-wiki", root="/wiki"), scope=KnowledgeScope.WORKSPACE
    )
    return ws


def _machine_dirs(root: Path) -> list[Path]:
    return sorted(path for path in root.rglob(".molab") if path.is_dir())


def _facts(ws: Workspace) -> dict[str, object]:
    """Every answer a person or the UI asks of the tree."""
    facts: dict[str, object] = {"check": sorted(error_key(v) for v in check_workspace(ws).errors)}
    for project in ws.list_projects():
        facts[project.id] = sorted((a.id, a.content.digest) for a in project.assets.list())
        for experiment in project.list_experiments():
            for run in experiment.list_runs():
                facts[run.id] = (
                    run.status_label,
                    [(e.id, e.status, e.sealed_at) for e in run.executions],
                    run.get_result("square", execution_id=run.executions[-1].id),
                )
    facts["catalog"] = refresh_catalog(ws.fs, str(ws.resolve())).model_dump()
    facts["sources"] = [(s.name, scope) for s, scope in KnowledgeSourceStore(ws.resolve()).list()]
    return facts


def error_key(violation: object) -> tuple[str, str]:
    return (violation.rule, violation.path)  # type: ignore[attr-defined]


class TestTheDeclaration:
    @pytest.mark.parametrize("name", ["knowledge.json", "a/b", "..", ""])
    def test_an_undeclared_name_gets_no_path(self, tmp_path: Path, name: str) -> None:
        with pytest.raises(UndeclaredMachineEntryError):
            machine_path(tmp_path, name)
        with pytest.raises(UndeclaredMachineEntryError):
            lock_path(LocalFS(), tmp_path, name)

    def test_every_entry_is_rebuildable_or_operational(self) -> None:
        assert {entry.kind for entry in MACHINE_ENTRIES} <= {"rebuildable", "operational"}
        assert all(entry.holds and entry.if_deleted for entry in MACHINE_ENTRIES)

    def test_only_the_listed_modules_name_the_directory(self) -> None:
        naming = {
            path.relative_to(SRC).as_posix()
            for path in SRC.rglob("*.py")
            if "__pycache__" not in path.parts and _names_the_directory(path)
        }
        assert naming == set(NAMES_THE_DIRECTORY)

    def test_the_format_reference_lists_exactly_the_declaration(self) -> None:
        text = (ROOT / "docs" / "en" / "reference" / "workspace-format.md").read_text()
        table = text.split("## `.molab/`", 1)[1].split("\n#", 1)[0]
        rows = re.findall(r"^\| `([^`]+)` \|", table, flags=re.MULTILINE)
        assert sorted(rows) == sorted(entry.pattern for entry in MACHINE_ENTRIES)


class TestWhatMolabWrites:
    def test_every_entry_molab_writes_is_declared_at_its_level(self, lab: Workspace) -> None:
        root = Path(str(lab.root))
        kinds = {"": "workspace", "p": "project", "e": "experiment"}
        for directory in _machine_dirs(root):
            level = directory.parent
            kind = kinds.get(level.name if level != root else "", "run")
            for entry in directory.iterdir():
                declared = machine_entry(entry.name)
                assert declared is not None, entry
                assert kind in declared.levels, (kind, entry)

    def test_a_persons_decisions_live_in_the_user_directory(self, lab: Workspace) -> None:
        root = Path(str(lab.root))
        assert not list(root.rglob("knowledge.json"))
        state = molab.paths.workspace_state_dir(lab.id)
        assert (state / "knowledge.json").is_file()

    def test_the_tree_with_every_machine_entry_is_legal(self, lab: Workspace) -> None:
        errors = check_workspace(lab).errors
        assert not errors, errors

    def test_check_tree_reports_an_undeclared_entry(self, lab: Workspace) -> None:
        root = Path(str(lab.root))
        (root / ".molab" / "knowledge.json").write_text("{}")
        (root / "projects" / "p" / ".molab" / "cache").mkdir()

        found = {(v.rule, v.path) for v in check_workspace(lab).errors}

        assert ("machine.undeclared", ".molab/knowledge.json") in found
        assert ("machine.undeclared", "projects/p/.molab/cache") in found


class TestDeletingMachineState:
    def test_deleting_every_machine_dir_changes_no_fact(self, lab: Workspace) -> None:
        root = Path(str(lab.root))
        before = _facts(lab)
        dirs = _machine_dirs(root)
        assert len(dirs) >= 4

        for directory in dirs:
            shutil.rmtree(directory)

        assert _facts(Workspace.load(root)) == before

    def test_a_run_executes_again_after_its_machine_dir_is_gone(self, lab: Workspace) -> None:
        root = Path(str(lab.root))
        for directory in _machine_dirs(root):
            shutil.rmtree(directory)
        run = Workspace.load(root).get_project("p").get_experiment("e").list_runs()[0]

        wf = Workflow(name="square")

        @wf.task
        def square() -> int:
            return 7 * 7

        run.execute(wf, rerun=True)

        assert run.status_label == "succeeded"
        assert len(run.executions) == 2
