"""``molab target exec`` / ``molab target shell`` — a command or a shell on the target."""

from __future__ import annotations

import os
import uuid
from typing import Annotated

import typer
from molq import MolqError

from molab.cli._common import rprint
from molab.cli._out import err_console
from molab.cli._target import TargetOption, resolve_workspace_target
from molab.cli.target_cmd import target_app
from molab.workspace.naming import MOLAB_DIR
from molab.workspace.target import RemoteTarget


@target_app.command(name="exec")
def exec_cmd(
    command: Annotated[
        list[str] | None, typer.Argument(help="Command to execute on the target")
    ] = None,
    cwd: Annotated[
        str | None, typer.Option("--cwd", help="Working directory on the target")
    ] = None,
    timeout: Annotated[float | None, typer.Option("--timeout", help="Timeout in seconds")] = None,
    account: Annotated[
        str | None,
        typer.Option("--account", "-A", help="Account / project name (remote target)."),
    ] = None,
    partition: Annotated[
        str | None,
        typer.Option("--partition", "-p", help="Partition / queue (remote target)."),
    ] = None,
    qos: Annotated[str | None, typer.Option("--qos", help="QOS (remote target).")] = None,
    time: Annotated[
        str | None,
        typer.Option("--time", help="Job time limit, e.g. 00:05:00 (remote target)."),
    ] = None,
    target_spec: TargetOption = ".",
) -> None:
    """Execute a command on the workspace target (local or remote transport).

    On a remote target the command is one scheduler job. A cluster that
    needs an account or a partition gets it from ``-A`` / ``-p``, as
    ``molab run`` does; a refused submission prints the scheduler's message.
    """
    target, _fs = resolve_workspace_target(target_spec)

    cmd: list[str] = list(command) if command else []
    if not cmd:
        err_console.print("[red]Error:[/red] No command provided.")
        raise typer.Exit(1)

    if isinstance(target, RemoteTarget):
        remote_cwd = cwd or target.path
    else:
        remote_cwd = cwd or str(target.path)

    rprint(f"[dim]{'[' + str(target) + ']'} {' '.join(cmd)}[/dim]")
    try:
        if isinstance(target, RemoteTarget):
            from molq import Execution, ExecutionUnit, JobSpec

            from molab.plugins.submit_molq.submit import job_resources, job_scheduling
            from molab.workspace.connection import get_client
            from molab.workspace.job_request import JobRequest
            from molab.workspace.targets import target_definition, to_filesystem

            assert target.cluster_id is not None
            request = JobRequest(time=time, partition=partition, account=account, qos=qos)
            # molq keeps the job's logs and receipts under its project root; a
            # directory this exec owns, removed once the output is printed. It
            # sits directly in the target root, so removing it leaves nothing.
            target_fs = to_filesystem(target)
            project_root = f"{target.path.rstrip('/')}/{MOLAB_DIR}-exec-{uuid.uuid4().hex}"
            target_fs.mkdir(project_root, parents=True, exist_ok=True)
            spec = JobSpec(
                execution=Execution((ExecutionUnit.argv("main", cmd),), cwd=remote_cwd),
                resources=job_resources(request),
                scheduling=job_scheduling(
                    request,
                    "molab-exec",
                    scheduler=str(target_definition(target)["scheduler"]),
                ),
            )
            job = (
                get_client(target.registry_id)
                .cluster(target.cluster_id)
                .submit(spec, project_root=project_root)
            )
            observation = job.wait(timeout=timeout or 3600)
            for stream in ("stdout", "stderr"):
                offset = 0
                while True:
                    chunk = job.logs(stream=stream, offset=offset)
                    if chunk["text"]:
                        rprint(chunk["text"], end="")
                    if not chunk["bytes_read"]:
                        break
                    offset = chunk["next_offset"]
            target_fs.rm(project_root, recursive=True)
            if observation["snapshots"][0]["state"] != "succeeded":
                raise typer.Exit(1)
        else:
            import subprocess

            result = subprocess.run(cmd, cwd=remote_cwd, timeout=timeout, check=False)
            if result.returncode:
                raise typer.Exit(result.returncode)
    except (OSError, ValueError) as exc:
        err_console.print(f"[red]Error:[/red] {exc}")
        raise typer.Exit(1) from exc
    except MolqError as exc:
        detail = exc.context.get("stderr")
        err_console.print(
            f"[red]Error:[/red] {exc}" + (f"\n{str(detail).rstrip()}" if detail else "")
        )
        raise typer.Exit(1) from exc


@target_app.command()
def shell(target_spec: TargetOption = ".") -> None:
    """Open an interactive shell on the target (SSH for remote, $SHELL for local)."""
    target, _fs = resolve_workspace_target(target_spec)

    if isinstance(target, RemoteTarget):
        err_console.print(
            "[red]Interactive remote shells are unavailable. Use molab target exec for a scheduled command.[/red]"
        )
        raise typer.Exit(1)
    import subprocess

    shell_bin = os.environ.get("SHELL", "bash")
    subprocess.run([shell_bin], cwd=str(target.path), check=False)
