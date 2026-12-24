"""``molab runs cancel`` — cancel runs' active attempts, by id or by experiment."""

from __future__ import annotations

import sys
from typing import TYPE_CHECKING, Annotated

import typer
from rich.table import Table

from molab.cli._address import ExperimentOption, ProjectOption, experiment_of, open_ws
from molab.cli._common import console as _console
from molab.cli._common import rprint, run_executor_info
from molab.cli._out import err_console
from molab.cli._target import TargetOption
from molab.cli.workspace.runs_cmd import reconcile as _reconcile
from molab.cli.workspace.runs_cmd import run_app
from molab.workspace.run import TERMINAL_STATUSES as _TERMINAL_STATUSES

if TYPE_CHECKING:
    from molab.workspace import Experiment
    from molab.workspace.run import Run


def _stdin_is_interactive() -> bool:
    """Whether stdin is a real terminal (a seam so tests can fake a TTY)."""
    return sys.stdin.isatty()


def _classify_container_id(ws, candidate: str) -> str | None:  # noqa: ANN001
    """Return ``"project"`` / ``"experiment"`` when *candidate* names one.

    Used by ``runs cancel`` to catch a container name passed as a run id: it
    errors with the right usage instead of a silent warn-and-skip.
    """
    from molab.workspace import ExperimentNotFoundError, ProjectNotFoundError

    try:
        ws.get_project(candidate)
    except ProjectNotFoundError:
        pass
    else:
        return "project"
    for proj in ws.list_projects():
        try:
            proj.get_experiment(candidate)
        except ExperimentNotFoundError:
            continue
        else:
            return "experiment"
    return None


def _find(ws, spec: str, scope: Experiment | None) -> Run | None:  # noqa: ANN001
    """The run *spec* names, as ``runs info`` resolves it (in *scope* first), or ``None``."""
    from molab.cli._address import RunLookupError, find_run
    from molab.workspace import RunNotFoundError

    if scope is not None:
        try:
            return scope.get_run(spec)
        except RunNotFoundError:
            pass
    try:
        found = find_run(ws, spec)
    except RunLookupError:
        return None
    if scope is not None and found.experiment.id != scope.id:
        return None
    return found


