"""``molab run``'s dispatcher: which runs an invocation names, and handing each to a backend.

A ``molab run`` resolves its profile (:func:`_resolve_profile`, with
``--set`` overrides), selects the candidate runs of the experiments it names
(:func:`_select_candidate_runs`), creates one Execution per run in the mode
asked for (:func:`_create_dispatch_execution`) and hands each to a
:class:`RunHandler`: the local in-process one here, or the scheduler handler
a plugin supplies. The command itself is :mod:`molab.cli.workspace.run`.
"""

from __future__ import annotations

import traceback
from collections.abc import Mapping
from pathlib import Path
from typing import TYPE_CHECKING, NamedTuple, Protocol

import typer
from rich.progress import BarColumn, Progress, SpinnerColumn, TextColumn, TimeElapsedColumn

from molab._typing import JSONValue
from molab.cli._common import console, reap_zombie_run, rprint
from molab.cli._out import err_console
from molab.profile import MolCfg, ProfileConfig, load_molcfg
from molab.profile.loader import find_default_config
from molab.workflow import default_binding_registry
from molab.workspace.domain import ExecutionMode
from molab.workspace.execution_environment import profile_config_hash
from molab.workspace.models import RunStatus
from molab.workspace.source_snapshot import SourceCaptureError

if TYPE_CHECKING:
    from molab.workspace.experiment import Experiment
    from molab.workspace.project import Project
    from molab.workspace.run import Run
    from molab.workspace.workspace import Workspace


class RunHandler(Protocol):
    """Dispatch one selected run: execute it in-process or submit it.

    The dispatcher creates the run's QUEUED Execution record immediately
    before the call and hands its id as *execution_id*. ``--resume`` creates
    a new RESUME record based on the latest attempt; it does not reopen one.
    The molq ``SubmitHandler`` satisfies this structurally.
    """

    def __call__(
        self,
        script: Path,
        mol_run: Run,
        experiment: Experiment,
        project: Project,
        /,
        *,
        execution_id: str,
    ) -> None: ...


class RunCandidate(NamedTuple):
    """One prospective run of an experiment, before the skip/create rules.

    Attributes:
        existing_run: The run already on disk for this candidate, if any.
        run_params: The run's parameters.
        config_hash: The profile's identity contribution (``None`` for
            declared runs, which are not profile-keyed).
        seed_label: The replica seed shown to the user, if any.
    """

    existing_run: Run | None
    run_params: dict[str, JSONValue]
    config_hash: str | None
    seed_label: str | None


def _coerce_value(raw: str) -> JSONValue:
    if raw.lower() == "true":
        return True
    if raw.lower() == "false":
        return False
    try:
        return int(raw)
    except ValueError:
        pass
    try:
        return float(raw)
    except ValueError:
        pass
    return raw


def _set_nested(d: dict[str, JSONValue], key_path: str, value: JSONValue) -> None:
    parts = key_path.split(".")
    node: dict[str, JSONValue] = d
    for part in parts[:-1]:
        existing = node.get(part)
        if isinstance(existing, dict):
            node = existing
            continue
        new_child: dict[str, JSONValue] = {}
        node[part] = new_child
        node = new_child
    node[parts[-1]] = value


def _apply_overrides(profile_cfg: ProfileConfig, overrides: list[str]) -> ProfileConfig:
    if not overrides:
        return profile_cfg
    data = profile_cfg.to_dict()
    for item in overrides:
        if "=" not in item:
            err_console.print(f"[red]Error:[/red] --set value {item!r} is not in KEY=VALUE format.")
            raise typer.Exit(1)
        key, _, raw = item.partition("=")
        key = key.strip()
        if not key:
            err_console.print(f"[red]Error:[/red] --set value {item!r} has an empty key.")
            raise typer.Exit(1)
        _set_nested(data, key, _coerce_value(raw))
    return ProfileConfig(data, name=profile_cfg.name)


def _resolve_profile(config_path: Path | None, profile: str | None) -> ProfileConfig:
    resolved_path: Path | None
    if config_path is not None:
        resolved_path = config_path
    else:
        resolved_path = find_default_config()
    if resolved_path is None:
        if profile is not None:
            err_console.print(
                f"[red]Error:[/red] --profile {profile!r} was requested but no config file found."
            )
            raise typer.Exit(1)
        return ProfileConfig({}, name=None)
    try:
        cfg: MolCfg = load_molcfg(resolved_path)
    except Exception as exc:
        err_console.print(f"[red]Error:[/red] failed to load config {resolved_path}: {exc}")
        raise typer.Exit(1)  # noqa: B904
    try:
        return cfg.resolve(profile)
    except KeyError as exc:
        err_console.print(f"[red]Error:[/red] {exc}")
        raise typer.Exit(1)  # noqa: B904


