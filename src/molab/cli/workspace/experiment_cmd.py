"""``molab experiment {create,list}`` (``export`` and ``scratch`` live beside)."""

from __future__ import annotations

from typing import TYPE_CHECKING, Annotated

import typer
from rich.table import Table

from molab.cli._address import ProjectOption, open_ws, project_of, rel_path
from molab.cli._common import console, rprint
from molab.cli._out import JsonOption, emit_json, fail
from molab.cli._target import TargetOption

if TYPE_CHECKING:
    from molab.workspace import Experiment, Workspace

experiment_app = typer.Typer(
    help="Experiments: create, list, export, scratch.", no_args_is_help=True
)


def experiment_json(ws: Workspace, experiment: Experiment) -> dict[str, object]:
    """An experiment as ``--json`` prints it."""
    return {
        "id": experiment.id,
        "name": experiment.name,
        "project": experiment.project.name,
        "path": rel_path(ws, experiment.path),
        "tags": list(experiment.tags),
        "created_at": experiment.created_at.isoformat(),
    }


@experiment_app.command("create")
def experiment_create(
    name: Annotated[str, typer.Argument(help="Experiment name.")],
    project: Annotated[
        str, typer.Option("--project", "-p", help="Project: name, directory or id.")
    ],
    as_json: JsonOption = False,
    target_spec: TargetOption = ".",
) -> None:
    """Create an experiment in a project (idempotent on its name)."""
    ws = open_ws(target_spec)
    owner = project_of(ws, project)
    try:
        experiment = owner.add_experiment(name)
    except (ValueError, OSError) as exc:
        fail(str(exc))
    if as_json:
        emit_json(experiment_json(ws, experiment))
        return
    rprint(f"[green]OK[/green] experiment {experiment.name}  [dim]{experiment.id}[/dim]")
    rprint(f"  {experiment_json(ws, experiment)['path']}")


@experiment_app.command("list")
def experiment_list(
    project: ProjectOption = None,
    as_json: JsonOption = False,
    target_spec: TargetOption = ".",
) -> None:
    """List experiments: of one project, or of every project."""
    ws = open_ws(target_spec)
    owners = [project_of(ws, project)] if project is not None else ws.list_projects()
    experiments = [e for owner in owners for e in owner.list_experiments()]
    if as_json:
        emit_json([experiment_json(ws, e) for e in experiments])
        return
    if not experiments:
        rprint("[yellow]No experiments.[/yellow]")
        return
    table = Table(title="Experiments")
    for column in ("Project", "Name", "ID", "Created"):
        table.add_column(column)
    for e in experiments:
        table.add_row(e.project.name, e.name, e.id, e.created_at.strftime("%Y-%m-%d %H:%M"))
    console.print(table)
