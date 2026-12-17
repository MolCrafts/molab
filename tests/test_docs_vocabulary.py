"""Retired documentation vocabulary must not return to the docs or to src prose.

The symbol-level guards own the retired identifiers. This file owns the prose
that describes those identifiers as if they were still the design.
"""

from __future__ import annotations

import re
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parents[1]
SRC = ROOT / "src" / "molab"

ROOTS: dict[str, Path] = {
    "docs/en": ROOT / "docs" / "en",
    "docs/zh": ROOT / "docs" / "zh",
    "AGENTS.md": ROOT / "AGENTS.md",
    ".agents/skills": ROOT / ".agents" / "skills",
}

RETIRED: dict[str, re.Pattern[str]] = {
    "assets-manifest": re.compile(
        r"assets\.json|AssetManifest|assets\.scan|\bscan_assets\b|DataAssetLibrary|\bAssetsView\b"
    ),
    "bundle": re.compile(r"\bBundle(Index)?\b|\bbundle_index\b"),
    "workflow-snapshot": re.compile(r"workflow_snapshot|WorkflowSnapshotRef"),
    "fresh-marker": re.compile(
        r"fresh\.json|make_execution_id|request_fresh_execution|fresh_requested"
    ),
    "workflow-source-string": re.compile(
        r"(Experiment|ExperimentMetadata|experiment|metadata)\.workflow_source"
        r'|"workflow_source"\s*:|\bworkflow_type\b|\bworkflowType\b'
    ),
    "knowledge-dir-head": re.compile(
        r"knowledges/<[^>]+>/|\b(note|literature|report|finding|observation|plan)\.json\b"
        r"|(?=.*\bknowledges/)(?=.*(?<![\w-])index\.md)"
    ),
    "run-path-id": re.compile(r"run-<|runs/run-|exec-<"),
    "reference-store": re.compile(r"ReferenceStore"),
    "retry-mode": re.compile(r"ExecutionMode\.RETRY|\bRETRY\b|\bretry mode\b|mode=[\"']retry"),
    "five-modes": re.compile(r"\bfive (execution )?modes\b", re.IGNORECASE),
    "resume-reopens": re.compile(
        r"resum\w*[^.\n]{0,40}reopen|reopen\w*[^.\n]{0,40}(execution|attempt)",
        re.IGNORECASE,
    ),
    "recoverer-seam": re.compile(
        r"set_workflow_recoverer|get_workflow_recoverer|\bWorkflowRecoverer\b|PlanWorkflowRecoverer"
    ),
    # G13: the heartbeat file, the derived index block and its commands, the
    # central lock/run directories, and the former user directory.
    "alive-file": re.compile(r"`alive`|``alive``|\balive (file|heartbeat)\b|executions/\*/alive"),
    "index-block": re.compile(
        r"`index:`|index\.children|index\.executions|index\.knowledges"
        r"|molab workspace index\b|\bindex sync\b|layout\.guide_stale"
    ),
    "central-machine-dir": re.compile(r"\.molab/runs/|\.molab/locks\b"),
    "former-user-dir": re.compile(r"~/\.molab\b"),
    "path-keyed-cache": re.compile(
        # The retired shape is a workspace-wide cache keyed by run path; a run's
        # own ``<run>/.molab/cache/`` (G13) moves with the run and is not it.
        r'run_dir/cache|run_dir / "cache"|(?<!<run>/)\.molab/cache\b|ws\.cache|CacheFolder'
    ),
    "concept-registry": re.compile(
        r"@concept_type|\bregister_concept_type\b|\bresolve_concept_type\b|\bconcept_type_of\b"
        r"|(?i:concept[- ]type registry)"
    ),
    "workflow-identity": re.compile(
        r"\bworkflow_id\b|WorkflowVersion|TaskTopologyEntry|_stable_workflow_id"
    ),
    "journal-legacy": re.compile(
        r"read_node_outputs|seed_from_execution|last_resumable_execution_id"
        r"|filter_resume_seeds|execution_results"
    ),
    "run-exec-fields": re.compile(
        r"ErrorInfo|error\.txt|update_provenance|snapshot_sources|delete_execution"
    ),
    "knowledge-shapes": re.compile(r"KnowledgeItem|KnowledgeMeta|NoteMeta|note_meta"),
}

# Exact literal removed before the named pattern runs. (span, reason)
ALLOWED_SPANS: dict[str, tuple[str, str]] = {
    "workflow-snapshot": (
        '"workflow_snapshot": None',
        "frozen hash key of compute_run_definition_hash (arch-own-04e, D45)",
    ),
    "run-exec-fields": (
        "`ErrorInfo` (removed; read `Execution.error`)",
        "D82 Removed API list entry",
    ),
}

SRC_RETIRED: dict[str, re.Pattern[str]] = {
    "run-path-id": re.compile(r"runs/run-|run-<"),
    "path-keyed-cache": re.compile(r'run_dir / "cache"|run_dir/cache|(?<!<run>/)\.molab/cache/'),
    "children-index": re.compile(r"children[- ]index"),
    "agent-store": re.compile(r"molab\.agent\.mcp\.store"),
    "resume-reopens": re.compile(
        r"resum\w*[^.\n]{0,40}reopen|reopen\w*[^.\n]{0,40}(execution|attempt)",
        re.IGNORECASE,
    ),
    "content-addressed-workdir": re.compile(r"content-addressed (scratch|workdir)"),
    "knowledge-dir-head": re.compile(r"knowledges/<[^>]+>/"),
    "five-modes": re.compile(r"\bfive (execution )?modes\b", re.IGNORECASE),
}


