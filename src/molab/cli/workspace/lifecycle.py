"""``molab workspace info`` — workspace statistics.

(``init`` lives in :mod:`molab.cli.init_cmd` as the single top-level command.)
"""

from __future__ import annotations

from typing import TYPE_CHECKING

from molab.cli._address import open_ws
from molab.cli._app import workspace_app
from molab.cli._common import rprint, status_color
from molab.cli._out import JsonOption, emit_json
from molab.cli._target import TargetOption
from molab.workspace.domain import ExecutionStatus
from molab.workspace.models import RunStatus

if TYPE_CHECKING:
    from molab.workspace import Workspace


def workspace_stats(ws: Workspace) -> dict[str, object]:
    """Counts of projects, experiments and runs, runs by status and by profile."""
    projects = ws.list_projects()
    experiments = [e for project in projects for e in project.list_experiments()]
    # ``status_label`` is the latest attempt's status ("pending" with none).
    by_status: dict[str, int] = {"pending": 0} | {s.value: 0 for s in ExecutionStatus}
    by_profile: dict[str, int] = {}
    runs = 0
    for experiment in experiments:
        for run in experiment.list_runs():
            runs += 1
            # One read of the attempts per run gives both status and profile.
            executions = run.executions
            latest = executions[-1] if executions else None
            status = latest.status.value if latest else RunStatus.PENDING.value
            by_status[status] = by_status.get(status, 0) + 1
            profile = latest.environment.get("profile") if latest else None
            if isinstance(profile, str) and profile:
                by_profile[profile] = by_profile.get(profile, 0) + 1
    return {
        "name": ws.metadata.name,
        "id": ws.metadata.id,
        "root": str(ws.root),
        "data_remote": ws.metadata.data_remote,
        "projects": len(projects),
        "experiments": len(experiments),
        "runs": runs,
        "runs_by_status": {k: v for k, v in by_status.items() if v},
        "runs_by_profile": dict(sorted(by_profile.items())),
    }


@workspace_app.command()
def info(as_json: JsonOption = False, target_spec: TargetOption = ".") -> None:
    """Show workspace statistics: projects, experiments, runs by status."""
    stats = workspace_stats(open_ws(target_spec))
    if as_json:
        emit_json(stats)
        return
    rprint(f"[bold]Workspace:[/bold] {stats['name']}  [dim]{stats['id']}[/dim]")
    rprint(f"  Root: {stats['root']}")
    if stats["data_remote"]:
        rprint(f"  Data remote: {stats['data_remote']}")
    rprint(
        f"  Projects: {stats['projects']}  Experiments: {stats['experiments']}  "
        f"Runs: {stats['runs']}"
    )
    by_status: dict[str, int] = stats["runs_by_status"]  # type: ignore[assignment]
    if by_status:
        shown = "  ".join(f"[{status_color(s)}]{s}[/] {n}" for s, n in by_status.items())
        rprint(f"  Runs by status: {shown}")
    by_profile: dict[str, int] = stats["runs_by_profile"]  # type: ignore[assignment]
    if by_profile:
        rprint(f"  Profiles: {', '.join(f'{p} {n}' for p, n in by_profile.items())}")