@run_app.command("cancel")
def run_cancel(
    run_ids: Annotated[
        list[str] | None,
        typer.Argument(
            help="Runs to cancel: id, molab: ref, directory, or directory name (in -e "
            "when given). Omit to use -e with --all or --status."
        ),
    ] = None,
    project_id: ProjectOption = None,
    experiment_id: ExperimentOption = None,
    all_runs: Annotated[
        bool, typer.Option("--all", help="Cancel all non-terminal runs in the experiment.")
    ] = False,
    status_filter: Annotated[
        str | None,
        typer.Option(
            "--status", help="Comma-separated statuses to filter (e.g. 'pending,running')."
        ),
    ] = None,
    yes: Annotated[bool, typer.Option("--yes", "-y", help="Skip confirmation prompt.")] = False,
    target_spec: TargetOption = ".",
) -> None:
    """Cancel runs' active attempts: the runs named, or -e with --all / --status."""
    ws = open_ws(target_spec)
    target_runs: list[Run] = []

    if run_ids:
        misclassified: list[tuple[str, str]] = []
        scope = experiment_of(ws, project_id, experiment_id) if experiment_id else None
        for rid in run_ids:
            found = _find(ws, rid, scope)
            if found is not None:
                target_runs.append(found)
                continue
            kind = _classify_container_id(ws, rid)
            if kind is not None:
                misclassified.append((rid, kind))
            else:
                rprint(f"[yellow]Warning:[/yellow] Run {rid!r} not found — skipping.")
        if misclassified:
            for rid, kind in misclassified:
                article = "an" if kind == "experiment" else "a"
                err_console.print(
                    f"[red]Error:[/red] {rid!r} looks like {article} {kind} id — "
                    "`molab runs cancel` takes RUN_IDS."
                )
            proj_hint = next((rid for rid, kind in misclassified if kind == "project"), None)
            exp_hint = next((rid for rid, kind in misclassified if kind == "experiment"), None)
            list_cmd = (
                f"molab runs list -p {proj_hint or '<project>'} -e {exp_hint or '<experiment>'}"
            )
            rprint(f"To target a run, use its id from: [bold]{list_cmd}[/bold]")
            raise typer.Exit(1)
    else:
        if not experiment_id:
            err_console.print("[red]Error:[/red] Name runs, or an experiment with -e.")
            raise typer.Exit(1)
        experiment = experiment_of(ws, project_id, experiment_id)
        candidates = experiment.list_runs()
        if all_runs:
            target_runs = [r for r in candidates if r.status_label not in _TERMINAL_STATUSES]
        elif status_filter:
            allowed = {s.strip().lower() for s in status_filter.split(",")}
            target_runs = [r for r in candidates if r.status_label in allowed]
        else:
            err_console.print(
                "[red]Error:[/red] Specify --all or --status when using --project/--experiment mode."
            )
            raise typer.Exit(1)

    if not target_runs:
        rprint("[yellow]No runs matched the criteria — nothing to cancel.[/yellow]")
        raise typer.Exit(0)

    already_terminal = [r for r in target_runs if r.status_label in _TERMINAL_STATUSES]
    target_runs = [r for r in target_runs if r.status_label not in _TERMINAL_STATUSES]
    for r in already_terminal:
        rprint(f"[yellow]Skipping[/yellow] {r.id} — already terminal: {r.status_label}")
    if not target_runs:
        rprint("[yellow]All matched runs are already in a terminal state.[/yellow]")
        raise typer.Exit(0)

    table = Table(title=f"Runs to cancel ({len(target_runs)})")
    table.add_column("Run ID", style="cyan")
    table.add_column("Status", style="yellow")
    table.add_column("Scheduler", style="magenta")
    table.add_column("job_id", style="dim")
    table.add_column("scheduler_job_id", style="dim")
    for r in target_runs:
        executor_info = run_executor_info(r)
        table.add_row(
            r.id,
            r.status_label,
            executor_info.get("scheduler") or "—",
            executor_info.get("job_id") or "—",
            executor_info.get("scheduler_job_id") or "—",
        )
    _console.print(table)

    if not yes:
        if not _stdin_is_interactive():
            # Never block a pipe/CI invocation on the y/N prompt.
            err_console.print(
                "[red]Error:[/red] non-interactive session: pass --yes to confirm "
                f"cancelling {len(target_runs)} run(s)."
            )
            raise typer.Exit(1)
        confirm = typer.prompt(f"\nCancel {len(target_runs)} job(s)? [y/N]", default="N")
        if confirm.strip().lower() not in ("y", "yes"):
            rprint("[dim]Aborted.[/dim]")
            raise typer.Exit(0)

    # The one cancel core (reap → domain check → executor signal → status
    # flip). The server route calls the same function. The hook only signals;
    # cancel_run seals.
    from molab.plugins.submit_molq.cancel import try_cancel
    from molab.workspace.lifecycle_ops import cancel_run as cancel_core

    def _signal(run: Run) -> str | None:
        return try_cancel(run)

    cancelled = 0
    errors = 0
    for r in target_runs:
        try:
            warning = cancel_core(r, signal_executor=_signal, allow_pending=True)
        except ValueError as exc:
            rprint(f"  [yellow]Skipping[/yellow] {r.id} — {exc}")
            continue
        if warning is not None:
            rprint(f"  [yellow]Warning:[/yellow] {warning} (workspace state updated)")
            errors += 1
        # A remote attempt is sealed when it comes home; bring it now if its job has ended.
        _reconcile(r)
        rprint(f"  [green]OK[/green] Cancelled {r.id}")
        cancelled += 1

    rprint(f"\n[green]Done.[/green] {cancelled} run(s) cancelled", end="")
    if errors:
        rprint(f", [yellow]{errors} scheduler error(s)[/yellow] (workspace state updated).")
    else:
        rprint(".")