def _watch_path_for(workspace_arg: Path | None, submitted: list[Run]) -> str:
    root: Path | None = None
    if workspace_arg is not None:
        root = Path(workspace_arg)
    elif submitted:
        try:
            root = Path(submitted[0].experiment.project.workspace.root)
        except AttributeError:
            root = None
    if root is None:
        return "."
    root = root.resolve()
    cwd = Path.cwd().resolve()
    if root == cwd:
        return "."
    try:
        return str(root.relative_to(cwd))
    except ValueError:
        return str(root)


def _load_script_workspaces(
    script: Path, workspace: Path | None, explicit_workspace: bool
) -> tuple[list[Workspace], Path | None]:
    """Import *script* and collect its ``me.entry()`` workspaces.

    Root precedence: an explicit -ws flag is a STRONG override (wins over a
    script-hardcoded root); otherwise infer the entry-script directory as a
    WEAK override (only fills a rootless Workspace), falling back to cwd.
    """
    from molab.entry import infer_workspace_root, load_workspaces
    from molab.workspace.workspace import set_cli_root_override

    if explicit_workspace and workspace is not None:
        override_path = Path(workspace).resolve()
        set_cli_root_override(override_path, explicit=True)
    else:
        try:
            override_path = infer_workspace_root(script)
        except ValueError:
            override_path = Path.cwd().resolve()
        set_cli_root_override(override_path, explicit=False)
    try:
        workspaces = load_workspaces(script)
    except Exception as exc:
        err_console.print(f"[red]Error importing {script.name}:[/red] {exc}")
        rprint(traceback.format_exc(), end="")
        raise typer.Exit(1)  # noqa: B904
    finally:
        set_cli_root_override(None)

    if not workspaces:
        err_console.print(
            "[red]Error:[/red] No me.entry() call found in script. Add [bold]me.entry(workspace)[/bold] at module level."
        )
        raise typer.Exit(1)
    return workspaces, override_path


def _experiment_candidates(
    exp: Experiment, profile_cfg: ProfileConfig
) -> tuple[list[RunCandidate], bool, int]:
    """Build the prospective run list for one experiment.

    Declared runs (any run without a ``replica`` parameter) are taken as they
    are. Otherwise one candidate per seed is built; its identity is the
    replica params plus :func:`profile_config_hash` of *profile_cfg*, looked up
    through :meth:`Experiment.find_run`. Nothing is created here.

    Args:
        exp: The experiment to dispatch.
        profile_cfg: The active profile.

    Returns:
        ``(candidates, use_declared_runs, total)``.
    """
    # Declared runs are the cells. Replica cells exist only when the
    # experiment has none, so a later profile still gets its own run
    # instead of adopting a previous replica.
    declared_runs = exp.declared_runs()
    use_declared_runs = len(declared_runs) > 0
    total = len(declared_runs) if use_declared_runs else exp.n_replicas

    candidates: list[RunCandidate]
    if use_declared_runs:
        candidates = [RunCandidate(run, dict(run.parameters), None, None) for run in declared_runs]
    else:
        config_hash = profile_config_hash(profile_cfg)
        candidates = []
        for cell in exp.replica_cells():
            run_params = dict(cell)
            seed = run_params["seed"]
            existing = exp.find_run(run_params, config_hash=config_hash)
            candidates.append(RunCandidate(existing, run_params, config_hash, str(seed)))
    return candidates, use_declared_runs, total


