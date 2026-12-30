"""``molab runs {list,create,info,logs,reconcile,resolve,ingest-metrics,harvest}``.

A run is named by one positional ``RUN`` (id, ``molab:`` ref or directory);
the experiment a new run goes in by ``-p`` / ``-e``. ``cancel``, ``delete``,
``adopt``, ``compare`` and ``prune`` register on the same group from their own
modules.
"""

from __future__ import annotations

import json
from pathlib import Path
from typing import TYPE_CHECKING, Annotated

import typer
from rich.table import Table

from molab.cli._address import (
    ExperimentOption,
    ProjectOption,
    RunArgument,
    experiment_of,
    open_ws,
    project_of,
    rel_path,
    run_of,
)
from molab.cli._common import console, rprint, run_environment, status_color
from molab.cli._out import JsonOption, emit_json, err_console, fail
from molab.cli._target import TargetOption
from molab.workspace.run import RETRYABLE_STATUSES

if TYPE_CHECKING:
    from molab.workspace import Run, Workspace
    from molab.workspace.run_attention import RunState

run_app = typer.Typer(
    help="Runs: list, create, inspect, read logs, compare, cancel, delete, adopt, prune.",
    no_args_is_help=True,
)

ExecutionOption = Annotated[
    str | None, typer.Option("--execution", "-x", help="The attempt (eNN); default: the newest.")
]


def reconcile(run: Run) -> None:
    """Bring a finished remote submission home before its status is shown."""
    from molab.plugins.submit_molq.submit import reconcile_latest

    outcome = reconcile_latest(run)
    if outcome is not None and outcome.error is not None:
        err_console.print(f"[yellow]{outcome.error}[/yellow]")


def parse_params(params: str) -> dict:
    """A ``--params`` value: a JSON file path, or a JSON object string."""
    params_path = Path(params)
    raw = params_path.read_text(encoding="utf-8") if params_path.exists() else params
    try:
        parsed = json.loads(raw)
    except json.JSONDecodeError:
        fail(f"--params is not JSON: {params}")
    if not isinstance(parsed, dict):
        fail("--params must be a JSON object")
    return parsed


def _state_json(state: RunState) -> dict[str, object]:
    """The derived status fields: display status, attention, resolution, supersession."""
    resolution = state.resolution
    superseded = state.superseded_by
    return {
        "display_status": state.display_status,
        "attention": state.attention,
        "resolution": None
        if resolution is None
        else {
            "execution_id": resolution.execution_id,
            "resolved_at": resolution.resolved_at.isoformat(),
            "resolved_by": resolution.resolved_by,
        },
        "superseded_by": None
        if superseded is None
        else {
            "run_id": superseded.run_id,
            "job_label": superseded.job_label,
            "status": superseded.status,
        },
    }


def run_json(ws: Workspace, run: Run, state: RunState | None = None) -> dict[str, object]:
    """A run as ``--json`` prints it: identity, definition, every attempt and its files.

    *state* is the run's derived status when the caller judged its whole
    experiment at once (``runs list``); derived here otherwise.
    """
    from molab.workspace.refs import ref_of
    from molab.workspace.run_attention import execution_display_status, run_state

    records = run.executions
    attempts = []
    for record in records:
        directory = run.execution_dir(record.id)
        attempts.append(
            {
                "id": record.id,
                "mode": record.mode.value,
                "status": record.status.value,
                "display_status": execution_display_status(record),
                "started_at": record.started_at.isoformat() if record.started_at else None,
                "finished_at": record.finished_at.isoformat() if record.finished_at else None,
                "sealed": record.sealed,
                "path": rel_path(ws, directory),
                "error": record.error,
                "outcome_reason": record.outcome_reason,
            }
        )
    return {
        "id": run.id,
        "ref": str(ref_of(run)),
        "name": run.name,
        "project": run.experiment.project.name,
        "experiment": run.experiment.name,
        "path": rel_path(ws, run.path),
        "status": run.status_label,
        **_state_json(state if state is not None else run_state(run, records)),
        "has_failures": run.has_failures,
        "parameters": run.parameters,
        "inputs": list(run.inputs),
        "created_at": run.metadata.created_at.isoformat(),
        "attempts": attempts,
    }


