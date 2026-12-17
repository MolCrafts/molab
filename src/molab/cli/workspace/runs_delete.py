"""``molab runs delete`` — remove runs, by name or by experiment."""

from __future__ import annotations

import sys
from typing import TYPE_CHECKING, Annotated

import typer
from rich.table import Table

from molab.cli._address import (
    ExperimentOption,
    ProjectOption,
    experiment_of,
    open_ws,
    rel_path,
    run_in,
)
from molab.cli._common import console as _console
from molab.cli._common import rprint
from molab.cli._out import err_console, fail
from molab.cli._target import TargetOption
from molab.cli.workspace.runs_cmd import reconcile as _reconcile
from molab.cli.workspace.runs_cmd import run_app

if TYPE_CHECKING:
    from molab.workspace import Run, Workspace


def _stdin_is_interactive() -> bool:
    """Whether stdin is a real terminal (a seam so tests can fake a TTY)."""
    return sys.stdin.isatty()


def _named(
    ws: Workspace,
    run_ids: list[str] | None,
    project_id: str | None,
    experiment_id: str | None,
    all_runs: bool,
    status_filter: str | None,
) -> list[Run]:
    """The runs the arguments name, each once, in the order given."""
    if run_ids:
        if all_runs or status_filter:
            fail("name runs, or select them with -e and --all / --status, not both", code=2)
        found = [run_in(ws, spec, project_id, experiment_id) for spec in run_ids]
        return list({run.id: run for run in found}.values())
    if not experiment_id:
        fail("name runs, or an experiment with -e and --all / --status", code=2)
    candidates = experiment_of(ws, project_id, experiment_id).list_runs()
    if not all_runs and not status_filter:
        fail("with -e, pass --all or --status", code=2)
    if status_filter:
        allowed = {item.strip().lower() for item in status_filter.split(",")}
        candidates = [run for run in candidates if run.status_label in allowed]
    return candidates


@run_app.command("delete")
def run_delete(
    run_ids: Annotated[
        list[str] | None,
        typer.Argument(
            help="Runs to delete: id, molab: ref, directory, or directory name (in -e when "
            "given). Omit to use -e with --all or --status."
        ),
    ] = None,
    project_id: ProjectOption = None,
    experiment_id: ExperimentOption = None,
    all_runs: Annotated[
        bool, typer.Option("--all", help="Delete every run of the experiment (-e).")
    ] = False,
    status_filter: Annotated[
        str | None,
        typer.Option(
            "--status",
            help="Delete the experiment's runs in these statuses, comma-separated "
            "(e.g. 'pending' for runs with no attempt).",
        ),
    ] = None,
    with_assets: Annotated[
        bool,
        typer.Option(
            "--with-assets",
            help="Also delete the assets the runs registered (assets/<run>--<title>/).",
        ),
    ] = False,
    yes: Annotated[bool, typer.Option("--yes", "-y", help="Skip the confirmation prompt.")] = False,
    target_spec: TargetOption = ".",
) -> None:
    """Delete runs: the run directory with every attempt, and its catalog rows.

    Each run is one ``RunDeleted`` history commit. Nothing is deleted while
    any named run has an active attempt (cancel it first), registered assets
    (unless ``--with-assets``), or a knowledge document cites it or, with
    ``--with-assets``, one of its assets. A non-interactive session needs
    ``--yes``.
    """
    from molab.services.run_delete import RunCitedError, delete_run, plan_run_delete
    from molab.workspace.errors import AttemptNotHomeError, RunDeleteRefusedError

    ws = open_ws(target_spec)
    runs = _named(ws, run_ids, project_id, experiment_id, all_runs, status_filter)
    if not runs:
        rprint("[yellow]No runs matched — nothing to delete.[/yellow]")
        raise typer.Exit(0)

    plans: list[tuple[Run, int]] = []
    refused = False
    for run in runs:
        _reconcile(run)  # an ended remote job comes home before the verb decides
        try:
            products = plan_run_delete(ws, run, with_assets=with_assets)
        except RunDeleteRefusedError as exc:
            refused = True
            err_console.print(f"[red]Refusing:[/red] {exc}")
            for slot in exc.assets:
                err_console.print(f"  {rel_path(ws, slot)}")
        except RunCitedError as exc:
            refused = True
            err_console.print(f"[red]Refusing:[/red] run {exc.run_name} is still cited by:")
            for citation in exc.citations:
                err_console.print(f"  {citation}")
        except AttemptNotHomeError as exc:
            refused = True
            err_console.print(f"[red]Refusing:[/red] {exc}")
        else:
            plans.append((run, len(products)))
    if refused:
        err_console.print("Nothing was deleted.")
        raise typer.Exit(1)

    table = Table(title=f"Runs to delete ({len(plans)})")
    table.add_column("Run", style="cyan")
    table.add_column("Status", style="yellow")
    table.add_column("Attempts", justify="right")
    table.add_column("Assets", justify="right")
    for run, assets in plans:
        table.add_row(
            rel_path(ws, run.resolve()), run.status_label, str(len(run.executions)), str(assets)
        )
    _console.print(table)

    if not yes:
        if not _stdin_is_interactive():
            err_console.print(
                "[red]Error:[/red] non-interactive session: pass --yes to confirm "
                f"deleting {len(plans)} run(s)."
            )
            raise typer.Exit(1)
        confirm = typer.prompt(f"\nDelete {len(plans)} run(s)? [y/N]", default="N")
        if confirm.strip().lower() not in ("y", "yes"):
            rprint("[dim]Aborted.[/dim]")
            raise typer.Exit(0)

    failed = 0
    for run, _assets in plans:
        try:
            deleted = delete_run(ws, run, with_assets=with_assets)
        except (RunDeleteRefusedError, RunCitedError, AttemptNotHomeError, OSError) as exc:
            failed += 1
            err_console.print(f"[red]Error:[/red] {exc}")
            continue
        rprint(f"  [green]OK[/green] deleted {rel_path(ws, deleted.path)}")
        for slot in deleted.assets:
            rprint(f"     and {rel_path(ws, slot)}")
    if failed:
        raise typer.Exit(1)
