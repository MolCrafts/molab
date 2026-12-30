"""``molab workspace ls`` — a level's direct children, from its catalog.

Refreshes ``<level>/.molab/<container>.jsonl`` (and every catalog below it,
re-reading only what changed) and prints it: the workspace lists its
projects, a project its experiments, an experiment its runs, a run its
attempts.
"""

from __future__ import annotations

import posixpath
from typing import Annotated

import typer
from rich.table import Table

from molab.cli._app import workspace_app
from molab.cli._common import console, status_color
from molab.cli._out import err_console
from molab.cli._target import TargetOption, resolve_workspace_target
from molab.workspace.catalog import (
    AttemptRow,
    Catalog,
    ExperimentRow,
    ProjectRow,
    RunRow,
    refresh_catalog,
)
from molab.workspace.errors import WorkspaceFormatError


@workspace_app.command("ls")
def ls(
    level: Annotated[
        str,
        typer.Argument(help="A level directory, relative to the workspace (default: the root)."),
    ] = ".",
    as_json: Annotated[
        bool, typer.Option("--json", help="Print the catalog as one JSON object.")
    ] = False,
    target_spec: TargetOption = ".",
) -> None:
    """List a level's children: projects, experiments, runs or attempts."""
    target, fs = resolve_workspace_target(target_spec)
    root = str(target.path)
    directory = level if posixpath.isabs(level) else fs.join(root, level)
    try:
        catalog = refresh_catalog(fs, directory)
    except (ValueError, WorkspaceFormatError) as exc:
        err_console.print(f"[red]Error:[/red] {exc}")
        raise typer.Exit(1) from exc
    if as_json:
        typer.echo(catalog.model_dump_json(indent=2))
        return
    console.print(_table(catalog))


def _status(status: str) -> str:
    return f"[{status_color(status)}]{status}[/]"


def _when(value: object) -> str:
    return "" if value is None else str(value)[:19].replace("T", " ")


def _table(catalog: Catalog) -> Table:
    container = catalog.header.kind.removeprefix("molab.")
    table = Table(title=f"{container} ({len(catalog.rows)})", title_justify="left")
    rows = catalog.rows
    if catalog.header.level == "workspace.root":
        for column in ("dir", "name", "experiments", "tags"):
            table.add_column(column)
        for r in rows:
            if isinstance(r, ProjectRow):
                table.add_row(r.dir, r.name, str(r.experiments), ", ".join(r.tags))
    elif catalog.header.level == "workspace.project":
        for column in ("dir", "name", "runs", "status", "tags"):
            table.add_column(column)
        for r in rows:
            if isinstance(r, ExperimentRow):
                status = " · ".join(f"{_status(s)} {n}" for s, n in r.by_status.items())
                table.add_row(r.dir, r.name, str(r.runs), status, ", ".join(r.tags))
    elif catalog.header.level == "workspace.experiment":
        for column in ("dir", "status", "attempts", "latest", "finished"):
            table.add_column(column)
        for r in rows:
            if isinstance(r, RunRow):
                latest = r.latest.id if r.latest else ""
                finished = _when(r.latest.finished_at) if r.latest else ""
                table.add_row(r.dir, _status(r.status), str(r.attempts), latest, finished)
    else:
        for column in ("id", "mode", "status", "started", "finished", "sealed"):
            table.add_column(column)
        for r in rows:
            if isinstance(r, AttemptRow):
                table.add_row(
                    r.id,
                    r.mode.value,
                    _status(r.status.value),
                    _when(r.started_at),
                    _when(r.finished_at),
                    "yes" if r.sealed else "",
                )
    return table