@run_app.command("list")
def run_list(
    project: ProjectOption = None,
    experiment: ExperimentOption = None,
    as_json: JsonOption = False,
    target_spec: TargetOption = ".",
) -> None:
    """List runs: of one experiment (-e), one project (-p), or the whole workspace."""
    from molab._run_display import elapsed
    from molab.workspace.run_attention import display_status

    ws = open_ws(target_spec)
    if experiment is not None:
        experiments = [experiment_of(ws, project, experiment)]
    else:
        owners = [project_of(ws, project)] if project is not None else ws.list_projects()
        experiments = [e for owner in owners for e in owner.list_experiments()]
    runs = [r for e in experiments for r in sorted(e.list_runs(), key=lambda r: r.name)]
    for r in runs:
        reconcile(r)
    if as_json:
        from molab.workspace.run_attention import run_states

        states = {}
        for owner in experiments:
            states.update(run_states(owner, [r for r in runs if r.experiment.id == owner.id]))
        emit_json([run_json(ws, r, states[r.id]) for r in runs])
        return
    if not runs:
        rprint("[yellow]No runs.[/yellow]")
        return
    several = len(experiments) > 1
    table = Table(title=f"Runs ({len(runs)})")
    if several:
        table.add_column("Experiment")
    for column in ("Run", "ID", "Status", "Attempts", "Profile", "Started", "Duration"):
        table.add_column(column, overflow="fold" if column == "Run" else "ellipsis")
    for r in runs:
        # The latest attempt's own times: an adopted attempt may predate the run record.
        attempts = r.executions
        latest = attempts[-1] if attempts else None
        started = latest.started_at if latest else None
        finished = latest.finished_at if latest else None
        duration = (
            elapsed(started.isoformat(), finished.isoformat() if finished else None)
            if started
            else None
        )
        shown = started or (latest.created_at if latest else r.metadata.created_at)
        status = display_status(attempts)
        profile = run_environment(r).get("profile")
        cells = [r.experiment.name] if several else []
        table.add_row(
            *cells,
            r.name,
            r.id,
            f"[{status_color(status)}]{status}[/]",
            str(len(attempts)),
            profile if isinstance(profile, str) and profile else "—",
            shown.astimezone().strftime("%Y-%m-%d %H:%M:%S"),
            duration or "—",
        )
    console.print(table)


@run_app.command("create")
def run_create(
    experiment: Annotated[
        str, typer.Option("--experiment", "-e", help="Experiment: name, directory or id.")
    ],
    project: ProjectOption = None,
    params: Annotated[
        str | None, typer.Option("--params", help="Parameters: a JSON object or a JSON file.")
    ] = None,
    inputs: Annotated[
        list[str] | None,
        typer.Option("--input", help="An input asset: its id or ref (repeatable)."),
    ] = None,
    as_json: JsonOption = False,
    target_spec: TargetOption = ".",
) -> None:
    """Create a run in an experiment, without executing it (`molab run` executes)."""
    from molab.services.asset_delete import resolve_asset
    from molab.workspace.errors import AmbiguousRefError, RefNotFoundError

    ws = open_ws(target_spec)
    owner = experiment_of(ws, project, experiment)
    parameters = parse_params(params) if params else {}
    try:
        input_ids = tuple(resolve_asset(ws, spec)[0].id for spec in inputs or ())
        run = owner.add_run(params=parameters, inputs=input_ids)
    except (RefNotFoundError, AmbiguousRefError, ValueError, OSError) as exc:
        fail(str(exc))
    if as_json:
        emit_json(run_json(ws, run))
        return
    rprint(f"[green]OK[/green] run {run.name}  [dim]{run.id}[/dim]")
    rprint(f"  {rel_path(ws, run.path)}")


