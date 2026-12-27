"""``molab run`` — execute or submit an experiment's runs."""

from __future__ import annotations

import subprocess
import sys
from collections.abc import Mapping
from datetime import datetime
from pathlib import Path
from typing import TYPE_CHECKING, Annotated

import typer
from pydantic import ValidationError
from rich.markup import escape

from molab._typing import JSONValue
from molab.cli._app import app
from molab.cli._common import rprint
from molab.cli._out import err_console
from molab.cli._target import TargetOption, resolve_workspace_target
from molab.profile import ProfileConfig
from molab.workspace.job_request import JobRequest
from molab.workspace.target import LocalTarget

from .dispatch import (
    RunHandler,
    _apply_overrides,
    _dispatch_runs,
    _make_local_inprocess_handler,
    _resolve_profile,
    _watch_path_for,
)

if TYPE_CHECKING:
    from molab.workspace.experiment import Experiment
    from molab.workspace.models import ComputeTarget
    from molab.workspace.project import Project
    from molab.workspace.run import Run


_SCRIPT_ARG = Annotated[
    Path,
    typer.Argument(
        help="Python script with me.entry(ws) call.",
        exists=True,
        file_okay=True,
        dir_okay=False,
        readable=True,
        resolve_path=True,
    ),
]


def _spawn_background_local_run(
    *,
    script: Path,
    target_path: Path,
    config: Path | None,
    profile: str | None,
    overrides: list[str],
    resume: bool,
    rerun: bool,
    fresh: bool = False,
    selected_tasks: tuple[str, ...] = (),
    run_selectors: tuple[str, ...] = (),
    extra_args: tuple[str, ...] = (),
) -> None:
    """Spawn a detached local ``molab run`` worker for long-running jobs."""
    from molab.workspace.machine import BACKGROUND_LOGS, machine_path

    log_dir = machine_path(target_path, BACKGROUND_LOGS)
    log_dir.mkdir(parents=True, exist_ok=True)
    stamp = datetime.now().strftime("%Y%m%d-%H%M%S")
    log_path = log_dir / f"{script.stem}-{stamp}.log"
    cmd = [
        sys.executable,
        "-c",
        "from molab.cli import app; app()",
        "run",
        str(script),
        "--local",
        "-t",
        str(target_path),
    ]
    if config is not None:
        cmd.extend(["--config", str(config)])
    if profile is not None:
        cmd.extend(["--profile", profile])
    for item in overrides:
        cmd.extend(["--override", item])
    if resume:
        cmd.append("--resume")
    if rerun:
        cmd.append("--rerun")
    if fresh:
        cmd.append("--fresh")
    for name in selected_tasks:
        cmd.extend(["--task", name])
    for selector in run_selectors:
        cmd.extend(["--run", selector])
    cmd.extend(extra_args)

    with log_path.open("ab") as log:
        process = subprocess.Popen(
            cmd,
            cwd=Path.cwd(),
            stdout=log,
            stderr=subprocess.STDOUT,
            start_new_session=True,
        )
    rprint(f"[green]OK[/green] background run started pid={process.pid}")
    rprint(f"[dim]Log: {log_path}[/dim]")


def _select_backend(
    *,
    target_path: Path,
    local: bool,
    scheduler: str | None,
    target_cli: str | None,
) -> tuple[ComputeTarget | None, str | None, bool]:
    """Resolve the execution backend from the mutually exclusive flags.

    Returns ``(selected_target, selected_scheduler, is_local)``.
    """
    backend_flags = sum(1 for f in (local, scheduler is not None, target_cli is not None) if f)
    if backend_flags > 1:
        err_console.print(
            "[red]Error:[/red] Specify at most one backend flag (--local, --scheduler, --target)."
        )
        raise typer.Exit(1)

    selected_target = None
    if target_cli is not None:
        from molab.workspace import Workspace

        ws = Workspace(target_path)
        try:
            selected_target = ws.get_target(target_cli)
        except KeyError as exc:
            err_console.print(f"[red]{exc}[/red] — see `molab target list`.")
            raise typer.Exit(1) from exc

    if selected_target is not None:
        from molab.workspace.targets import target_definition

        selected_scheduler = (
            str(target_definition(selected_target)["scheduler"])
            if selected_target.cluster_id
            else None
        )
    else:
        selected_scheduler = scheduler
    is_local = selected_scheduler is None and selected_target is None
    return selected_target, selected_scheduler, is_local


