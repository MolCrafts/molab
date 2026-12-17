"""``molab execute`` (hidden): the worker a background or scheduled ``molab run`` starts.

It opens one run by its directory, adopts the QUEUED Execution the parent
created, and executes the experiment's workflow in this process. A failure
before the attempt starts seals it (``_fail_unstarted``), so nothing is left
QUEUED. Registers itself on ``app`` when imported (``molab.cli``).
"""

from __future__ import annotations

from pathlib import Path
from typing import TYPE_CHECKING, Annotated

import typer

from molab.cli._app import app
from molab.cli._common import rprint
from molab.cli._out import err_console
from molab.workflow import default_binding_registry

from .dispatch import (
    _fail_unstarted,
)

if TYPE_CHECKING:
    from molab.workspace.experiment import Experiment
    from molab.workspace.run import Run


@app.command(name="execute", hidden=True)
def execute(
    run_dir: Annotated[
        Path,
        typer.Argument(
            help="Run directory to execute (…/runs/<params>).",
            exists=True,
            file_okay=False,
            dir_okay=True,
            resolve_path=True,
        ),
    ],
    execution_id: Annotated[
        str,
        typer.Option(
            "--execution-id",
            help="QUEUED Execution to start (created by the submitter).",
        ),
    ],
    config: Annotated[
        Path | None,
        typer.Option(
            "--config", "-c", help="Refused: the Execution record holds the config.", exists=True
        ),
    ] = None,
    profile: Annotated[
        str | None,
        typer.Option("--profile", "-p", help="Refused: the Execution record holds the profile."),
    ] = None,
) -> None:
    """Worker entry point — start one pre-created Execution in this process.

    This is what the molq submit plugin launches on the scheduler:
    ``python -m molab.cli execute <run_dir> --execution-id <eid>``. It starts
    the QUEUED record the submitter created — workflow via
    :func:`molab.workflow.compiled_workflow_for_run`, config / profile /
    ``bypass_cache`` / task selection from the record; a RESUME record seeds
    completed nodes from its ``based_on`` attempt's recorded outputs, and a
    partial RERUN record (``selected_tasks``) runs only its selected tasks. ``--config`` / ``--profile`` are refused,
    because the config that runs is the recorded one.

    Args:
        run_dir: The run's directory.
        execution_id: The QUEUED attempt to start.
        config: Refused when given.
        profile: Refused when given.

    Raises:
        typer.Exit: Exit code 1 when the run cannot be found, an override is
            given, the workflow cannot be recovered, the record is not a
            startable QUEUED attempt, or the attempt does not succeed.
    """
    from molab.workflow import (
        RunFailedError,
        RunNotExecutableError,
        WorkflowRecoveryError,
        compiled_workflow_for_run,
    )
    from molab.workflow.execute import execute_run

    run_obj, experiment = _open_run(Path(run_dir))
    if config is not None or profile is not None:
        err_console.print(
            f"[red]Error:[/red] execution {execution_id} already records its config; "
            "the config that runs is the recorded one."
        )
        raise typer.Exit(1)

    from molab.workspace.workspace import set_cli_root_override

    # The run's workspace is the only one this worker writes. A script that
    # declares a root at module level (a path on the submitting machine, or
    # one computed from its own location) resolves here while it is imported,
    # as under an explicit ``-ws``.
    set_cli_root_override(Path(str(experiment.project.workspace.root)), explicit=True)
    try:
        spec = compiled_workflow_for_run(run_obj)
    except WorkflowRecoveryError as exc:
        err_console.print(f"[red]Error:[/red] {exc}")
        _fail_unstarted(run_obj, execution_id, exc)
        raise typer.Exit(1) from exc
    finally:
        set_cli_root_override(None)
    default_binding_registry.bind(experiment, spec)

    rprint(f"[dim]execute[/dim] run={run_obj.id} execution={execution_id}")
    try:
        execute_run(spec, run_obj, execution_id=execution_id)
    except (RunNotExecutableError, ValueError) as exc:
        err_console.print(f"[red]Error:[/red] {exc}")
        _fail_unstarted(run_obj, execution_id, exc)
        raise typer.Exit(1) from None
    except RunFailedError:
        status = run_obj.execution(execution_id).status.value
        err_console.print(
            f"[red]FAILED[/red] execute run={run_obj.id} execution={execution_id} status={status}"
        )
        raise typer.Exit(1) from None
    status = run_obj.execution(execution_id).status.value
    rprint(
        f"[green]OK[/green] execute complete run={run_obj.id} "
        f"execution={execution_id} status={status}"
    )


def _open_run(run_dir: Path) -> tuple[Run, Experiment]:
    """Open the run stored at *run_dir* and its experiment.

    Delegates to :meth:`molab.workspace.run.Run.load`. A missing workspace,
    a run record that does not validate, or a run the workspace does not hold is exit 1.

    Args:
        run_dir: The run's directory.

    Returns:
        ``(run, experiment)``.

    Raises:
        typer.Exit: Exit code 1 when ``Run.load`` cannot open the run.
    """
    from molab.workspace.errors import RunNotFoundError, WorkspaceFormatError
    from molab.workspace.run import Run

    run_dir = Path(run_dir).resolve()
    try:
        run = Run.load(run_dir)
    except FileNotFoundError as exc:
        if "workspace root" in str(exc):
            err_console.print(f"[red]Error:[/red] no workspace root above {run_dir}.")
        else:
            err_console.print(f"[red]Error:[/red] index.md under {run_dir} is not a run record.")
        raise typer.Exit(1) from None
    except WorkspaceFormatError as exc:
        err_console.print(f"[red]Error:[/red] {exc}")
        raise typer.Exit(1) from None
    except RunNotFoundError as exc:
        from molab.workspace import Workspace

        root = Workspace.enclosing_root(run_dir) or run_dir
        err_console.print(f"[red]Error:[/red] could not locate run {exc.entity_id} under {root}.")
        raise typer.Exit(1) from None
    return run, run.experiment