def _select_candidate_runs(
    candidates: list[RunCandidate],
    *,
    exp: Experiment,
    continue_verb: str | None,
) -> list[tuple[Run, str]]:
    """Apply the verb-specific skip/create rules and report each decision.

    A plain run creates a missing replica run through
    :meth:`Experiment.ensure_run` with the candidate's ``config_hash``;
    ``--resume`` / ``--rerun`` never create one.

    Args:
        candidates: Output of :func:`_experiment_candidates`.
        exp: The experiment the candidates belong to.
        continue_verb: ``None`` (plain run), ``"resume"`` or ``"rerun"``.

    Returns:
        ``(run, label)`` for every run to dispatch.
    """
    selected_runs: list[tuple[Run, str]] = []
    for existing, run_params, config_hash, seed_label in candidates:
        mol_run = existing
        status = mol_run.status_label if mol_run is not None else RunStatus.PENDING.value
        if mol_run is not None and mol_run.status_summary.active > 0 and reap_zombie_run(mol_run):
            status = RunStatus.FAILED.value
            rprint(
                f"  [yellow]![/yellow] {exp.name}  {mol_run.name} (stale 'running' run reaped -> failed)"
            )
        if continue_verb is not None:
            # Neither verb creates a run. Resume keeps the retryable domain
            # (a failed/cancelled/interrupted attempt, nothing active). Rerun
            # opens a fresh attempt on any finished run, including one whose
            # latest attempt succeeded; a live attempt still blocks it.
            if mol_run is None:
                rprint(f"  [dim]- {exp.id}  seed={seed_label} (no existing run, skipped)[/dim]")
                continue
            if continue_verb == "rerun":
                if not mol_run.executions or mol_run.status_summary.active > 0:
                    rprint(
                        f"  [dim]- {exp.name}  {mol_run.name} ({status}, skipped — "
                        "rerun needs a finished attempt and no active one)[/dim]"
                    )
                    continue
            elif not mol_run.is_retryable:
                rprint(
                    f"  [dim]- {exp.name}  {mol_run.name} ({status}, skipped — "
                    "resume only retries failed/cancelled runs)[/dim]"
                )
                continue
        elif mol_run is not None:
            # plain run: run only what has not run yet (pending).
            # Leave succeeded / running / failed / cancelled alone —
            # retrying a failure is an explicit --resume / --rerun.
            if not mol_run.status_summary.not_started:
                rprint(
                    f"  [dim]- {exp.name}  {mol_run.name} ({status}, skipped — "
                    "use --resume or --rerun to retry)[/dim]"
                )
                continue
        else:
            mol_run = exp.ensure_run(run_params, config_hash=config_hash)
        label_text = f"seed={seed_label}" if seed_label is not None else mol_run.name
        selected_runs.append((mol_run, label_text))
        icon = "[cyan]>[/cyan]" if continue_verb is not None else "[dim]o[/dim]"
        rprint(f"  {icon} {exp.name}  {label_text}")
    return selected_runs


def _create_dispatch_execution(
    mol_run: Run,
    *,
    continue_verb: str | None,
    fresh: bool,
    profile_cfg: ProfileConfig,
    script: Path,
    submit_cwd: str,
    selected_tasks: tuple[str, ...] = (),
    task_executor: Mapping[str, JSONValue] | None = None,
) -> str:
    """Create the QUEUED Execution record one dispatched run will start.

    The only place ``molab run`` creates a record. A plain run opens an
    ``initial`` attempt (only not-started runs are selected); ``--rerun``
    opens a ``rerun`` attempt based on the run's latest one; ``--resume``
    opens a ``resume`` attempt based on that same latest attempt. Completed
    nodes are seeded later, from the predecessor's recorded outputs, by
    ``execution.execute``. ``--rerun --task NAME`` records the selection on
    the attempt (``selected_tasks``): only those tasks execute, from the
    inputs their predecessor recorded.

    Args:
        mol_run: The run about to be dispatched.
        continue_verb: ``None`` (plain run), ``"resume"`` or ``"rerun"``.
        fresh: Record that the attempt bypasses the workflow node cache.
            Ignored for ``--resume``, which always records ``bypass_cache``
            false.
        profile_cfg: The profile the attempt runs under; recorded as its
            ``profile`` / ``config`` / ``config_hash``.
        script: The defining script; recorded as ``environment.script``.
            The attempt captures the experiment's bound entrypoint as its
            source, as every attempt does (``Run._create_execution``).
        submit_cwd: The directory ``molab run`` was invoked from.
        selected_tasks: The tasks a partial ``--rerun`` re-executes.
        task_executor: ``--executor`` / ``--max-workers`` as the record's
            ``executor.task_executor`` / ``executor.task_max_workers``.

    Returns:
        The new attempt's id (``e01``, ``e02``, …).

    The dispatcher admits the attempt first (:func:`_admit`).

    Raises:
        ValueError: The workspace refuses this mode for this run (for
            example a RESUME based on an attempt that already succeeded).
            The dispatcher turns that into a skip.
        typer.Exit: The script's source could not be captured (the attempt
            is sealed FAILED by the workspace and the batch stops).
    """
    if continue_verb == "resume":
        mode = ExecutionMode.RESUME
        based_on: str | None = mol_run.executions[-1].id
        bypass_cache = False
    elif continue_verb == "rerun":
        mode = ExecutionMode.RERUN
        based_on = mol_run.executions[-1].id
        bypass_cache = fresh
    else:
        mode = ExecutionMode.INITIAL
        based_on = None
        bypass_cache = fresh
    entrypoint = script.resolve()
    try:
        record = mol_run._create_execution(
            mode=mode,
            predecessor=based_on,
            bypass_cache=bypass_cache,
            profile_config=profile_cfg,
            environment={"script": str(entrypoint), "submit_cwd": submit_cwd},
            selected_tasks=selected_tasks,
            executor=dict(task_executor or {}),
        )
    except (SourceCaptureError, FileNotFoundError) as exc:
        err_console.print(
            f"[red]Error:[/red] could not capture the source of "
            f"{mol_run.experiment.entrypoint_file} for run {mol_run.id}: {exc}"
        )
        raise typer.Exit(1) from exc
    return record.id


