"""The run record (``index.md`` frontmatter) holds only a run's logical definition.

Attempt status, ownership, time, and error live on the Execution record.
Heartbeat is the per-Execution ``alive`` mtime — not ``heartbeat_at`` /
``labels``. ``ops/`` and ``_ops/`` are not written.
"""

from __future__ import annotations

import ast
import json
from pathlib import Path

import pytest

from molab.workspace.domain import ExecutionStatus
from molab.workspace.models import RunMetadata
from tests.support.records import read_record


def _read_run_json(run) -> dict:
    return read_record(run.run_dir)


def _ops_dirs(run) -> tuple[Path, Path]:
    root = Path(str(run.run_dir))
    return root / "ops", root / "_ops"


_PROVENANCE_FIELDS = frozenset(
    {
        "script",
        "source_snapshot",
        "submit_cwd",
        "profile",
        "config",
        "config_hash",
        "executor_info",
    }
)

_EXECUTION_ERA_FIELDS = frozenset(
    {"status", "owner_pid", "owner_host", "started_at", "finished_at", "error"}
)


def _execution_era_metadata_reads(source: str) -> list[str]:
    """``x.metadata.<era>`` and ``getattr(x.metadata, "<era>", ...)`` in *source*."""
    hits: list[str] = []
    for node in ast.walk(ast.parse(source)):
        if (
            isinstance(node, ast.Attribute)
            and node.attr in _EXECUTION_ERA_FIELDS
            and isinstance(node.value, ast.Attribute)
            and node.value.attr == "metadata"
        ):
            hits.append(f"{node.lineno}:{node.attr}")
        elif (
            isinstance(node, ast.Call)
            and isinstance(node.func, ast.Name)
            and node.func.id == "getattr"
            and len(node.args) >= 2
            and isinstance(node.args[0], ast.Attribute)
            and node.args[0].attr == "metadata"
            and isinstance(node.args[1], ast.Constant)
            and node.args[1].value in _EXECUTION_ERA_FIELDS
        ):
            hits.append(f"{node.lineno}:{node.args[1].value}")
    return hits


class TestRunMetadata:
    def test_another_records_keys_are_not_fields_and_are_refused(self) -> None:
        """Attempt state and provenance live on ``execution.json``; a run
        record that carries them (an older molab wrote it) does not load."""
        from pydantic import ValidationError

        owned_elsewhere = _EXECUTION_ERA_FIELDS | _PROVENANCE_FIELDS | {"heartbeat_at", "labels"}
        assert owned_elsewhere.isdisjoint(RunMetadata.model_fields)
        with pytest.raises(ValidationError, match="status"):
            RunMetadata.model_validate(
                {"id": "r", "definition_hash": "h", "experiment_revision_id": "rev", "status": 1}
            )

    def test_no_reader_of_execution_era_fields(self) -> None:
        assert _execution_era_metadata_reads("run.metadata.error")
        assert _execution_era_metadata_reads('getattr(run.metadata, "status", None)')
        assert _execution_era_metadata_reads("rec.finished_at") == []
        assert _execution_era_metadata_reads("run.metadata.parameters") == []

        src = Path(__file__).resolve().parents[2] / "src" / "molab"
        scanned = sorted(path for path in src.rglob("*.py") if "__pycache__" not in path.parts)
        assert scanned
        offenders = [
            f"{path.relative_to(src.parents[1])}:{hit}"
            for path in scanned
            if "metadata" in (text := path.read_text(encoding="utf-8"))
            for hit in _execution_era_metadata_reads(text)
        ]
        assert offenders == []

    def test_every_terminal_transition_writes_execution_json_not_the_run_record(self, run) -> None:
        hot = {"status", "owner_pid", "owner_host", "finished_at", "error"}
        with run.start() as ctx:
            assert hot.isdisjoint(_read_run_json(run))
            exec_json = json.loads((Path(str(ctx.execution_dir)) / "execution.json").read_text())
            assert exec_json["status"] == "running"
        cancelled = run.experiment.add_run(params={"lr": 2e-4})
        with cancelled.start() as ctx:
            cancelled.cancel(ctx.id)
        failed = run.experiment.add_run(params={"lr": 3e-4})
        with pytest.raises(RuntimeError), failed.start():
            raise RuntimeError("boom")

        for each, status in (
            (run, ExecutionStatus.SUCCEEDED),
            (cancelled, ExecutionStatus.CANCELLED),
            (failed, ExecutionStatus.FAILED),
        ):
            assert hot.isdisjoint(_read_run_json(each)), status
            assert not any(path.exists() for path in _ops_dirs(each)), status
            assert each.executions[-1].status is status
