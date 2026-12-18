"""``molab runs adopt`` — record a job that ran outside molab as a sealed attempt."""

from __future__ import annotations

from pathlib import Path
from typing import TYPE_CHECKING, Annotated

import typer

from molab.cli._address import ExperimentOption, ProjectOption, experiment_of, open_ws
from molab.cli._common import rprint
from molab.cli._out import emit_json, err_console
from molab.cli._target import TargetOption
from molab.cli.workspace.runs_cmd import parse_params as _parse_params
from molab.cli.workspace.runs_cmd import run_app

if TYPE_CHECKING:
    from molab.workspace import Run
    from molab.workspace.domain import Execution


def _agent_ref(spec: str | None):
    """``--created-by``: ``TYPE:ID`` (person, software, workflow, executor) or a bare person id."""
    from molab.workspace.history import AgentRef

    if spec is None:
        return None
    kind, sep, ident = spec.partition(":")
    if sep and kind in {"person", "software", "workflow", "executor", "system"} and ident:
        return AgentRef(id=ident, type=kind, name=ident)
    return AgentRef(id=spec, type="person", name=spec)


def _file_mtimes(paths: list[Path]) -> list[float]:
    """Modification times of the files in *paths*, a directory standing for its files.

    A directory's own mtime is never a job time: it changes whenever an entry
    is added, renamed or removed, so moving the files in (or pruning one)
    stamps it with the moment of adoption.
    """
    stamps: list[float] = []
    for path in paths:
        if path.is_dir():
            stamps.extend(child.stat().st_mtime for child in path.rglob("*") if child.is_file())
        elif path.is_file():
            stamps.append(path.stat().st_mtime)
    return stamps


def _moved_times(
    paths: list[Path], ended_by: list[Path] | None = None
) -> tuple[float, float] | None:
    """Earliest file mtime among *paths*, and the latest among *ended_by*.

    The end comes from what the job wrote (products, logs, scheduler output),
    not from the scripts that ran it: a script is often edited, or written,
    after the job ended, which made an adopted run last until the adoption.
    With nothing in *ended_by*, every file counts. The end is never before
    the start.
    """
    stamps = _file_mtimes(paths)
    if not stamps:
        return None
    ends = _file_mtimes(ended_by) if ended_by else []
    start = min(stamps)
    end = max(ends) if ends else max(stamps)
    return start, max(start, end)


def _iso(value: str, flag: str):
    from datetime import datetime

    try:
        parsed = datetime.fromisoformat(value)
    except ValueError:
        err_console.print(f"[red]Error:[/red] {flag} is not an ISO time: {value!r}")
        raise typer.Exit(2) from None
    return parsed if parsed.tzinfo is not None else parsed.astimezone()


