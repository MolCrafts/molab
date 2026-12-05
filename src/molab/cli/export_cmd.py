"""``molab experiment export`` — an experiment as one archive another tool can read."""

from __future__ import annotations

from pathlib import Path
from typing import Annotated

import typer

from molab.cli._common import rprint
from molab.cli._target import TargetOption, open_workspace
from molab.cli.workspace.resources import experiment_app

#: The formats ``--format`` takes.
FORMATS = ("ro-crate",)


@experiment_app.command("export")
def experiment_export(
    project_id: Annotated[str, typer.Argument(help="Project: directory name, display name or id.")],
    experiment_id: Annotated[
        str, typer.Argument(help="Experiment: directory name, display name or id.")
    ],
    output: Annotated[
        Path | None,
        typer.Option(
            "--output", "-o", help="The archive to write (default: <experiment>.crate.zip)."
        ),
    ] = None,
    fmt: Annotated[str, typer.Option("--format", help="ro-crate (RO-Crate 1.1).")] = "ro-crate",
    target_spec: TargetOption = ".",
) -> None:
    """Write an experiment as an RO-Crate zip: its files, plus metadata naming runs, attempts and assets."""
    from molab.services.ro_crate import export_ro_crate
    from molab.workspace import ExperimentNotFoundError, ProjectNotFoundError

    if fmt not in FORMATS:
        rprint(f"[red]Error:[/red] unknown format {fmt!r}; one of: {', '.join(FORMATS)}")
        raise typer.Exit(2)
    _target, _fs, ws = open_workspace(target_spec)
    try:
        experiment = ws.get_project(project_id).get_experiment(experiment_id)
    except (ProjectNotFoundError, ExperimentNotFoundError) as exc:
        rprint(f"[red]Error:[/red] {exc}")
        raise typer.Exit(1) from exc
    dest = output or Path(f"{Path(str(experiment.resolve())).name}.crate.zip")
    try:
        written = export_ro_crate(experiment, dest)
    except ValueError as exc:
        rprint(f"[red]Error:[/red] {exc}")
        raise typer.Exit(1) from exc
    except OSError as exc:
        rprint(f"[red]Error:[/red] cannot write {dest}: {exc.strerror or exc}")
        raise typer.Exit(1) from exc
    rprint(f"[green]OK[/green] {written}")