def _scrub(line: str, key: str) -> str:
    span = ALLOWED_SPANS.get(key)
    if span is not None:
        line = line.replace(span[0], "")
    return line


def _doc_keys(line: str) -> list[str]:
    return [key for key, pattern in RETIRED.items() if pattern.search(_scrub(line, key))]


def _src_keys(line: str) -> list[str]:
    return [key for key, pattern in SRC_RETIRED.items() if pattern.search(line)]


def _rel(path: Path) -> str:
    return path.resolve().relative_to(ROOT.resolve()).as_posix()


def _require_roots(roots: dict[str, Path]) -> None:
    missing = [label for label, path in roots.items() if not path.exists()]
    if missing:
        raise AssertionError(f"missing documentation root: {', '.join(missing)}")


def _doc_files() -> list[Path]:
    _require_roots(ROOTS)
    seen: set[Path] = set()
    files: list[Path] = []
    for root in ROOTS.values():
        candidates = (
            [root] if root.is_file() else [path for path in root.rglob("*") if path.is_file()]
        )
        for path in candidates:
            if path.suffix != ".md" and path.name != "AGENTS.md":
                continue
            real = path.resolve()
            if real in seen:
                continue
            seen.add(real)
            files.append(real)
    return files


def _doc_offenders() -> list[str]:
    offenders: list[str] = []
    for path in _doc_files():
        for number, line in enumerate(path.read_text(encoding="utf-8").splitlines(), start=1):
            for key in _doc_keys(line):
                offenders.append(f"{_rel(path)}:{number}: {key}")
    return offenders


def _src_offenders() -> list[str]:
    offenders: list[str] = []
    for path in SRC.rglob("*.py"):
        if "__pycache__" in path.parts:
            continue
        rel = path.relative_to(SRC).as_posix()
        for number, line in enumerate(path.read_text(encoding="utf-8").splitlines(), start=1):
            offenders.extend(f"{rel}:{number}: {key}" for key in _src_keys(line))
    return offenders


class TestVocabularyDetectors:
    @pytest.mark.parametrize(
        ("line", "key"),
        [
            ("per-scope `assets.json` manifest", "assets-manifest"),
            ("`Bundle.walk`", "bundle"),
            ("`RunMetadata.workflow_snapshot` is a read-only legacy field", "workflow-snapshot"),
            ("`executions/<id>/fresh.json`", "fresh-marker"),
            ('"workflow_source": "train.py"', "workflow-source-string"),
            ("`knowledges/<id>/` + `note.json` + `index.md`", "knowledge-dir-head"),
            ("runs/run-<id>/", "run-path-id"),
            ("`ReferenceStore`", "reference-store"),
            ("`RETRY` after a failure", "retry-mode"),
            ("five execution modes", "five-modes"),
            ("`--resume` reopens the existing execution", "resume-reopens"),
            ("`set_workflow_recoverer`", "recoverer-seam"),
            ("cache at `run_dir/cache`", "path-keyed-cache"),
            ("`@concept_type`", "concept-registry"),
            ("`workflow_id` (topology hash)", "workflow-identity"),
            ("`read_node_outputs`", "journal-legacy"),
            ("`error.txt`", "run-exec-fields"),
            ("`KnowledgeItem`", "knowledge-shapes"),
        ],
    )
    def test_positive_sample_hits_its_key(self, line: str, key: str) -> None:
        assert key in _doc_keys(line)

    @pytest.mark.parametrize(
        "line",
        [
            "Bundled SPA preview",
            "RETRYABLE_STATUSES",
            "[Guide](../guide/index.md)",
            "knowledges/tg-index.md",
            "reduces the greens into a single `workflow_source` / `test_source`",
            "<scope>/assets/<dir>/asset.json",
            "reopen the workspace explorer",
            "target_workflow_id",
            '`"workflow_snapshot": None`',
            "`ErrorInfo` (removed; read `Execution.error`)",
            "`<run>/.molab/cache/`",
            '`search(q, concept_type="Finding")`',
            "four execution modes",
        ],
    )
    def test_negative_sample_hits_nothing(self, line: str) -> None:
        assert _doc_keys(line) == []

    @pytest.mark.parametrize(
        ("line", "key"),
        [
            ("content-addressed workdir", "content-addressed-workdir"),
            ("children-index", "children-index"),
            ("molab.agent.mcp.store", "agent-store"),
            ("runs/run-001", "run-path-id"),
            ('cache at run_dir / "cache"', "path-keyed-cache"),
            ("knowledges/<id>/note.md", "knowledge-dir-head"),
            ("five execution modes", "five-modes"),
            ("--resume reopens the existing execution", "resume-reopens"),
        ],
    )
    def test_source_positive_sample(self, line: str, key: str) -> None:
        assert key in _src_keys(line)

    def test_source_negative_samples(self) -> None:
        assert _src_keys("`.molab/runs/<run-id>/cache/`") == []
        assert _src_keys("`<run>/.molab/cache/`") == []
        assert _src_keys("knowledges/tg-index.md") == []
        assert _src_keys("four execution modes") == []
        assert _src_keys("reopen the workspace explorer") == []


class TestDocsVocabulary:
    def test_docs_have_no_retired_vocabulary(self) -> None:
        assert _doc_offenders() == []

    def test_source_prose_has_no_retired_vocabulary(self) -> None:
        assert _src_offenders() == []