def _admit(
    mol_run: Run,
    exp: Experiment,
    *,
    continue_verb: str | None,
    selected_tasks: tuple[str, ...],
    profile_cfg: ProfileConfig,
) -> None:
    """Refuse, before its record exists, a resume or rerun that could not start.

    :func:`molab.workflow.execute.admit_attempt` applies the seed rules the
    start would apply: a ``--task`` the workflow lacks, or one whose upstream
    has no usable recorded output, is refused here, so no attempt is created
    and the run keeps its latest attempt. A plain run has nothing to admit.

    Raises:
        ValueError: The selection names a task the workflow does not have.
        RunNotExecutableError: The predecessor's records cannot supply the
            attempt.
    """
    if continue_verb is None:
        return
    from molab.workflow import compiled_workflow_for_experiment
    from molab.workflow.execute import admit_attempt

    admit_attempt(
        mol_run,
        compiled_workflow_for_experiment(exp),
        mode=ExecutionMode.RESUME if continue_verb == "resume" else ExecutionMode.RERUN,
        selected_tasks=selected_tasks,
        profile_config=profile_cfg,
    )


def _execute_selected(
    all_replicas: list[tuple[Run, Experiment, Project]],
    run_handler: RunHandler,
    script: Path,
    *,
    show_progress: bool,
    continue_verb: str | None,
    fresh: bool,
    profile_cfg: ProfileConfig,
    submit_cwd: str,
    selected_tasks: tuple[str, ...] = (),
    task_executor: Mapping[str, JSONValue] | None = None,
) -> list[Run]:
    """Run *run_handler* over every selected run, with optional progress bar.

    Each run's Execution record is created on the line right before its
    handler call, so a batch interrupted part-way leaves no QUEUED record on
    the runs it never reached. An attempt that is not admitted
    (:func:`_admit`), or whose mode the workspace refuses, prints a skip line
    with the reason, creates nothing and does not call the handler; the
    progress bar still advances. A source-capture ``RuntimeError`` is not
    caught and still aborts the batch.

    Args:
        all_replicas: ``(run, experiment, project)`` for every selected run.
        run_handler: Executes or submits one run.
        script: The defining script.
        show_progress: Draw a progress bar instead of per-run lines.
        continue_verb: ``None`` (plain run), ``"resume"`` or ``"rerun"``.
        fresh: Record that each attempt bypasses the workflow node cache.
        profile_cfg: The profile each attempt runs under.
        submit_cwd: The directory ``molab run`` was invoked from.
        selected_tasks: The tasks a partial ``--rerun`` re-executes.
        task_executor: The task-executor facts each record carries.

    Returns:
        The runs that were handed to *run_handler*, in order.

    Raises:
        typer.Exit: Exit code 1 when an attempt was not admitted and none was
            dispatched.
    """
    from molab.workflow import RunNotExecutableError

    refused = 0

    def _dispatch_one(mol_run: Run, exp: Experiment, project: Project) -> bool:
        nonlocal refused
        try:
            _admit(
                mol_run,
                exp,
                continue_verb=continue_verb,
                selected_tasks=selected_tasks,
                profile_cfg=profile_cfg,
            )
        except (ValueError, RunNotExecutableError) as exc:
            refused += 1
            rprint(f"  [yellow]-[/yellow] {exp.name}  {mol_run.name} (skipped — {exc})")
            return False
        try:
            execution_id = _create_dispatch_execution(
                mol_run,
                continue_verb=continue_verb,
                fresh=fresh,
                profile_cfg=profile_cfg,
                script=script,
                submit_cwd=submit_cwd,
                selected_tasks=selected_tasks,
                task_executor=task_executor,
            )
        except ValueError as exc:
            rprint(f"  [dim]- {exp.name}  {mol_run.name} (skipped — {exc})[/dim]")
            return False
        run_handler(script, mol_run, exp, project, execution_id=execution_id)
        return True

    dispatched_runs: list[Run] = []
    if show_progress and all_replicas:
        with Progress(
            SpinnerColumn(),
            TextColumn("[progress.description]{task.description}"),
            BarColumn(),
            TextColumn("{task.completed}/{task.total}"),
            TimeElapsedColumn(),
            console=console,
        ) as progress:
            task_id = progress.add_task("running workflows", total=len(all_replicas))
            for mol_run, exp, project in all_replicas:
                progress.update(task_id, description=f"{exp.id} / {mol_run.id}")
                if _dispatch_one(mol_run, exp, project):
                    dispatched_runs.append(mol_run)
                progress.advance(task_id)
    else:
        for mol_run, exp, project in all_replicas:
            if _dispatch_one(mol_run, exp, project):
                dispatched_runs.append(mol_run)
                rprint(f"  [cyan]>[/cyan] dispatched {exp.name}  {mol_run.name}")
    if refused and not dispatched_runs:
        rprint(f"\n[red]Error:[/red] nothing ran — {refused} run(s) refused; no attempt created.")
        raise typer.Exit(1)
    return dispatched_runs