@run_app.command("info")
def run_info(
    run: RunArgument, as_json: JsonOption = False, target_spec: TargetOption = "."
) -> None:
    """Show one run: its definition, every attempt, and why the last one failed."""
    ws = open_ws(target_spec)
    found = run_of(ws, run)
    reconcile(found)
    if as_json:
        emit_json(run_json(ws, found))
        return
    from molab.workspace.run_attention import run_state

    rprint(f"[bold]Run:[/bold] {found.name}  [dim]{found.id}[/dim]")
    rprint(f"  Path: {rel_path(ws, found.path)}")
    status = found.status_label
    env = run_environment(found)
    state = run_state(found)
    shown = state.display_status
    rprint(f"  Status: [{status_color(shown)}]{shown}[/]")
    if state.attention == "resolved" and state.resolution is not None:
        rprint(f"  [dim]Resolved by {state.resolution.resolved_by}[/dim]")
    elif state.attention == "open":
        rprint(f"  [yellow]Needs attention[/yellow] [dim](molab runs resolve {found.id})[/dim]")
    if state.superseded_by is not None:
        rerun = state.superseded_by
        label = f" ({rerun.job_label})" if rerun.job_label else ""
        rprint(f"  Superseded by: {rerun.run_id}{label}, {rerun.status}")
    last = found.executions[-1] if found.executions else None
    error = last.error if last is not None else None
    # Only while the run is retryable: a run that succeeded since keeps no stale error.
    if error is not None and status in RETRYABLE_STATUSES:
        rprint(f"  [red]Error:[/red] {error.get('type')}: {error.get('message')}")
        rprint(f"  [dim]Traceback:[/dim] molab runs logs {found.id} --stream traceback")
        script = env.get("script")
        retry = script if isinstance(script, str) and script else "<script>"
        rprint(f"  [dim]Retry with:[/dim] molab run {retry} --resume")
    rprint(f"  Created: {found.metadata.created_at}")
    profile = env.get("profile")
    if isinstance(profile, str) and profile:
        rprint(f"  Profile: [cyan]{profile}[/cyan]")
        config_hash = env.get("config_hash")
        if isinstance(config_hash, str) and config_hash:
            rprint(f"  Config hash: {config_hash[:12]}…")
        if env.get("config"):
            rprint(f"  Config: {json.dumps(env['config'], default=str)}")
    rprint(f"  Parameters: {json.dumps(found.parameters, default=str)}")
    if found.inputs:
        rprint(f"  Inputs: {', '.join(found.inputs)}")
    if found.executions:
        rprint("  Attempts:")
        for record in found.executions[-5:]:
            rprint(
                f"    {record.id}  {record.mode.value:9} {record.status.value:11} "
                f"{record.started_at or ''}  {rel_path(ws, found.execution_dir(record.id))}"
            )


@run_app.command("logs")
def run_logs(
    run: RunArgument,
    execution: ExecutionOption = None,
    stream: Annotated[
        str, typer.Option("--stream", help="run (run.log), stdout, stderr or traceback.")
    ] = "run",
    tail: Annotated[int, typer.Option("--tail", "-n", help="Last N lines; 0 for all.")] = 100,
    target_spec: TargetOption = ".",
) -> None:
    """Print an attempt's log, stdout, stderr or traceback (default: the newest attempt)."""
    from molab.fs.window import read_text_window
    from molab.workspace.execution_fields import ATTEMPT_LOGS

    if stream not in ATTEMPT_LOGS:
        fail(f"--stream is one of {', '.join(ATTEMPT_LOGS)}, got {stream!r}")
    ws = open_ws(target_spec)
    found = run_of(ws, run)
    if not found.executions:
        fail(f"run {found.id} has no attempt yet")
    attempt = execution or found.executions[-1].id
    if attempt not in {record.id for record in found.executions}:
        names = ", ".join(record.id for record in found.executions)
        fail(f"run {found.id} has no attempt {attempt!r}", hint=f"Attempts: {names}")
    path = found.execution_dir(attempt) / ATTEMPT_LOGS[stream]
    if not ws.fs.exists(path):
        fail(f"{attempt} wrote no {ATTEMPT_LOGS[stream]}")
    window = read_text_window(ws.fs, path, max_bytes=8 << 20)
    lines = window.text.splitlines()
    typer.echo("\n".join(lines[-tail:] if tail > 0 else lines))


@run_app.command("reconcile")
def run_reconcile(
    run: RunArgument, execution: ExecutionOption = None, target_spec: TargetOption = "."
) -> None:
    """Bring one of the run's remote attempts home now (default: the newest).

    Every status read does this for a queued attempt. This also brings home a
    cancelled attempt that ``Run.cancel`` sealed before it came home, once its
    job has ended, and removes its job files from the target.
    """
    from molab.plugins.submit_molq.submit import reconcile_submission

    found = run_of(open_ws(target_spec), run)
    if not found.executions:
        rprint(f"[yellow]Run {found.id} has no attempt — nothing to bring home.[/yellow]")
        return
    try:
        outcome = reconcile_submission(
            found, execution or found.executions[-1].id, cancelled_away=True
        )
    except KeyError as exc:
        fail(f"run {found.id} has no attempt {exc}")
    if outcome.error is not None:
        fail(str(outcome.error))
    rprint(f"[green]OK[/green] {found.id} {outcome.record.id}: {outcome.record.status.value}")


