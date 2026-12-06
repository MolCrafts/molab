"""``molab runs compare`` — runs side by side by parameters and metrics (G15).

Reads the catalogs (``runs.jsonl``), which carry each run's metric summary, so
comparing a thousand runs opens no WAL. Like ``molab workspace ls`` it shows
what is on disk and does not reconcile a remote attempt first.
"""

from __future__ import annotations

import json
import posixpath
from typing import TYPE_CHECKING, Annotated

import typer
from rich.table import Table

from molab.cli._common import console, rprint, status_color
from molab.cli._out import err_console
from molab.cli._target import TargetOption, open_workspace
from molab.workspace.errors import WorkspaceFormatError
from molab.workspace.run_query import compare_runs, query_runs

if TYPE_CHECKING:
    from molab.workspace.run_query import RunComparison, RunHit

_STATS = ("last", "min", "max")


def register(run_app: typer.Typer) -> None:
    """Add ``compare`` to the ``runs`` group."""
    run_app.command("compare")(compare)


def compare(
    runs: Annotated[
        list[str] | None,
        typer.Argument(help="Runs to compare, by id or directory name (default: every run)."),
    ] = None,
    project: Annotated[
        str | None, typer.Option("--project", "-p", help="Only this project (name or id).")
    ] = None,
    experiment: Annotated[
        str | None,
        typer.Option("--experiment", "-e", help="Only this experiment (needs --project)."),
    ] = None,
    where: Annotated[
        str | None,
        typer.Option(
            "--where",
            "-w",
            help='Filter, e.g. "metrics.loss < 0.1 and params.seed = 42" '
            "(metrics.KEY[:min|max|count], params.KEY, status, attempts, dir).",
        ),
    ] = None,
    sort: Annotated[
        list[str] | None,
        typer.Option(
            "--sort", "-s", help='Sort key, repeatable: "metrics.loss" or "-metrics.loss".'
        ),
    ] = None,
    metric: Annotated[
        list[str] | None, typer.Option("--metric", "-m", help="Metric columns (default: all).")
    ] = None,
    stat: Annotated[
        str, typer.Option("--stat", help="Which value a metric column shows: last, min or max.")
    ] = "last",
    limit: Annotated[int | None, typer.Option("--limit", "-n", help="At most N runs.")] = None,
    as_json: Annotated[bool, typer.Option("--json", help="One JSON object.")] = False,
    target_spec: TargetOption = ".",
) -> None:
    """Compare runs by their parameters and metrics; filter and sort like MLflow."""
    if stat not in _STATS:
        err_console.print(f"[red]Error:[/red] --stat is one of {', '.join(_STATS)}")
        raise typer.Exit(1)
    if experiment is not None and project is None:
        err_console.print("[red]Error:[/red] --experiment needs --project")
        raise typer.Exit(1)
    try:
        _target, fs, ws = open_workspace(target_spec, prefetch=True)
        scope = ws.root
        if project is not None:
            folder = ws.get_project(project)
            scope = folder.get_experiment(experiment).path if experiment else folder.path
        hits = query_runs(fs, scope, where=where, order_by=sort or (), limit=None)
    except (FileNotFoundError, LookupError, ValueError, WorkspaceFormatError) as exc:
        err_console.print(f"[red]Error:[/red] {exc}")
        raise typer.Exit(1) from exc
    if runs:
        wanted = set(runs)
        hits = [h for h in hits if h.row.id in wanted or h.row.dir in wanted]
    if limit is not None:
        hits = hits[: max(limit, 0)]
    comparison = compare_runs(hits)
    root = str(ws.root)
    if as_json:
        typer.echo(json.dumps(_as_json(comparison, root), indent=2))
        return
    if not hits:
        rprint("[yellow]no run matches[/yellow]")
        return
    console.print(_table(comparison, metric or list(comparison.metrics), stat))


def _as_json(comparison: RunComparison, root: str) -> dict[str, object]:
    return {
        "varying": list(comparison.varying),
        "constant": comparison.constant,
        "metrics": list(comparison.metrics),
        "runs": [
            {
                "path": posixpath.relpath(hit.path, root),
                "experiment": hit.experiment,
                **hit.row.model_dump(mode="json"),
            }
            for hit in comparison.hits
        ],
    }


def _number(value: object) -> str:
    if isinstance(value, float):
        return f"{value:.6g}"
    return "" if value is None else str(value)


def _table(comparison: RunComparison, metrics: list[str], stat: str) -> Table:
    hits: tuple[RunHit, ...] = comparison.hits
    constant = ", ".join(f"{k}={v}" for k, v in comparison.constant.items())
    table = Table(
        title=f"{len(hits)} run(s)",
        title_justify="left",
        caption=f"same in every run: {constant}" if constant else None,
        caption_justify="left",
    )
    several = len({hit.experiment for hit in hits}) > 1
    if several:
        table.add_column("experiment")
    table.add_column("run", style="cyan", overflow="fold")
    table.add_column("status")
    for key in comparison.varying:
        table.add_column(key, style="magenta")
    for key in metrics:
        table.add_column(key if stat == "last" else f"{key}:{stat}", justify="right")
    for hit in hits:
        row = hit.row
        cells = [hit.experiment] if several else []
        cells += [row.dir, f"[{status_color(row.status)}]{row.status}[/]"]
        cells += [_number(row.parameters.get(key)) for key in comparison.varying]
        for key in metrics:
            summary = row.metrics.get(key)
            cells.append("" if summary is None else _number(getattr(summary, stat)))
        table.add_row(*cells)
    return table