def _profile_mode_label(profile_cfg: ProfileConfig, backend: str) -> str:
    profile_label = (
        f"[cyan]{profile_cfg.name}[/cyan]" if profile_cfg.name else "[dim](defaults)[/dim]"
    )
    return f"{backend} profile={profile_label}"


def _dry_run_or_refuse(
    script: Path, *, json_out: bool, target_spec: str, execution_flags: Mapping[str, bool]
) -> None:
    """``--dry-run``: the write-nothing preview, refused next to a flag that would execute."""
    given = [flag for flag, on in execution_flags.items() if on]
    if given:
        err_console.print(
            f"[red]Error:[/red] --dry-run previews a plain run; drop {', '.join(given)}."
        )
        raise typer.Exit(2)
    from molab.cli.workspace.dry_run import dry_run

    dry_run(script, json_out=json_out, target_spec=target_spec)


def _failure_detail(run: Run) -> str | None:
    """One line naming the latest attempt's recorded error and its evidence.

    Args:
        run: A run this invocation dispatched.

    Returns:
        ``None`` when the run has no attempt. Otherwise the evidence
        directory, prefixed by ``type: message`` when the latest attempt
        recorded an error. Missing keys print as ``?``.
    """
    if not run.executions:
        return None
    latest = run.executions[-1]
    evidence = f"Execution evidence under {run.execution_dir(latest.id)}"
    err = latest.error
    if not err:
        return evidence
    kind = err.get("type", "?")
    message = err.get("message", "?")
    return f"{kind}: {message} ({evidence})"


def _report_local_results(dispatched: list[tuple[Run, str]], continue_verb: str | None) -> None:
    """Print an honest terminal-status summary and set the process exit code.

    Each dispatched run is judged by :attr:`Run.status_label`, the latest
    attempt's status — the attempt this invocation created. A successful
    resume after an earlier failure therefore exits 0. Skipped runs never
    enter *dispatched*.

    Args:
        dispatched: ``(run, execution_id)`` for each attempt this invocation
            started.
        continue_verb: ``None`` (plain run), ``"resume"`` or ``"rerun"``.

    Raises:
        typer.Exit: Exit code 1 when any dispatched run's latest attempt did
            not succeed.
    """
    verb = {"resume": "resumed", "rerun": "reran"}.get(continue_verb or "", "completed")
    if not dispatched:
        rprint(f"\n[dim]No runs {verb}.[/dim]")
        return
    failed = [
        mol_run for mol_run, _execution_id in dispatched if mol_run.status_label != "succeeded"
    ]
    if failed:
        rprint("")
        for mol_run in failed:
            rprint(f"  [red]x[/red] run={mol_run.id}  status={mol_run.status_label}")
            detail = _failure_detail(mol_run)
            if detail is not None:
                rprint(f"    [dim]{detail}[/dim]")
        rprint(f"\n[red]FAILED[/red] {len(failed)} of {len(dispatched)} runs did not succeed.")
        rprint(
            "[dim]Retry: molab run <script> --resume (continue), --rerun --task NAME "
            "(one node, from its recorded inputs) or --rerun (from the top).[/dim]"
        )
        raise typer.Exit(1)
    rprint(f"\n[green]OK[/green] {len(dispatched)} runs {verb}.")


