"""Deleted knowledge product names must not import from molab.knowledge."""

from __future__ import annotations

import importlib
import importlib.util
import re
from pathlib import Path

import pytest

import molab.knowledge as knowledge

ROOT = Path(__file__).resolve().parents[2]
SRC = ROOT / "src"
TESTS = ROOT / "tests"
WORKSPACE = (SRC / "molab" / "workspace").resolve()
SELF = Path(__file__).resolve()
RESIDUAL = (TESTS / "test_workspace" / "test_no_residual_refs.py").resolve()
# arch-own-09-docs: the vocabulary guard's samples name retired tokens on purpose.
DOCS_VOCAB = (TESTS / "test_docs_vocabulary.py").resolve()

DELETED_MODULES = (
    "molab.knowledge.bundle",
    "molab.knowledge.bundle_index",
    "molab.knowledge.types",
    "molab.knowledge.hooks",
    "molab.knowledge.note_meta",
)

RETIRED_TOKENS = (
    r"\bBundle\b",
    r"\bBundleIndex\b",
    r"\bbundle_index\b",
    r"molab\.knowledge\.bundle\b",
    r"\bKnowledgeItem\b",
    r"\bKnowledgeMeta\b",
    r"\bNoteMeta\b",
    r"\bnote_meta\b",
    r"\bregister_host_markers\b",
    r"\bregister_marker_filenames\b",
    r"\bregister_concept_type\b",
    r"\bresolve_concept_type\b",
    r"@concept_type\b",
    r"\bnon_concept_subdirs\b",
    r"molab\.knowledge\.types\b",
    r"molab\.knowledge\.hooks\b",
)

SERVER_RETIRED_TOKENS = (r"\bconcept_from_dir\b", r"\bread_meta_dict\b")
KNOWLEDGE_WORKSPACE_INTERNALS = (r"\bentity_json_names\b", r"\bWORKSPACE_RUN_KIND\b")


def _py_files(root: Path) -> list[Path]:
    paths = []
    for directory, children, files in root.walk():
        children[:] = [name for name in children if name not in {"__pycache__", "dist"}]
        paths.extend(directory / name for name in files if name.endswith(".py"))
    return paths


def _hits(paths: list[Path], patterns: tuple[str, ...], *, root: Path = ROOT) -> list[str]:
    compiled = [re.compile(pattern) for pattern in patterns]
    found: list[str] = []
    for path in paths:
        text = path.read_text(encoding="utf-8")
        for pattern in compiled:
            if pattern.search(text):
                found.append(f"{path.relative_to(root)}: {pattern.pattern}")
    return found


class TestRetiredVocabulary:
    def test_deleted_modules_are_gone(self) -> None:
        for name in DELETED_MODULES:
            assert importlib.util.find_spec(name) is None, name

    def test_retired_symbols_have_zero_residue(self) -> None:
        sources = [path for path in _py_files(SRC) if not path.is_relative_to(WORKSPACE)]
        tests = [path for path in _py_files(TESTS) if path not in {SELF, RESIDUAL, DOCS_VOCAB}]
        assert _hits(sources + tests, RETIRED_TOKENS) == []

    def test_server_and_knowledge_drop_directory_readers(self) -> None:
        roots = [SRC / "molab" / "server", SRC / "molab" / "knowledge"]
        paths = [path for root in roots for path in _py_files(root)]
        assert _hits(paths, SERVER_RETIRED_TOKENS) == []

    def test_knowledge_does_not_name_workspace_internals(self) -> None:
        assert _hits(_py_files(SRC / "molab" / "knowledge"), KNOWLEDGE_WORKSPACE_INTERNALS) == []

    def test_a_planted_import_and_directory_reader_are_detected(self, tmp_path: Path) -> None:
        planted = tmp_path / "retired.py"
        planted.write_text(
            "from molab.knowledge.bundle import Bundle\nconcept_from_dir(x)\n",
            encoding="utf-8",
        )
        patterns = (r"\bBundle\b", r"molab\.knowledge\.bundle\b", r"\bconcept_from_dir\b")
        assert _hits([planted], patterns, root=tmp_path) == [
            f"retired.py: {pattern}" for pattern in patterns
        ]


class TestLegacyNames:
    def test_bundle_is_not_public(self) -> None:
        import molab.workspace as workspace

        assert "Bundle" not in knowledge.__all__
        assert not hasattr(knowledge, "Bundle")
        assert "Bundle" not in workspace.__all__
        assert not hasattr(workspace, "Bundle")

    def test_index_types_are_not_public(self) -> None:
        import molab.workspace as workspace

        for name in ("Backlink", "BundleIndex", "ConceptIndexEntry", "ConceptNotFoundError"):
            assert name not in knowledge.__all__
            assert name not in workspace.__all__
            assert not hasattr(workspace, name)

    def test_reference_concept_is_not_public(self) -> None:
        assert "ReferenceConcept" not in knowledge.__all__
        assert not hasattr(knowledge, "ReferenceConcept")

    def test_workspace_knowledge_module_is_gone(self) -> None:
        # crossref-08: the workspace shed every knowledge verb — the module that
        # used to carry them is not merely shrunken, it does not exist.
        with pytest.raises(ModuleNotFoundError):
            importlib.import_module("molab.workspace.knowledge")

    def test_workspace_knowledge_names_are_unreachable(self) -> None:
        import molab.workspace as workspace

        for name in ("HasKnowledge", "FailureAnalysis", "ProtocolNote", "Decision"):
            assert not hasattr(workspace, name)