def _refuse_unrecoverable(replicas: list[tuple[Run, Experiment, Project]]) -> None:
    """Exit before submitting when a worker could not rebuild a run's workflow."""
    from molab.workflow import can_recover_workflow

    stuck = sorted({exp.name for run, exp, _project in replicas if not can_recover_workflow(run)})
    if not stuck:
        return
    err_console.print(
        "[red]Error:[/red] a scheduler worker re-imports the workflow, and these experiments "
        f"record no importable locator: {', '.join(stuck)}.\n"
        "  Keep the Workflow (or its compiled object) in a module-level variable of the "
        "script, e.g. [bold]wf = Workflow(...)[/bold], and pass that to define()."
    )
    raise typer.Exit(1)


def _dispatch_runs(
    *,
    script: Path,
    profile_cfg: ProfileConfig,
    continue_verb: str | None,
    workspace: Path | None,
    explicit_workspace: bool,
    run_handler: RunHandler,
    mode_label: str,
    suppress_ok: bool = False,
    show_progress: bool = False,
    fresh: bool = False,
    require_recoverable: bool = False,
    selected_tasks: tuple[str, ...] = (),
    task_executor: Mapping[str, JSONValue] | None = None,
    run_selectors: tuple[str, ...] = (),
) -> tuple[int, list[Run]]:
    """Select the runs of every bound experiment in *script* and dispatch them.

    Args:
        script: The defining script (imported for its ``me.entry`` workspaces).
        profile_cfg: The active profile.
        continue_verb: ``None`` (plain run), ``"resume"`` or ``"rerun"``.
        workspace: The ``-ws`` root, if any.
        explicit_workspace: Whether ``-ws`` was given explicitly.
        run_handler: Executes or submits one run.
        mode_label: Human label for the dispatch mode.
        suppress_ok: Leave the final OK line to the caller.
        show_progress: Draw a progress bar while dispatching.
        fresh: Record that each new attempt bypasses the workflow node cache.
        require_recoverable: Refuse, before any attempt is created, a run whose
            workflow another process could not rebuild (a scheduler worker
            re-imports the script; it cannot use this process's binding).
        selected_tasks: The tasks a partial ``--rerun`` re-executes.
        task_executor: The task-executor facts each record carries.
        run_selectors: ``--run``: only the existing runs these name (an id or
            a run directory name, resolved by ``Experiment.get_run``) are
            considered; empty considers every run.

    Returns:
        ``(count, runs)``. Dry-run and select-only return the selected count.
        A live dispatch returns how many runs were actually handed to the
        handler; a creation skip is not counted.

    Raises:
        typer.Exit: Exit code 1 when a ``--run`` selector names no run of the
            script's experiments; nothing is created.
    """
    workspaces, override_path = _load_script_workspaces(script, workspace, explicit_workspace)

    all_replicas: list[tuple[Run, Experiment, Project]] = []
    matched: set[str] = set()

    for ws in workspaces:
        if override_path is not None and ws.root == override_path:
            rprint(f"[dim]--workspace override active: {ws.root}[/dim]")
        for project in ws.list_projects():
            for exp in project.list_experiments():
                if default_binding_registry.for_experiment(exp) is None:
                    continue
                candidates, use_declared_runs, total = _experiment_candidates(exp, profile_cfg)
                if run_selectors:
                    named = {sel for sel in run_selectors if exp.has_run(sel)}
                    matched |= named
                    wanted = {exp.get_run(sel).id for sel in named}
                    candidates = [
                        item
                        for item in candidates
                        if item.existing_run is not None and item.existing_run.id in wanted
                    ]
                    if not candidates:
                        continue
                label = (
                    f"[cyan]{continue_verb}[/cyan] + {mode_label}"
                    if continue_verb is not None
                    else mode_label
                )
                profile_display = profile_cfg.name or "(defaults)"
                rprint(
                    f"\n[bold]Experiment:[/bold] {exp.name}"
                    f"\n  Script:    {script}"
                    f"\n  Workspace: {ws.root}"
                    f"\n  Project:   {project.name}"
                    f"\n  Profile:   {profile_display}"
                    f"\n  Runs:      {total} {'declared' if use_declared_runs else 'replicas'}"
                    f"\n  Mode:      {label}"
                )
                selected_runs = _select_candidate_runs(
                    candidates, exp=exp, continue_verb=continue_verb
                )
                all_replicas.extend((mol_run, exp, project) for mol_run, _label in selected_runs)

    unmatched = [sel for sel in run_selectors if sel not in matched]
    if unmatched:
        err_console.print(
            f"[red]Error:[/red] --run {', '.join(unmatched)} names no run of the "
            "experiments this script defines; nothing was created."
        )
        raise typer.Exit(1)

    if require_recoverable:
        _refuse_unrecoverable(all_replicas)

    dispatched_runs = _execute_selected(
        all_replicas,
        run_handler,
        script,
        show_progress=show_progress,
        continue_verb=continue_verb,
        fresh=fresh,
        profile_cfg=profile_cfg,
        submit_cwd=str(Path.cwd().resolve()),
        selected_tasks=selected_tasks,
        task_executor=task_executor,
    )
    dispatched_count = len(dispatched_runs)
    if not suppress_ok:
        verb = {"resume": "resumed", "rerun": "reran"}.get(continue_verb or "", "completed")
        rprint(f"\n[green]OK[/green] {dispatched_count} runs {verb}.")
    return dispatched_count, dispatched_runs