def _run_local_inprocess(
    *,
    script: Path,
    profile_cfg: ProfileConfig,
    continue_verb: str | None,
    target_path: Path,
    explicit_ws: bool,
    fresh: bool = False,
    selected_tasks: tuple[str, ...] = (),
    task_executor: Mapping[str, JSONValue] | None = None,
    run_selectors: tuple[str, ...] = (),
) -> None:
    """Execute the run plan in-process, with a progress bar.

    Each attempt is judged by the id the dispatcher handed its handler, so
    the handler is wrapped to collect ``(run, execution_id)`` as it runs.
    """
    mode_label = _profile_mode_label(profile_cfg, "[green]local[/green]")
    execute_one = _make_local_inprocess_handler()
    dispatched: list[tuple[Run, str]] = []

    def _collecting_handler(
        run_script: Path,
        mol_run: Run,
        experiment: Experiment,
        project: Project,
        /,
        *,
        execution_id: str,
    ) -> None:
        execute_one(run_script, mol_run, experiment, project, execution_id=execution_id)
        dispatched.append((mol_run, execution_id))

    _dispatch_runs(
        script=script,
        profile_cfg=profile_cfg,
        continue_verb=continue_verb,
        workspace=target_path,
        explicit_workspace=explicit_ws,
        run_handler=_collecting_handler,
        mode_label=mode_label,
        show_progress=True,
        fresh=fresh,
        selected_tasks=selected_tasks,
        task_executor=task_executor,
        run_selectors=run_selectors,
    )
    _report_local_results(dispatched, continue_verb)


def _submit_to_scheduler(
    *,
    script: Path,
    profile_cfg: ProfileConfig,
    continue_verb: str | None,
    target_path: Path,
    explicit_ws: bool,
    selected_target: ComputeTarget | None,
    selected_scheduler: str | None,
    cluster: str | None,
    block: bool,
    job: JobRequest | None = None,
    fresh: bool = False,
    selected_tasks: tuple[str, ...] = (),
    task_executor: Mapping[str, JSONValue] | None = None,
    run_selectors: tuple[str, ...] = (),
) -> None:
    """Submit the run plan through molq and report (or monitor) the result."""
    from molq import MolqError

    from molab.plugins.submit_molq.metadata import supported_schedulers
    from molab.plugins.submit_molq.submit import SubmitHandler

    available_schedulers = supported_schedulers()
    if available_schedulers and selected_scheduler not in available_schedulers:
        supported_text = ", ".join(available_schedulers)
        err_console.print(
            f"[red]Error:[/red] Unsupported molq scheduler: {selected_scheduler!r}. Available: {supported_text}"
        )
        raise typer.Exit(1)

    assert selected_scheduler is not None
    try:
        handler: RunHandler = SubmitHandler(
            scheduler=selected_scheduler, cluster=cluster, job=job, target=selected_target
        )
    except ValueError as exc:
        err_console.print(f"[red]Error:[/red] {exc}")
        raise typer.Exit(1) from None
    mode_label = _profile_mode_label(profile_cfg, f"[magenta]{selected_scheduler}[/magenta]")

    try:
        n, submitted = _dispatch_runs(
            script=script,
            profile_cfg=profile_cfg,
            continue_verb=continue_verb,
            workspace=target_path,
            explicit_workspace=explicit_ws,
            run_handler=handler,
            mode_label=mode_label,
            fresh=fresh,
            require_recoverable=True,
            selected_tasks=selected_tasks,
            task_executor=task_executor,
            run_selectors=run_selectors,
        )
    except MolqError as exc:
        # The rest of the plan would be refused for the same reason.
        if exc.outcome == "unknown":
            err_console.print(
                f"[yellow]Not confirmed:[/yellow] {escape(str(exc))}\n"
                "The job may exist. `molab runs list` asks the scheduler again; "
                "it is never submitted twice."
            )
        else:
            err_console.print(f"[red]Not submitted:[/red] {escape(str(exc))}")
        raise typer.Exit(1) from None
    if n == 0:
        verb = {"resume": "resumed", "rerun": "reran"}.get(continue_verb or "", "submitted")
        rprint(f"\n[dim]No runs {verb}.[/dim]")
        return

    watch_arg = _watch_path_for(target_path, submitted)
    if block and submitted:
        from molab.cli.tui import RunMonitor

        rprint(f"\n[dim]Submitted {n} runs. Opening monitor… (press q to close)[/dim]")
        RunMonitor(title=f"{script.stem}  [{mode_label}]").watch(submitted)
        rprint(f"\n[dim]Monitor closed. {n} runs are still executing (if any).[/dim]")
        rprint(f"[dim]Reopen with:  molab workspace monitor -t {watch_arg}[/dim]")
    else:
        verb = {"resume": "resumed", "rerun": "reran"}.get(continue_verb or "", "submitted")
        rprint(f"\n[green]OK[/green] {n} runs {verb}.")
        if submitted:
            rprint(f"[dim]Monitor runs with:  molab workspace monitor -t {watch_arg}[/dim]")


