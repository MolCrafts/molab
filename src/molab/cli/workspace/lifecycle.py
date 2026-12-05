"""``molab workspace info`` — workspace statistics.

(``init`` lives in :mod:`molab.cli.init_cmd` as the single top-level command.)
"""

from __future__ import annotations

import typer

from molab.cli._app import workspace_app
from molab.cli._common import rprint, status_color
from molab.cli._target import TargetOption, open_workspace
from molab.workspace.domain import ExecutionStatus
from molab.workspace.models import RunStatus


@workspace_app.command()
def info(target_spec: TargetOption = ".") -> None:
    """Show workspace statistics."""
    try:
        target, _fs, ws = open_workspace(target_spec, prefetch=True)
    except FileNotFoundError as exc:
        rprint(f"[red]Error:[/red] {exc}")
        raise typer.Exit(1) from exc
    except Exception as exc:
        rprint(f"[red]Failed to open workspace:[/red] {exc}")
        raise typer.Exit(1) from exc

    rprint(f"[bold]Workspace:[/bold] {target}")
    rprint(f"  Name: {ws.metadata.name}")
    rprint(f"  ID: {ws.metadata.id}")
    rprint(f"  Root: {ws.root}")

    # Project/run stats work for any FileSystem (local or remote) once path
    # join preserves absolute remote roots.
    projects = ws.list_projects()
    total_experiments = 0
    total_runs = 0
    # ``status_label`` is the latest attempt's raw status ("pending" when the
    # run has none), so every Execution status gets its own counter.
    run_status_counts: dict[str, int] = {"pending": 0}
    run_status_counts.update({s.value: 0 for s in ExecutionStatus})
    profile_counts: dict[str, int] = {}

    for project in projects:
        experiments = project.list_experiments()
        total_experiments += len(experiments)
        for experiment in experiments:
            runs = experiment.list_runs()
            total_runs += len(runs)
            for r in runs:
                # One read of the attempts per run: the latest one gives both
                # the status (``Run.status_label``) and the profile.
                executions = r.executions
                latest = executions[-1] if executions else None
                status = latest.status.value if latest else RunStatus.PENDING.value
                if status in run_status_counts:
                    run_status_counts[status] += 1
                pname = latest.environment.get("profile") if latest else None
                if isinstance(pname, str) and pname:
                    profile_counts[pname] = profile_counts.get(pname, 0) + 1

    rprint("\n[bold]Statistics:[/bold]")
    rprint(f"  Projects: {len(projects)}")
    rprint(f"  Experiments: {total_experiments}")
    rprint(f"  Runs: {total_runs}")

    if total_runs > 0:
        rprint("\n[bold]Run Status:[/bold]")
        for st, count in run_status_counts.items():
            if count > 0:
                rprint(f"  [{status_color(st)}]{st.capitalize()}[/{status_color(st)}]: {count}")

    if profile_counts:
        rprint("\n[bold]Profiles:[/bold]")
        for pname, count in sorted(profile_counts.items()):
            rprint(f"  [cyan]{pname}[/cyan]: {count}")