def _make_local_inprocess_handler() -> RunHandler:
    """Build the handler that executes one run in this process.

    The handler starts the QUEUED record the dispatcher created.
    ``execute_run`` reads that record's config, ``bypass_cache``, task
    selection and, for a RESUME or partial RERUN record, the predecessor's
    recorded values. A failed attempt is persisted and swallowed here so the
    rest of the batch still runs; the result report reads the record
    afterwards. A refusal known before the start was made before the record
    was created; an attempt that still cannot start (its records changed
    after it was admitted) is sealed failed with the reason.

    Returns:
        A :class:`RunHandler`.
    """

    def _handler(
        _script: Path,
        mol_run: Run,
        experiment: Experiment,
        _project: Project,
        /,
        *,
        execution_id: str,
    ) -> None:
        from molab.workflow import (
            RunFailedError,
            RunNotExecutableError,
            compiled_workflow_for_experiment,
        )
        from molab.workflow.execute import execute_run

        spec = compiled_workflow_for_experiment(experiment)
        try:
            execute_run(spec, mol_run, execution_id=execution_id)
        except RunFailedError:
            return
        except (RunNotExecutableError, ValueError) as exc:
            rprint(f"  [red]x[/red] {experiment.name}  {mol_run.name}: {exc}")
            _fail_unstarted(mol_run, execution_id, exc)

    return _handler


def _fail_unstarted(run: Run, execution_id: str, exc: BaseException) -> None:
    """Seal a still-QUEUED attempt FAILED with the reason it never started.

    The worker is the only thing that would ever start it, so an attempt
    left QUEUED here would wait forever. An attempt the worker already
    started (or another process sealed) is left as it is.
    """
    from molab.workspace.domain import ExecutionStatus

    try:
        state = run.execution(execution_id)
    except KeyError:
        return
    if state.status is not ExecutionStatus.QUEUED:
        return
    run._execution_repository().seal(
        execution_id,
        ExecutionStatus.FAILED,
        error={"type": type(exc).__name__, "message": str(exc)},
    )