@run_app.command("adopt")
def run_adopt(
    run_id: Annotated[
        str,
        typer.Argument(
            help="The run: its id, ref or directory; with -e, its directory name in that "
            "experiment (created with --params when it does not exist yet)."
        ),
    ],
    project_id: ProjectOption = None,
    experiment_id: ExperimentOption = None,
    status: Annotated[
        str,
        typer.Option(
            "--status",
            help="How the job ended: succeeded, stopped (finished, goal not met), failed, "
            "cancelled, interrupted.",
        ),
    ] = "succeeded",
    reason: Annotated[
        str | None,
        typer.Option("--reason", help="Why a stopped job stopped, in one sentence."),
    ] = None,
    started: Annotated[
        str | None, typer.Option("--started", help="ISO start time; default: earliest mtime.")
    ] = None,
    finished: Annotated[
        str | None, typer.Option("--finished", help="ISO end time; default: latest mtime.")
    ] = None,
    product: Annotated[
        list[str] | None,
        typer.Option("--product", help="TASK=PATH: what a task wrote; moved into out/TASK/."),
    ] = None,
    job: Annotated[
        list[Path] | None,
        typer.Option("--job", help="Scheduler script / stdout / stderr; moved into jobs/."),
    ] = None,
    log: Annotated[
        Path | None, typer.Option("--log", help="The job's own log; moved in as run.log.")
    ] = None,
    job_id: Annotated[
        list[str] | None, typer.Option("--job-id", help="Scheduler job id (repeatable).")
    ] = None,
    source: Annotated[
        list[Path] | None,
        typer.Option(
            "--source", help="A script the job ran; copied into source/, the original stays."
        ),
    ] = None,
    tracked: Annotated[
        Path | None,
        typer.Option(
            "--from",
            help="A molab.track() directory: its stdout/stderr, metrics and staged "
            "artifacts; its track.json gives the default times.",
        ),
    ] = None,
    created_by: Annotated[
        str | None,
        typer.Option(
            "--created-by", help="Who adopts it: TYPE:ID (e.g. software:claude) or a name."
        ),
    ] = None,
    params: Annotated[
        str | None,
        typer.Option(
            "--params", help="JSON or file: create the run first when RUN does not exist."
        ),
    ] = None,
    mode: Annotated[
        str,
        typer.Option(
            "--mode",
            help="How this attempt relates to earlier ones: initial, rerun, resume, reproduce.",
        ),
    ] = "initial",
    json_out: Annotated[bool, typer.Option("--json", help="Print the result as JSON.")] = False,
    target_spec: TargetOption = ".",
) -> None:
    """Record a finished job that ran outside molab as a sealed attempt, moving its files in.

    The record says ``observed: false``: molab holds what was handed over, not
    what it saw run, so no Milestone check is measured from it. A succeeded
    job is adopted with the script that ran it (``--source``, or ``--from``).

    Products move into the run's next ``executions/eNN/out/<task>/``,
    scheduler files into ``jobs/`` and the log becomes ``run.log``: renamed on
    one filesystem, copied and then removed from another (``/tmp``, scratch).
    Scripts are copied into ``source/`` and stay where they are. ``--from DIR``
    folds a ``molab.track()`` directory: ``stdout.log`` / ``stderr.log`` and
    ``metrics.mlp.jsonl`` at the attempt root, and registers staged files
    as assets. With ``-e`` and ``--params``, a run with those parameters and
    no attempt is reused, else one is created; a run created for an
    adoption that fails is deleted again, so a retry does not leave
    ``<name>-2`` beside it. ``--mode`` is ``initial`` for the run's first attempt. A later
    one is ``rerun``, ``resume``, or ``reproduce``, under the same rules as
    ``molab run``.
    """
    from molab.workspace.domain import ExecutionMode, ExecutionStatus
    from molab.workspace.tracking_staging import TrackedDirectory, read_tracked

    try:
        state = ExecutionStatus(status)
    except ValueError:
        err_console.print(f"[red]Error:[/red] unknown status {status!r}")
        raise typer.Exit(2) from None
    if state in {ExecutionStatus.QUEUED, ExecutionStatus.RUNNING, ExecutionStatus.FINALIZING}:
        err_console.print(f"[red]Error:[/red] a job is adopted once it ended, not {status!r}")
        raise typer.Exit(2)
    if reason is not None and state != ExecutionStatus.STOPPED:
        err_console.print("[red]Error:[/red] --reason goes with --status stopped")
        raise typer.Exit(2)
    if state == ExecutionStatus.SUCCEEDED and not source and tracked is None:
        err_console.print(
            "[red]Error:[/red] a succeeded job is adopted with the script that ran it: "
            "pass --source FILE (repeatable), or --from a molab.track() directory"
        )
        raise typer.Exit(2)
    products: dict[str, list[str]] = {}
    for spec in product or []:
        task, sep, path = spec.partition("=")
        if not sep or not task or not path:
            err_console.print(f"[red]Error:[/red] --product takes TASK=PATH, got {spec!r}")
            raise typer.Exit(2)
        products.setdefault(task, []).append(path)
    moved = [Path(path) for paths in products.values() for path in paths]
    moved += [*(job or []), *([log] if log else [])]
    # What the job wrote: the end time comes from these, never from its scripts.
    written = list(moved)
    moved += [*(source or [])]
    for path in moved:
        if not path.exists():
            err_console.print(f"[red]Error:[/red] {path} does not exist")
            raise typer.Exit(1)
    layout: TrackedDirectory | None = None
    if tracked is not None:
        try:
            layout = read_tracked(tracked)
        except (FileNotFoundError, ValueError) as exc:
            err_console.print(f"[red]Error:[/red] --from: {exc}")
            raise typer.Exit(1) from None
        moved += layout.files()
        written += layout.files()
    times = _moved_times(moved, written)
    from datetime import UTC, datetime

    # Explicit flags win; then the tracked directory's own record; then mtimes.
    started_at = (
        _iso(started, "--started")
        if started
        else (layout.started_at if layout is not None else None)
        or (datetime.fromtimestamp(times[0], UTC) if times is not None else None)
    )
    finished_at = (
        _iso(finished, "--finished")
        if finished
        else (layout.finished_at if layout is not None else None)
        or (datetime.fromtimestamp(times[1], UTC) if times is not None else None)
    )
    if started_at is None or finished_at is None:
        err_console.print(
            "[red]Error:[/red] nothing to take times from; pass --started and --finished"
        )
        raise typer.Exit(2)

    try:
        attempt_mode = ExecutionMode(mode)
    except ValueError:
        names = ", ".join(item.value for item in ExecutionMode)
        err_console.print(f"[red]Error:[/red] --mode must be one of {names}, got {mode!r}")
        raise typer.Exit(2) from None

    def adopt(run: Run) -> Execution:
        return run.adopt_execution(
            status=state,
            started_at=started_at,
            finished_at=finished_at,
            mode=attempt_mode,
            # One path per task keeps adopt's rule: a directory becomes out/TASK/.
            products={
                task: paths[0] if len(paths) == 1 else list(paths)
                for task, paths in products.items()
            },
            jobs=[str(p) for p in job or []],
            log=str(log) if log else None,
            source=[str(p) for p in source or []],
            executor={"job_ids": list(job_id)} if job_id else None,
            outcome_reason=reason,
            created_by=_agent_ref(created_by),
            tracked=tracked,
        )

    ws = open_ws(target_spec)
    created = False
    try:
        if experiment_id is None:
            if params is not None:
                err_console.print(
                    "[red]Error:[/red] --params creates a run: name its experiment with -e"
                )
                raise typer.Exit(2)
            from molab.cli._address import run_of

            run = run_of(ws, run_id)
            execution = adopt(run)
        else:
            experiment = experiment_of(ws, project_id, experiment_id)
            if experiment.has_run(run_id):
                run = experiment.get_run(run_id)
                execution = adopt(run)
            elif params is not None:
                # Reuses a run with these parameters and no attempt; a run it
                # creates is deleted again if the adoption fails.
                run, execution, created = experiment.adopt_run(_parse_params(params), adopt)
            else:
                err_console.print(
                    f"[red]Error:[/red] run {run_id!r} not found in {experiment.name!r}; "
                    "pass --params to create it"
                )
                raise typer.Exit(1)
    except (OSError, ValueError, NotImplementedError) as exc:
        err_console.print(f"[red]Error:[/red] {exc}")
        raise typer.Exit(1) from None
    root = Path(str(ws.resolve()))
    run_rel = Path(str(run.resolve())).relative_to(root).as_posix()
    payload = {
        "run": run_rel,
        "run_id": run.id,
        "run_created": created,
        "execution_id": execution.id,
        "path": f"{run_rel}/executions/{execution.id}",
        "status": execution.status.value,
        "outcome_reason": execution.outcome_reason,
        "mode": execution.mode.value,
        "observed": execution.observed,
        "started_at": execution.started_at.isoformat() if execution.started_at else None,
        "finished_at": execution.finished_at.isoformat() if execution.finished_at else None,
    }
    if json_out:
        emit_json(payload)
        return
    rprint(f"[green]OK[/green] adopted {payload['path']} ({payload['status']})")
    if created:
        rprint(f"  created run {run_rel}")


