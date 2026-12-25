"""Each attempt's scalar metrics, summarized into the catalog (G15, D1-D3)."""

from __future__ import annotations

from pathlib import Path

from molab.fs import LocalFS
from molab.workspace import Workspace
from molab.workspace.catalog import AttemptRow, RunRow, refresh_catalog
from molab.workspace.metric_summary import MetricSummary, fold

FS = LocalFS()


def _scalar(key: str, value: float, step: int | None = None) -> dict:
    record: dict = {"t": "scalar", "k": key, "v": value}
    if step is not None:
        record["s"] = step
    return record


class TestFold:
    def test_last_is_the_value_at_the_largest_step(self) -> None:
        summary = fold({}, [_scalar("e", 3.0, 2), _scalar("e", 1.0, 5), _scalar("e", 9.0, 3)])
        assert summary["e"] == MetricSummary(last=1.0, step=5, min=1.0, max=9.0, count=3)

    def test_at_the_same_step_the_later_line_wins(self) -> None:
        assert fold({}, [_scalar("e", 1.0, 4), _scalar("e", 2.0, 4)])["e"].last == 2.0
        assert fold({}, [_scalar("e", 1.0), _scalar("e", 2.0)])["e"].last == 2.0

    def test_a_step_less_value_does_not_replace_a_stepped_one(self) -> None:
        assert fold({}, [_scalar("e", 1.0, 4), _scalar("e", 2.0)])["e"].last == 1.0

    def test_only_scalars_count(self) -> None:
        records = [
            {"t": "text", "k": "note", "v": "hi"},
            {"t": "scalar", "k": "flag", "v": True},
            _scalar("e", 1.0),
        ]
        assert set(fold({}, records)) == {"e"}

    def test_folding_in_two_parts_equals_folding_once(self) -> None:
        records = [_scalar("e", float(v), s) for s, v in enumerate([5, 2, 8, 1, 7])]
        assert fold(fold({}, records[:2]), records[2:]) == fold({}, records)


def _run(tmp_path: Path, values: list[float]):
    ws = Workspace(tmp_path / "lab", name="lab")
    ws.materialize()
    experiment = ws.add_project("p").add_experiment("e")
    run = experiment.add_run(params={"t": 1})
    with run.start() as ctx:
        for step, value in enumerate(values):
            ctx.metrics.scalar("loss", value, step)
        ctx.mark_succeeded()
    return experiment, run


class TestCatalog:
    def test_a_run_row_carries_its_latest_attempts_summary(self, tmp_path: Path) -> None:
        experiment, _ = _run(tmp_path, [3.0, 1.0, 2.0])

        (row,) = refresh_catalog(FS, experiment.path).rows

        assert isinstance(row, RunRow)
        assert row.metrics["loss"] == MetricSummary(last=2.0, step=2, min=1.0, max=3.0, count=3)

    def test_a_refresh_folds_only_what_the_wal_gained(self, tmp_path: Path) -> None:
        _experiment, run = _run(tmp_path, [3.0])
        (first,) = refresh_catalog(FS, run.path).rows
        assert isinstance(first, AttemptRow) and first.metrics_end > 0
        wal = Path(str(run.path)) / "executions" / "e01" / "metrics.mlp.jsonl"
        with wal.open("a", encoding="utf-8") as handle:
            handle.write('{"t":"scalar","k":"loss","v":0.5,"s":1}\n{"t":"scalar","k":"lo')

        (second,) = refresh_catalog(FS, run.path).rows

        assert isinstance(second, AttemptRow)
        assert second.metrics["loss"].count == 2 and second.metrics["loss"].last == 0.5
        assert second.metrics_end == wal.stat().st_size - len('{"t":"scalar","k":"lo')

    def test_a_catalog_deleted_is_rebuilt_with_the_same_summary(self, tmp_path: Path) -> None:
        experiment, run = _run(tmp_path, [3.0, 1.0])
        before = refresh_catalog(FS, experiment.path)
        for catalog in (Path(str(run.path)) / ".molab").glob("*.jsonl"):
            catalog.unlink()

        assert refresh_catalog(FS, experiment.path) == before
