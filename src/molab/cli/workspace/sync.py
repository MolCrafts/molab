"""``molab {sync,push,pull}`` — remote file operations."""

from __future__ import annotations

from pathlib import Path
from typing import Annotated

import typer

from molab.cli._common import rprint
from molab.cli._out import err_console
from molab.cli._target import TargetOption, resolve_workspace_target
from molab.cli.target_cmd import target_app
from molab.workspace.fs_remote import RemoteFS
from molab.workspace.target import LocalTarget


@target_app.command()
def sync(
    source: Annotated[
        str | None,
        typer.Argument(help="Local path to sync (default: current directory)."),
    ] = None,
    pull: Annotated[
        bool,
        typer.Option("--pull", help="Pull remote → local (default: push local → remote)."),
    ] = False,
    delete: Annotated[
        bool,
        typer.Option("--delete", help="Delete dest files not in source."),
    ] = False,
    dry_run: Annotated[
        bool,
        typer.Option("--dry-run", "-n", help="Show what would be transferred."),
    ] = False,
    target_spec: TargetOption = ".",
) -> None:
    """Sync files between local and remote workspace via rsync.

    Default direction is push (local → remote). Use --pull to reverse.
    """
    target, transport = resolve_workspace_target(target_spec)

    if isinstance(target, LocalTarget):
        rprint("[yellow]Sync is only meaningful for remote targets.[/yellow]")
        rprint("Local workspace files are already on disk.")
        return

    assert isinstance(transport, RemoteFS)
    local_path = Path(source).resolve() if source else Path.cwd()
    remote_path = target.path

    if dry_run:
        direction = "pull remote → local" if pull else "push local → remote"
        rprint(f"[dim]Would {direction}:[/dim] {local_path} ↔ {target}:{remote_path}")

    if pull:
        rprint(f"[dim]Pulling {target}:{remote_path} → {local_path}...[/dim]")
        try:
            transport.download(
                remote_path, str(local_path), recursive=True, delete=delete, dry_run=dry_run
            )
        except Exception as exc:
            err_console.print(f"[red]Download failed:[/red] {exc}")
            raise typer.Exit(1) from exc
        rprint(f"[green]Pulled[/green] {target}:{remote_path} → {local_path}")
    else:
        rprint(f"[dim]Pushing {local_path} → {target}:{remote_path}...[/dim]")
        try:
            transport.upload(
                str(local_path), remote_path, recursive=True, delete=delete, dry_run=dry_run
            )
        except Exception as exc:
            err_console.print(f"[red]Upload failed:[/red] {exc}")
            raise typer.Exit(1) from exc
        rprint(f"[green]Pushed[/green] {local_path} → {target}:{remote_path}")


@target_app.command()
def push(
    local: Annotated[str, typer.Argument(help="Local file or directory to upload.")],
    remote: Annotated[
        str | None, typer.Argument(help="Remote path (default: same basename in workspace root).")
    ] = None,
    recursive: Annotated[
        bool, typer.Option("-r", "--recursive", help="Upload directory recursively.")
    ] = False,
    target_spec: TargetOption = ".",
) -> None:
    """Upload a file or directory to the remote workspace."""
    target, transport = resolve_workspace_target(target_spec)

    if isinstance(target, LocalTarget):
        rprint("[yellow]push is only meaningful for remote targets.[/yellow]")
        return

    assert isinstance(transport, RemoteFS)
    local_path = Path(local).expanduser().resolve()
    if not local_path.exists():
        err_console.print(f"[red]Error:[/red] Local path not found: {local_path}")
        raise typer.Exit(1)

    remote_rel = remote or local_path.name
    remote_path = f"{target.path.rstrip('/')}/{remote_rel}"

    rprint(f"[dim]Uploading {local_path} → {target}:{remote_path}...[/dim]")
    try:
        transport.upload(str(local_path), remote_path, recursive=recursive)
    except Exception as exc:
        err_console.print(f"[red]Upload failed:[/red] {exc}")
        raise typer.Exit(1) from exc
    rprint(f"[green]OK[/green] Uploaded to {target}:{remote_path}")


@target_app.command()
def pull(
    remote: Annotated[str, typer.Argument(help="Remote file or directory to download.")],
    local: Annotated[
        str | None, typer.Argument(help="Local path (default: current directory).")
    ] = None,
    recursive: Annotated[
        bool, typer.Option("-r", "--recursive", help="Download directory recursively.")
    ] = False,
    target_spec: TargetOption = ".",
) -> None:
    """Download a file or directory from the remote workspace."""
    target, transport = resolve_workspace_target(target_spec)

    if isinstance(target, LocalTarget):
        rprint("[yellow]pull is only meaningful for remote targets.[/yellow]")
        return

    assert isinstance(transport, RemoteFS)
    remote_path = remote if remote.startswith("/") else f"{target.path.rstrip('/')}/{remote}"
    assert isinstance(transport, RemoteFS)
    local_path = str(Path(local).expanduser().resolve()) if local else str(Path.cwd())

    rprint(f"[dim]Downloading {target}:{remote_path} → {local_path}...[/dim]")
    try:
        transport.download(remote_path, local_path, recursive=recursive)
    except Exception as exc:
        err_console.print(f"[red]Download failed:[/red] {exc}")
        raise typer.Exit(1) from exc
    rprint(f"[green]OK[/green] Downloaded to {local_path}")