#: How close to the seal an end must be to count as "the moment of adoption".
_ADOPTION_WINDOW_S = 600.0


def _adopted_job_times(attempt_dir: Path, execution: Execution) -> tuple[float, float] | None:
    """The job times an adopted attempt's own files give, by ``adopt``'s rule.

    The files are those ``adopt`` moved in (its ``adopted`` evidence) plus the
    ``source/`` snapshot: the start is the earliest of them all, the end the
    latest of what the job wrote (everything but ``source/``). A file changed
    after the attempt was sealed is not the job's and is left out.
    """
    from molab.workspace.domain import ADOPTED_EVIDENCE_KIND

    adopted = [
        attempt_dir / ref.rel_path
        for ref in execution.evidence
        if ref.kind == ADOPTED_EVIDENCE_KIND
    ]
    written = [path for path in adopted if Path(path).relative_to(attempt_dir).parts[0] != "source"]
    sealed = execution.sealed_at.timestamp() if execution.sealed_at else float("inf")

    def stamps(paths: list[Path]) -> list[float]:
        return [stamp for stamp in _file_mtimes(paths) if stamp <= sealed]

    every = stamps([*adopted, attempt_dir / "source"])
    ends = stamps(written)
    if not every or not ends:
        return None
    start = min(every)
    return start, max(start, max(ends))


