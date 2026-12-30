"""Find, rank and compare runs by parameters and metrics (G15, D5-D6)."""

from __future__ import annotations

from pathlib import Path

import pytest

from molab.fs import LocalFS
from molab.workspace import Workspace
from molab.workspace.run_query import compare_runs, parse_sort, parse_where, query_runs

FS = LocalFS()


@pytest.fixture
def sweep(tmp_path: Path) -> Workspace:
    """Two experiments; each run logs a loss curve that ends at ``final``."""
    ws = Workspace(tmp_path / "lab", name="lab")
    ws.materialize()
    project = ws.add_project("p")
    specs = {
        "a": [({"lr": 0.1, "seed": 1}, [0.9, 0.5]), ({"lr": 0.01, "seed": 1}, [0.8, 0.2, 0.3])],
        "b": [({"lr": 0.1, "seed": 1, "arch": "big"}, [0.7, 0.1])],
    }
    for name, runs in specs.items():
        experiment = project.add_experiment(name)
        for params, curve in runs:
            run = experiment.add_run(params=params)
            with run.start() as ctx:
                for step, value in enumerate(curve):
                    ctx.metrics.scalar("loss", value, step)
                ctx.mark_succeeded()
    experiment = project.add_experiment("c")
    experiment.add_run(params={"lr": 0.5, "seed": 1})  # never ran: no metrics
    return ws


def _lr(hits: list) -> list:
    return [hit.row.parameters["lr"] for hit in hits]


class TestQuery:
    def test_filter_by_a_metric_and_sort_by_it(self, sweep: Workspace) -> None:
        hits = query_runs(FS, sweep.root, where="metrics.loss < 0.4", order_by=["metrics.loss"])
        assert [h.row.metrics["loss"].last for h in hits] == [0.1, 0.3]

    def test_a_statistic_other_than_the_last_value(self, sweep: Workspace) -> None:
        hits = query_runs(FS, sweep.root, where="metrics.loss:min <= 0.2")
        assert sorted(_lr(hits)) == [0.01, 0.1]
        assert [h.experiment for h in hits] == ["a", "b"]

    def test_params_status_and_and(self, sweep: Workspace) -> None:
        hits = query_runs(
            FS, sweep.root, where="params.lr = 0.1 and status = succeeded and params.arch = 'big'"
        )
        assert [h.experiment for h in hits] == ["b"]

    def test_a_run_without_the_field_fails_the_clause(self, sweep: Workspace) -> None:
        assert query_runs(FS, sweep.root, where="metrics.loss != 99") != []
        hits = query_runs(FS, sweep.root, where="params.arch != 'big'")
        assert hits == []  # the runs without arch are not "not big": they lack it

    def test_a_type_mismatch_is_false_not_an_error(self, sweep: Workspace) -> None:
        assert query_runs(FS, sweep.root, where="params.lr > 'x'") == []

    def test_runs_without_the_sort_key_come_last(self, sweep: Workspace) -> None:
        hits = query_runs(FS, sweep.root, order_by=["metrics.loss desc"])
        assert [h.experiment for h in hits] == ["a", "a", "b", "c"]
        assert hits[-1].row.metrics == {}

    def test_scope_and_limit(self, sweep: Workspace) -> None:
        experiment = sweep.get_project("p").get_experiment("a")
        assert len(query_runs(FS, experiment.path)) == 2
        assert len(query_runs(FS, sweep.get_project("p").path, limit=1)) == 1

    def test_a_run_is_not_a_scope(self, sweep: Workspace) -> None:
        run = sweep.get_project("p").get_experiment("a").list_runs()[0]
        with pytest.raises(ValueError, match="is a run"):
            query_runs(FS, run.path)


class TestParse:
    @pytest.mark.parametrize(
        ("expression", "message"),
        [
            ("loss < 1", "not a field"),
            ("metrics.loss:mean < 1", "statistic"),
            ("metrics.loss <", "cannot read"),
            ("metrics.loss ~ 1", "cannot read"),
        ],
    )
    def test_a_malformed_filter_names_its_problem(self, expression: str, message: str) -> None:
        with pytest.raises(ValueError, match=message):
            parse_where(expression)

    def test_values(self) -> None:
        clauses = parse_where("params.a = 'x y' AND params.b = 3 and params.c = true")
        assert [c.value for c in clauses] == ["x y", 3, True]

    def test_sort_keys(self) -> None:
        assert [(k.field, k.descending) for k in parse_sort(["-metrics.e", "dir asc"])] == [
            ("metrics.e", True),
            ("dir", False),
        ]
        with pytest.raises(ValueError, match="asc or desc"):
            parse_sort(["dir sideways"])


def test_compare_splits_parameters_that_vary_from_those_that_do_not(sweep: Workspace) -> None:
    hits = query_runs(FS, sweep.root, where="status = succeeded")

    comparison = compare_runs(hits)

    assert comparison.varying == ("arch", "lr")
    assert comparison.constant == {"seed": 1}
    assert comparison.metrics == ("loss",)


class TestCli:
    def _invoke(self, sweep: Workspace, *args: str):
        from typer.testing import CliRunner

        import molab.cli

        return CliRunner().invoke(
            molab.cli.app, ["runs", "compare", *args, "-ws", str(sweep.root)], terminal_width=200
        )

    def test_the_table_shows_the_varying_params_and_the_metrics(self, sweep: Workspace) -> None:
        result = self._invoke(sweep, "-p", "p", "-e", "a", "--sort", "metrics.loss")
        assert result.exit_code == 0, result.output
        assert "lr" in result.output and "loss" in result.output
        assert "same in every run: seed=1" in result.output
        assert result.output.index("0.3") < result.output.index("0.5")

    def test_json_filter_and_named_runs(self, sweep: Workspace) -> None:
        import json

        result = self._invoke(sweep, "--where", "metrics.loss:min < 0.3", "--json")
        data = json.loads(result.output)
        assert [r["experiment"] for r in data["runs"]] == ["a", "b"]
        assert data["runs"][0]["path"].startswith("projects/p/experiments/a/runs/")

        one = data["runs"][1]["id"]
        named = json.loads(self._invoke(sweep, one, "--json").output)
        assert [r["id"] for r in named["runs"]] == [one]

    def test_a_bad_filter_or_scope_is_an_error(self, sweep: Workspace) -> None:
        assert self._invoke(sweep, "--where", "loss < 1").exit_code == 1
        assert self._invoke(sweep, "-p", "nope").exit_code == 1
        assert self._invoke(sweep, "-e", "nope").exit_code == 1