# ── Commands ──────────────────────────────────────────────────────────────────


@app.command()
def run(
    script: _SCRIPT_ARG,
    local: Annotated[
        bool,
        typer.Option(
            "--local", help="Run in-process, no scheduler.", rich_help_panel="Execution Backend"
        ),
    ] = False,
    dry_run: Annotated[
        bool,
        typer.Option(
            "--dry-run",
            help=(
                "Preview, writing nothing: per bound experiment, the workflow, its "
                "tasks and waves, its branches and the run parameter sets."
            ),
        ),
    ] = False,
    json_out: Annotated[
        bool,
        typer.Option("--json", help="With --dry-run: one JSON object per bound experiment."),
    ] = False,
    bg: Annotated[
        bool,
        typer.Option(
            "--bg",
            help="Run local workflows in a detached background process.",
            rich_help_panel="Execution Backend",
        ),
    ] = False,
    scheduler: Annotated[
        str | None,
        typer.Option(
            "--scheduler",
            help="molq scheduler backend (shell, slurm, pbs, lsf).",
            rich_help_panel="Execution Backend",
        ),
    ] = None,
    config: Annotated[
        Path | None,
        typer.Option(
            "--config",
            "-c",
            help="Path to molcfg file.",
            exists=True,
            file_okay=True,
            dir_okay=False,
            readable=True,
            resolve_path=True,
        ),
    ] = None,
    profile: Annotated[str | None, typer.Option("--profile", help="Named molcfg profile.")] = None,
    overrides: Annotated[
        list[str] | None,
        typer.Option("--override", help="Override config key (KEY=VALUE, repeatable)."),
    ] = None,
    resume: Annotated[
        bool,
        typer.Option(
            "--resume",
            help=(
                "Open a new RESUME Execution based on each failed/cancelled run's "
                "latest attempt; completed nodes are seeded from the outputs that "
                "attempt recorded (values/), a failed node re-executes from the "
                "inputs its record shows. Mutually exclusive with --rerun."
            ),
        ),
    ] = False,
    rerun: Annotated[
        bool,
        typer.Option(
            "--rerun",
            help=(
                "Open a new RERUN execution on each finished run, including one "
                "whose latest attempt succeeded (no seed). A run with an active "
                "attempt is skipped. Deterministic tasks may still be served from "
                "the content-addressed cache — add --fresh to bypass cache reads. "
                "Mutually exclusive with --resume."
            ),
        ),
    ] = False,
    tasks: Annotated[
        list[str] | None,
        typer.Option(
            "--task",
            help=(
                "With --rerun: re-execute only this task (repeatable) with the inputs "
                "the latest attempt recorded; every other completed task is seeded "
                "from its record and every task downstream of a selected one is "
                "skipped. Refused, before any attempt is created, when the workflow "
                "has no such task or an upstream it needs has no usable recorded output."
            ),
        ),
    ] = None,
    runs: Annotated[
        list[str] | None,
        typer.Option(
            "--run",
            help=(
                "Dispatch only this run (repeatable): its id or its directory name "
                "(e.g. seed=1), on whatever backend the other flags choose. A name that "
                "matches no run of the script's experiments is refused before anything "
                "is created."
            ),
        ),
    ] = None,
    executor: Annotated[
        str | None,
        typer.Option(
            "--executor",
            help=(
                "How task bodies run: thread (worker threads, the default), process "
                "(worker processes — true parallelism and isolation; the workflow "
                "must be defined at module level) or inline (one at a time on the "
                "engine thread — debugging, thread-bound libraries). Overrides the "
                "workflow's and each task's choice; recorded on the Execution."
            ),
            rich_help_panel="Execution Backend",
        ),
    ] = None,
    max_workers: Annotated[
        int | None,
        typer.Option(
            "--max-workers",
            min=1,
            help="Worker threads / processes at most (process: default CPU count).",
            rich_help_panel="Execution Backend",
        ),
    ] = None,
    fresh: Annotated[
        bool,
        typer.Option(
            "--fresh",
            help=(
                "With --rerun: bypass content-addressed cache reads so every task "
                "body actually re-runs (results are still written back to the cache)."
            ),
        ),
    ] = False,
    cpus: Annotated[
        int | None, typer.Option("--cpus", help="CPU cores per job.", rich_help_panel="HPC Options")
    ] = None,
    mem: Annotated[
        str | None,
        typer.Option("--mem", help="Memory per job (e.g. 8GB).", rich_help_panel="HPC Options"),
    ] = None,
    time: Annotated[
        str | None,
        typer.Option(
            "--time",
            help="Wall-clock time limit (e.g. 12:00:00, 1-12:00:00, 12h, 1h30m).",
            rich_help_panel="HPC Options",
        ),
    ] = None,
    gpus: Annotated[
        int | None, typer.Option("--gpus", help="GPUs per job.", rich_help_panel="HPC Options")
    ] = None,
    gpu_type: Annotated[
        str | None,
        typer.Option(
            "--gpu-type", help="GPU type constraint (e.g. a100).", rich_help_panel="HPC Options"
        ),
    ] = None,
    account: Annotated[
        str | None,
        typer.Option(
            "--account", "-A", help="Account / project name.", rich_help_panel="HPC Options"
        ),
    ] = None,
    cluster: Annotated[
        str | None,
        typer.Option("--cluster", help="molq cluster name.", rich_help_panel="HPC Options"),
    ] = None,
    target_cli: Annotated[
        str | None,
        typer.Option(
            "--compute-target",
            help="Named compute target from workspace.",
            rich_help_panel="Execution Backend",
        ),
    ] = None,
    partition: Annotated[
        str | None,
        typer.Option("--partition", "-p", help="SLURM partition.", rich_help_panel="SLURM Options"),
    ] = None,
    qos: Annotated[
        str | None, typer.Option("--qos", help="SLURM QOS.", rich_help_panel="SLURM Options")
    ] = None,
    queue: Annotated[
        str | None,
        typer.Option(
            "--queue", "-q", help="PBS/LSF queue name.", rich_help_panel="PBS / LSF Options"
        ),
    ] = None,
    block: Annotated[
        bool,
        typer.Option(
            "--block", help="Block and open monitor after submit.", rich_help_panel="HPC Options"
        ),
    ] = False,
    worker_python: Annotated[
        str | None,
        typer.Option(
            "--python",
            help=(
                "Interpreter that runs the worker on the compute node (default: this "
                "process's). Needed when the nodes have another architecture or venv."
            ),
            rich_help_panel="HPC Options",
        ),
    ] = None,
    preamble: Annotated[
        list[str] | None,
        typer.Option(
            "--preamble",
            help="Shell line run in the job before the worker (repeatable): module load …",
            rich_help_panel="HPC Options",
        ),
    ] = None,
    target_spec: TargetOption = ".",
) -> None:
    """Execute the workflow(s) defined by *script*."""
    if dry_run:
        _dry_run_or_refuse(
            script,
            json_out=json_out,
            target_spec=target_spec,
            execution_flags={
                "--bg": bg,
                "--resume": resume,
                "--rerun": rerun,
                "--task": bool(tasks),
                "--run": bool(runs),
                "--fresh": fresh,
            },
        )
        return
    if json_out:
        err_console.print("[red]Error:[/red] --json goes with --dry-run.")
        raise typer.Exit(2)
    # An explicit -ws/--workspace flag (anything other than the "." cwd default)
    # is a strong root override; absence means infer the script's directory.
    explicit_ws = target_spec != "."
    target, _fs = resolve_workspace_target(target_spec)
    if not isinstance(target, LocalTarget):
        # ``molab run`` drives a workflow *in this process* against a local
        # workspace root.  Opening/managing a remote workspace (info, list,
        # cancel, …) is supported via ``-ws cluster:/path``; executing a local
        # script against a remote root still needs a remote-side driver
        # (submit / exec).  Keep the split explicit.
        err_console.print(
            "[red]Error:[/red] ``molab run`` executes the workflow in this process "
            "and requires a local workspace root."
        )
        rprint(
            "  To work with a remote workspace use "
            "[bold]molab workspace info / project / runs … -ws cluster:/path[/bold], "
            "or [bold]molab target exec -ws cluster:/path[/bold] to drive commands on the host."
        )
        raise typer.Exit(1)

    if resume and rerun:
        err_console.print("[red]Error:[/red] --resume and --rerun are mutually exclusive.")
        raise typer.Exit(1)
    if fresh and not rerun:
        err_console.print(
            "[red]Error:[/red] --fresh only applies together with --rerun "
            "(it bypasses cache reads for the new execution)."
        )
        raise typer.Exit(1)
    from molab.workflow._engine.executors import EXECUTORS

    if executor is not None and executor not in EXECUTORS:
        err_console.print(f"[red]Error:[/red] --executor must be one of {', '.join(EXECUTORS)}.")
        raise typer.Exit(1)
    task_executor: dict[str, JSONValue] = {}
    if executor is not None:
        task_executor["task_executor"] = executor
    if max_workers is not None:
        task_executor["task_max_workers"] = max_workers
    selected_tasks = tuple(dict.fromkeys(tasks or ()))
    if selected_tasks and not rerun:
        err_console.print(
            "[red]Error:[/red] --task selects the tasks of a partial rerun and only "
            "applies together with --rerun."
        )
        raise typer.Exit(1)
    continue_verb = "resume" if resume else ("rerun" if rerun else None)
    run_selectors = tuple(dict.fromkeys(runs or ()))

    selected_target, selected_scheduler, is_local = _select_backend(
        target_path=target.path,
        local=local,
        scheduler=scheduler,
        target_cli=target_cli,
    )

    profile_cfg = _resolve_profile(config, profile)
    profile_cfg = _apply_overrides(profile_cfg, overrides or [])

    if bg:
        if not is_local:
            err_console.print("[red]Error:[/red] --bg is only supported for local execution.")
            raise typer.Exit(1)
        _spawn_background_local_run(
            script=script,
            target_path=Path(target.path),
            config=config,
            profile=profile,
            overrides=overrides or [],
            resume=resume,
            rerun=rerun,
            fresh=fresh,
            selected_tasks=selected_tasks,
            run_selectors=run_selectors,
            extra_args=(
                *(("--executor", executor) if executor else ()),
                *(("--max-workers", str(max_workers)) if max_workers else ()),
            ),
        )
        return

    if is_local:
        _run_local_inprocess(
            script=script,
            profile_cfg=profile_cfg,
            continue_verb=continue_verb,
            target_path=target.path,
            explicit_ws=explicit_ws,
            fresh=fresh,
            selected_tasks=selected_tasks,
            task_executor=task_executor,
            run_selectors=run_selectors,
        )
        return

    given = {
        "cpus": cpus,
        "mem": mem,
        "gpus": gpus,
        "gpu_type": gpu_type,
        "time": time,
        "partition": partition if partition is not None else queue,
        "account": account,
        "qos": qos,
        "python": worker_python,
        "preamble": preamble or None,
    }
    try:
        job = JobRequest.model_validate({k: v for k, v in given.items() if v is not None})
    except ValidationError as exc:
        for problem in exc.errors():
            err_console.print(f"[red]Error:[/red] --{problem['loc'][0]}: {problem['msg']}")
        raise typer.Exit(1) from None
    _submit_to_scheduler(
        script=script,
        profile_cfg=profile_cfg,
        continue_verb=continue_verb,
        target_path=target.path,
        explicit_ws=explicit_ws,
        selected_target=selected_target,
        selected_scheduler=selected_scheduler,
        cluster=cluster,
        block=block,
        job=job,
        fresh=fresh,
        selected_tasks=selected_tasks,
        task_executor=task_executor,
        run_selectors=run_selectors,
    )
