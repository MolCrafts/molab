"""``molab experiment export`` — an experiment as one archive another tool can read."""

from __future__ import annotations

from pathlib import Path
from typing import Annotated

import typer

from molab.cli._address import ProjectOption, experiment_of, open_ws
from molab.cli._common import rprint
from molab.cli._out import err_console
from molab.cli._target import TargetOption
from molab.cli.workspace.experiment_cmd import experiment_app

#: The formats ``--format`` takes.
FORMATS = ("ro-crate",)


@experiment_app.command("export")
def experiment_export(
    experiment_id: Annotated[
        str, typer.Option("--experiment", "-e", help="Experiment: name, directory or id.")
    ],
    project_id: ProjectOption = None,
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

    if fmt not in FORMATS:
        err_console.print(f"[red]Error:[/red] unknown format {fmt!r}; one of: {', '.join(FORMATS)}")
        raise typer.Exit(2)
    experiment = experiment_of(open_ws(target_spec), project_id, experiment_id)
    dest = output or Path(f"{Path(str(experiment.resolve())).name}.crate.zip")
    try:
        written = export_ro_crate(experiment, dest)
    except ValueError as exc:
        err_console.print(f"[red]Error:[/red] {exc}")
        raise typer.Exit(1) from exc
    except OSError as exc:
        err_console.print(f"[red]Error:[/red] cannot write {dest}: {exc.strerror or exc}")
        raise typer.Exit(1) from exc
    rprint(f"[green]OK[/green] {written}")
