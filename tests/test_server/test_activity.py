"""A live attempt's Last activity: its newest task event or metric record.

The run page takes it from the journal and the metrics; the experiment and
project pages take it from the attempt row, so both must say the same.
"""

from __future__ import annotations

import json

from molab.server.activity import METRICS_TAIL_BYTES, last_activity
from molab.server.schemas.responses import RunResponse
from molab.server.schemas.workspace_runs import WorkspaceRunRow
from molab.workspace import Workspace


def _record(step: int, wall: str) -> str:
    return json.dumps({"t": "scalar", "k": "train/loss", "s": step, "w": wall, "v": 1.0}) + "\n"


def _run(tmp_path):
    workspace = Workspace(tmp_path / "ws")
    workspace.materialize()
    return workspace.add_project("p").add_experiment("e").add_run(params={"x": 1})


def test_the_newest_metric_record_is_the_last_activity(tmp_path) -> None:
    run = _run(tmp_path)
    with run.start() as ctx:
        metrics = ctx.execution_dir / "metrics.mlp.jsonl"
        metrics.write_text(_record(1, "2026-03-01T12:00:00Z") + _record(2, "2026-03-01T12:07:30Z"))
        record = next(rec for rec in run.executions if rec.id == ctx.id)
        assert last_activity(run, record) == "2026-03-01T12:07:30+00:00"

        # Both row shapes carry it.
        row = WorkspaceRunRow.from_run(run, project_name="p", experiment_name="e")
        assert row.executions[-1].lastActivityAt == "2026-03-01T12:07:30+00:00"
        assert RunResponse.from_model(run).executions[-1].lastActivityAt == (
            "2026-03-01T12:07:30+00:00"
        )


def test_a_later_task_event_wins_over_the_metrics(tmp_path) -> None:
    run = _run(tmp_path)
    with run.start() as ctx:
        (ctx.execution_dir / "metrics.mlp.jsonl").write_text(_record(1, "2026-03-01T12:00:00Z"))
        (ctx.execution_dir / "workflow.json").write_text(
            json.dumps(
                {
                    "task_configs": [
                        {"id": "a", "started_at": "2026-03-01T11:00:00Z"},
                        {
                            "id": "b",
                            "started_at": "2026-03-01T12:01:00Z",
                            "finished_at": "2026-03-01T12:09:00Z",
                        },
                    ]
                }
            )
        )
        record = next(rec for rec in run.executions if rec.id == ctx.id)
        assert last_activity(run, record) == "2026-03-01T12:09:00+00:00"


def test_only_the_tail_of_a_long_metrics_file_is_read(tmp_path) -> None:
    run = _run(tmp_path)
    with run.start() as ctx:
        early = _record(0, "2026-03-01T10:00:00Z") * (METRICS_TAIL_BYTES // 40)
        (ctx.execution_dir / "metrics.mlp.jsonl").write_text(
            early + _record(9, "2026-03-01T13:00:00Z")
        )
        record = next(rec for rec in run.executions if rec.id == ctx.id)
        assert last_activity(run, record) == "2026-03-01T13:00:00+00:00"


def test_a_live_attempt_that_wrote_nothing_and_a_sealed_one_have_none(tmp_path) -> None:
    run = _run(tmp_path)
    with run.start() as ctx:
        live = next(rec for rec in run.executions if rec.id == ctx.id)
        assert last_activity(run, live) is None
        (ctx.execution_dir / "metrics.mlp.jsonl").write_text(_record(1, "2026-03-01T12:00:00Z"))
    sealed = next(rec for rec in run.executions if rec.id == ctx.id)
    assert last_activity(run, sealed) is None