@run_app.command("retime")
def run_retime(
    run_ids: Annotated[
        list[str] | None,
        typer.Argument(help="Runs whose adopted attempts to retime. Omit to use -e with --all."),
    ] = None,
    project_id: ProjectOption = None,
    experiment_id: ExperimentOption = None,
    all_runs: Annotated[
        bool, typer.Option("--all", help="Every run of the experiment (-e).")
    ] = False,
    dry_run: Annotated[
        bool, typer.Option("--dry-run", help="Show the corrected times; write nothing.")
    ] = False,
    json_out: Annotated[bool, typer.Option("--json", help="Machine-readable output.")] = False,
    target_spec: TargetOption = ".",
) -> None:
    """Correct adopted attempts that end at the moment they were adopted.

    An attempt ``molab runs adopt`` recorded takes its times from file mtimes.
    Before the rule was fixed, a product directory's own mtime and the
    ``--source`` scripts set the end, so an adopted job seemed to run until it
    was adopted. An attempt with that mark (an end within ten minutes of its
    seal, after the newest file the job wrote) gets the end its files give;
    nothing else of the sealed record changes. An end given with
    ``--finished`` is kept, and attempts molab ran itself are skipped.
    """
    from datetime import UTC, datetime

    from molab.cli.workspace.runs_cancel import _find
    from molab.workspace.domain import ADOPTED_EVIDENCE_KIND

    ws = open_ws(target_spec)
    if run_ids:
        scope = experiment_of(ws, project_id, experiment_id) if experiment_id else None
        runs = []
        for spec in run_ids:
            found = _find(ws, spec, scope)
            if found is None:
                err_console.print(f"[red]Error:[/red] run {spec!r} not found")
                raise typer.Exit(1)
            runs.append(found)
    elif experiment_id and all_runs:
        runs = experiment_of(ws, project_id, experiment_id).list_runs()
    else:
        err_console.print("[red]Error:[/red] name runs, or an experiment with -e and --all")
        raise typer.Exit(2)

    rows: list[dict[str, object]] = []
    for run in runs:
        repo = run._execution_repository()
        for execution in run.executions:
            if not execution.sealed or not any(
                ref.kind == ADOPTED_EVIDENCE_KIND for ref in execution.evidence
            ):
                continue
            row: dict[str, object] = {
                "run_id": run.id,
                "run": Path(str(run.resolve())).name,
                "execution_id": execution.id,
                "started_at": execution.started_at.isoformat() if execution.started_at else None,
                "finished_at": execution.finished_at.isoformat() if execution.finished_at else None,
            }
            times = _adopted_job_times(Path(repo.execution_dir(execution.id)), execution)
            if times is None:
                row["outcome"] = "no files to read"
                rows.append(row)
                continue
            end = datetime.fromtimestamp(times[1], UTC)
            start = execution.started_at or datetime.fromtimestamp(times[0], UTC)
            recorded = execution.finished_at
            # Only the old rule's mark is corrected: an end at the moment of
            # adoption, after the job's last file. An end given with
            # --finished (or read from a log) is the caller's and stays, even
            # where file mtimes disagree (files copied, not moved, carry the
            # copy's time).
            stamped = (
                recorded is not None
                and execution.sealed_at is not None
                and abs((execution.sealed_at - recorded).total_seconds()) <= _ADOPTION_WINDOW_S
                and (recorded - end).total_seconds() > _ADOPTION_WINDOW_S
            )
            row["new_started_at"] = start.isoformat()
            row["new_finished_at"] = end.isoformat()
            if execution.finished_at == end:
                row["outcome"] = "unchanged"
            elif not stamped:
                row["outcome"] = "kept"
            elif dry_run:
                row["outcome"] = "would retime"
            else:
                try:
                    repo.retime_adopted(execution.id, started_at=start, finished_at=end)
                except ValueError as exc:
                    row["outcome"] = f"refused: {exc}"
                else:
                    row["outcome"] = "retimed"
            rows.append(row)

    if json_out:
        emit_json({"dry_run": dry_run, "attempts": rows})
        return
    if not rows:
        rprint("No adopted attempts in these runs.")
        return
    for row in rows:
        new = (
            f" → {row['new_started_at']} … {row['new_finished_at']}"
            if "new_finished_at" in row
            else ""
        )
        rprint(
            f"{row['outcome']:>14}  {row['run']} {row['execution_id']}  "
            f"{row['started_at']} … {row['finished_at']}{new}"
        )
