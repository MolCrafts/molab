"""``molab project {create,list,info}``."""

from __future__ import annotations

from typing import TYPE_CHECKING, Annotated

import typer
from rich.table import Table

from molab.cli._address import open_ws, project_of, rel_path
from molab.cli._common import console, rprint
from molab.cli._out import JsonOption, emit_json, fail
from molab.cli._target import TargetOption

if TYPE_CHECKING:
    from molab.workspace import Project, Workspace

project_app = typer.Typer(help="Projects: create, list, show.", no_args_is_help=True)


def project_json(ws: Workspace, project: Project) -> dict[str, object]:
    """A project as ``--json`` prints it."""
    return {
        "id": project.id,
        "name": project.name,
        "path": rel_path(ws, project.path),
        "description": project.description,
        "owner": project.owner,
        "tags": list(project.tags),
        "created_at": project.created_at.isoformat(),
    }


@project_app.command("create")
def project_create(
    name: Annotated[str, typer.Argument(help="Project name.")],
    as_json: JsonOption = False,
    target_spec: TargetOption = ".",
) -> None:
    """Create a project (idempotent on its name)."""
    ws = open_ws(target_spec)
    try:
        project = ws.add_project(name)
    except (ValueError, OSError) as exc:
        fail(str(exc))
    if as_json:
        emit_json(project_json(ws, project))
        return
    rprint(f"[green]OK[/green] project {project.name}  [dim]{project.id}[/dim]")
    rprint(f"  {rel_path(ws, project.path)}")


@project_app.command("list")
def project_list(as_json: JsonOption = False, target_spec: TargetOption = ".") -> None:
    """List the projects."""
    ws = open_ws(target_spec)
    projects = ws.list_projects()
    if as_json:
        emit_json([project_json(ws, p) for p in projects])
        return
    if not projects:
        rprint("[yellow]No projects.[/yellow] Create one with `molab project create NAME`.")
        return
    table = Table(title="Projects")
    for column in ("Name", "ID", "Experiments", "Tags", "Created"):
        table.add_column(column)
    for project in projects:
        table.add_row(
            project.name,
            project.id,
            str(len(project.list_experiments())),
            ", ".join(project.tags),
            project.created_at.strftime("%Y-%m-%d %H:%M"),
        )
    console.print(table)


@project_app.command("info")
def project_info(
    project: Annotated[str, typer.Argument(help="Project: name, directory or id.")],
    as_json: JsonOption = False,
    target_spec: TargetOption = ".",
) -> None:
    """Show one project and its experiments."""
    ws = open_ws(target_spec)
    found = project_of(ws, project)
    experiments = found.list_experiments()
    if as_json:
        emit_json(
            {
                **project_json(ws, found),
                "experiments": [{"id": e.id, "name": e.name} for e in experiments],
            }
        )
        return
    rprint(f"[bold]{found.name}[/bold]  [dim]{found.id}[/dim]")
    rprint(f"  Path: {rel_path(ws, found.path)}")
    if found.description:
        rprint(f"  Description: {found.description}")
    rprint(f"  Owner: {found.owner}")
    if found.tags:
        rprint(f"  Tags: {', '.join(found.tags)}")
    rprint(f"  Created: {found.created_at}")
    rprint(f"  Experiments ({len(experiments)}): {', '.join(e.name for e in experiments)}")