@run_app.command("resolve")
def run_resolve(
    run: RunArgument,
    undo: Annotated[bool, typer.Option("--undo", help="Open the attempt again instead.")] = False,
    by: Annotated[
        str | None, typer.Option("--by", help="Who resolves it; default: your user name.")
    ] = None,
    as_json: JsonOption = False,
    target_spec: TargetOption = ".",
) -> None:
    """Mark a failed or interrupted run resolved (it leaves Needs attention; its status stays)."""
    import getpass

    from molab.workspace.history import AgentRef
    from molab.workspace.lifecycle_ops import resolve_run
    from molab.workspace.run_attention import run_state

    ws = open_ws(target_spec)
    found = run_of(ws, run)
    reconcile(found)
    who = by or getpass.getuser()
    try:
        resolve_run(found, agent=AgentRef(id=who, type="person", name=who), undo=undo)
    except ValueError as exc:
        fail(str(exc))
    if as_json:
        emit_json({"id": found.id, **_state_json(run_state(found))})
        return
    verb = "reopened" if undo else "resolved"
    rprint(f"[green]OK[/green] {verb} {found.name}  [dim]{found.id}[/dim]")


@run_app.command("figure")
def run_figure(run: RunArgument, name: str, source: Path, target_spec: TargetOption = ".") -> None:
    """Keep a Vega-Lite JSON figure on the run. Use - for stdin."""
    import sys

    found = run_of(open_ws(target_spec), run)
    try:
        text = sys.stdin.read() if str(source) == "-" else source.read_text(encoding="utf-8")
        path = found.figure(name, json.loads(text))
    except (ValueError, OSError) as exc:
        fail(str(exc))
    rprint(f"Kept {path.name}")


@run_app.command("ingest-metrics")
def run_ingest_metrics(run: RunArgument, target_spec: TargetOption = ".") -> None:
    """Read solver logs of the newest attempt into its metrics.mlp.jsonl (additive).

    The source logs are untouched; the readers are the ``molcrafts.metric_readers``
    entry points plus the project's own (``molab project readers``).
    """
    from molab.plugins.metrics_ingest.project_readers import ingest_attempt

    found = run_of(open_ws(target_spec), run)
    if not found.executions:
        fail(f"run {found.id} has no attempt to ingest")
    result = ingest_attempt(found, found.executions[-1].id)
    formats = ", ".join(f"{name}={count}" for name, count in result.ingested.items())
    rprint(
        f"[green]OK[/green] ingest-metrics run={found.id} "
        f"records={result.records} skips={len(result.skipped)}"
        + (f" ({formats})" if formats else "")
    )
    for skip in result.skipped:
        rprint(f"  [dim]skip[/dim] {skip.format}: {skip.path.name} — {skip.reason}")


@run_app.command("harvest")
def run_harvest(
    run: RunArgument,
    narrative: Annotated[str, typer.Argument(help="What the run's outcome means.")],
    of: Annotated[
        str, typer.Option("--of", help="The class to harvest into; an unknown name lists them.")
    ] = "Finding",
    created_by: Annotated[str, typer.Option("--created-by")] = "cli",
    target_spec: TargetOption = ".",
) -> None:
    """Harvest a terminal run into a sourced knowledge document (Finding by default)."""
    from molab.knowledge.concepts import HARVEST_TARGETS

    found = run_of(open_ws(target_spec), run)
    cls = HARVEST_TARGETS.get(of)
    if cls is None:
        fail(f"harvest --of must be one of {', '.join(HARVEST_TARGETS)} (got {of!r}).")
    try:
        item = cls.harvest(found, narrative=narrative, created_by=created_by)
    except ValueError as exc:
        fail(str(exc))
    rprint(f"[green]OK[/green] Harvested {type(item).__name__}: {item.name}")
