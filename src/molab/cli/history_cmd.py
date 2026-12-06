"""``molab history`` — the workspace's git history and its data remote.

A molab workspace is a git repository: entity files are the truth, and each
mutation is committed with the provenance fact in its message trailers. Asset
bytes too big for git go to the data remote the workspace record names
(``molab history remote``), addressed by the digest the record already holds,
the way DVC pairs git with a content store. These commands are a thin CLI
over :class:`molab.workspace.GitHistory` and :mod:`molab.workspace.data_sync`.
"""

from __future__ import annotations

import json
from pathlib import Path
from typing import TYPE_CHECKING, Annotated, NoReturn

import typer

from molab.cli._common import get_workspace, rprint
from molab.cli._out import JsonOption, emit_json, err_console
from molab.cli._target import TargetOption, resolve_workspace_target
from molab.workspace.data_store import DataStoreError
from molab.workspace.data_sync import pull_workspace, push_workspace
from molab.workspace.history import GitHistory, HistoryRemoteError
from molab.workspace.target import LocalTarget

if TYPE_CHECKING:
    from molab.workspace import Workspace
    from molab.workspace.data_sync import AssetState, ChangedEvidence, FetchReport, StaleInput

history_app = typer.Typer(help="Workspace history (git)", no_args_is_help=True)


def _remote_only(verb: str) -> NoReturn:
    err_console.print(f"[red]Error:[/red] `molab history {verb}` only supports a local workspace.")
    raise typer.Exit(1)


def _workspace(target_spec: str) -> Workspace:
    target, _fs = resolve_workspace_target(target_spec)
    if not isinstance(target, LocalTarget):
        _remote_only("history")
    return get_workspace(target.path if target.path != Path.cwd() else None)


def _history(target_spec: str) -> GitHistory:
    return GitHistory(_workspace(target_spec).root)


@history_app.command("log")
def history_log(
    entity: Annotated[str | None, typer.Option(help="Narrow to one entity id")] = None,
    event: Annotated[str | None, typer.Option(help="Narrow to one event type")] = None,
    limit: Annotated[int, typer.Option(help="Maximum facts to show")] = 20,
    as_json: JsonOption = False,
    target_spec: TargetOption = ".",
) -> None:
    """Show what happened, newest first."""
    history = _history(target_spec)
    if not history.enabled():
        rprint("[yellow]No history[/yellow] — run `molab history init` first.")
        raise typer.Exit(1)
    entries = history.entries(entity_id=entity, event=event, limit=limit)
    if as_json:
        emit_json([item.model_dump(mode="json") for item in entries])
        return
    if not entries:
        rprint("[dim]no matching facts[/dim]")
        return
    for item in entries:
        when = item.occurred_at.strftime("%Y-%m-%d %H:%M")
        rprint(f"[dim]{item.commit[:8]}[/dim] {when}  [cyan]{item.event}[/cyan]  {item.summary}")


@history_app.command("init")
def history_init(target_spec: TargetOption = ".") -> None:
    """Make the workspace a git repository (idempotent)."""
    history = _history(target_spec)
    if not history.init():
        err_console.print("[red]Error:[/red] git is not available on PATH.")
        raise typer.Exit(1)
    rprint(f"[green]OK[/green] history at {history.git_dir}")


@history_app.command("sync")
def history_sync(target_spec: TargetOption = ".") -> None:
    """Commit anything a worker left uncommitted."""
    history = _history(target_spec)
    commit = history.sweep()
    if commit is None:
        rprint("[dim]nothing to record[/dim]")
        return
    rprint(f"[green]OK[/green] recorded {commit[:8]}")


def _mib(size: int) -> str:
    return f"{size / 2**20:.1f} MiB"


GitRemoteArg = Annotated[
    str | None,
    typer.Argument(help="Git remote name, URL or path (default: the configured upstream)"),
]


@history_app.command("remote")
def history_remote(
    url: Annotated[
        str | None, typer.Argument(help="Absolute path or cluster:/path of the data remote")
    ] = None,
    unset: Annotated[bool, typer.Option("--unset", help="Name no data remote")] = False,
    target_spec: TargetOption = ".",
) -> None:
    """Show or set where asset bytes too big for git are kept."""
    from molab.workspace.data_sync import set_data_remote

    ws = _workspace(target_spec)
    if url is None and not unset:
        current = ws.metadata.data_remote
        rprint(current if current else "[dim]no data remote[/dim]")
        return
    try:
        set_data_remote(ws, None if unset else url)
    except ValueError as exc:
        err_console.print(f"[red]Error:[/red] {exc}")
        raise typer.Exit(1) from None
    rprint("[green]OK[/green] " + ("no data remote" if unset else f"data remote → {url}"))


@history_app.command("push")
def history_push(remote: GitRemoteArg = None, target_spec: TargetOption = ".") -> None:
    """Back the workspace up: asset bytes to the data remote, then the history to git."""
    ws = _workspace(target_spec)
    try:
        result = push_workspace(ws, remote)
    except (HistoryRemoteError, DataStoreError) as exc:
        err_console.print(f"[red]Error:[/red] {getattr(exc, 'stderr', exc)}")
        raise typer.Exit(1) from None
    if result.data is not None:
        rprint(
            f"[green]OK[/green] data: {result.data.objects} object(s), {_mib(result.data.bytes)}"
        )
        for item in result.data.skipped:
            rprint(f"[yellow]not sent[/yellow] {item.asset.id} {item.asset.title}: {item.state}")
    rprint(f"[green]OK[/green] pushed → {remote or 'upstream'}")


@history_app.command("pull")
def history_pull(
    remote: GitRemoteArg = None,
    force: Annotated[
        bool, typer.Option("--force", help="Also replace asset bytes changed here")
    ] = False,
    target_spec: TargetOption = ".",
) -> None:
    """Fast-forward the history from git, then fetch the asset bytes it names."""
    ws = _workspace(target_spec)
    try:
        result = pull_workspace(ws, remote, force=force)
    except (HistoryRemoteError, DataStoreError) as exc:
        err_console.print(f"[red]Error:[/red] {getattr(exc, 'stderr', exc)}")
        raise typer.Exit(1) from None
    rprint(f"[green]OK[/green] pulled ← {remote or 'upstream'}")
    if result.data is not None:
        _report_fetch(result.data)


@history_app.command("fetch")
def history_fetch(
    assets: Annotated[
        list[str] | None, typer.Argument(help="Asset ids (default: every asset)")
    ] = None,
    force: Annotated[
        bool, typer.Option("--force", help="Also replace asset bytes changed here")
    ] = False,
    target_spec: TargetOption = ".",
) -> None:
    """Make every asset's bytes the bytes its record names, from the data remote."""
    from molab.workspace.data_sync import data_store_of, fetch_assets

    ws = _workspace(target_spec)
    store = data_store_of(ws)
    if store is None:
        err_console.print(
            "[red]Error:[/red] no data remote; set one with `molab history remote URL`."
        )
        raise typer.Exit(1)
    try:
        report = fetch_assets(ws, store, asset_ids=tuple(assets or ()), force=force)
    except (KeyError, DataStoreError) as exc:
        err_console.print(f"[red]Error:[/red] {exc}")
        raise typer.Exit(1) from None
    _report_fetch(report)


def _report_fetch(report: FetchReport) -> None:
    rprint(f"[green]OK[/green] fetched {report.fetched} asset(s), {_mib(report.bytes)}")
    for item in report.kept:
        rprint(f"[yellow]kept[/yellow] {item.asset.id} {item.asset.title}: changed here (--force)")
    for item in report.absent:
        err_console.print(
            f"[red]absent[/red] {item.asset.id} {item.asset.title}: not in the data remote"
        )


@history_app.command("status")
def history_status(
    as_json: Annotated[bool, typer.Option("--json", help="One JSON object")] = False,
    strict: Annotated[bool, typer.Option("--strict", help="Exit 1 when anything is off")] = False,
    target_spec: TargetOption = ".",
) -> None:
    """What is out of step: asset bytes, runs whose inputs changed, sealed evidence."""
    from molab.workspace.data_sync import (
        asset_states,
        changed_evidence,
        data_store_of,
        stale_runs,
    )

    ws = _workspace(target_spec)
    store = data_store_of(ws)
    assets = [a for a in asset_states(ws, store) if a.state != "ok" or a.pushed is False]
    stale = stale_runs(ws)
    evidence = changed_evidence(ws)
    if as_json:
        payload = {
            "data_remote": ws.metadata.data_remote,
            "assets": [
                {
                    "id": a.asset.id,
                    "title": a.asset.title,
                    "path": a.path.relative_to(Path(str(ws.root))).as_posix(),
                    "state": a.state,
                    "pushed": a.pushed,
                }
                for a in assets
            ],
            "stale_runs": [
                {
                    "run": s.run.id,
                    "execution": s.execution_id,
                    "asset": s.asset_id,
                    "pinned": s.pinned,
                    "current": s.current,
                }
                for s in stale
            ],
            "evidence": [
                {"run": e.run.id, "execution": e.execution_id, "path": e.rel_path, "state": e.state}
                for e in evidence
            ],
        }
        typer.echo(json.dumps(payload, indent=2))
    else:
        _print_status(ws, assets, stale, evidence)
    if strict and (assets or stale or evidence):
        raise typer.Exit(1)


def _print_status(
    ws: Workspace,
    assets: list[AssetState],
    stale: list[StaleInput],
    evidence: list[ChangedEvidence],
) -> None:
    root = Path(str(ws.root))
    if not (assets or stale or evidence):
        rprint("[green]OK[/green] every asset, input and sealed attempt is in step")
        return
    for a in assets:
        where = a.path.relative_to(root).as_posix()
        label = "unpushed" if a.state == "ok" else a.state
        rprint(f"[yellow]{label:9}[/yellow] asset {a.asset.id} {a.asset.title}  {where}")
    for s in stale:
        now = "deleted" if s.current is None else "replaced"
        rprint(
            f"[yellow]{'stale':9}[/yellow] run {s.run.id} {s.execution_id}: input "
            f"{s.asset_id} {now} since it ran"
        )
    for e in evidence:
        err_console.print(
            f"[red]{e.state:9}[/red] run {e.run.id} {e.execution_id}: sealed evidence {e.rel_path}"
        )


@history_app.command("diff")
def history_diff(
    first: Annotated[str, typer.Argument(help="The earlier version (sha, HEAD~3, tag, branch)")],
    second: Annotated[
        str | None, typer.Argument(help="The later version (default: the working tree)")
    ] = None,
    as_json: Annotated[bool, typer.Option("--json", help="One JSON array")] = False,
    target_spec: TargetOption = ".",
) -> None:
    """What changed to projects, experiments, runs, attempts and assets between two versions."""
    from dataclasses import asdict

    from molab.workspace.history_diff import HistoryDiffError, diff_revisions

    ws = _workspace(target_spec)
    try:
        changes = diff_revisions(ws.root, first, second)
    except HistoryDiffError as exc:
        err_console.print(f"[red]Error:[/red] {exc}")
        raise typer.Exit(1) from None
    if as_json:
        typer.echo(json.dumps([asdict(change) for change in changes], indent=2, default=str))
        return
    if not changes:
        rprint("[dim]no record changed[/dim]")
        return
    colors = {"added": "green", "removed": "red", "replaced": "yellow", "status": "cyan"}
    for change in changes:
        color = colors.get(change.change, "white")
        rprint(
            f"[{color}]{change.change:10}[/{color}] {change.kind:10} {change.detail}  "
            f"[dim]{change.path}[/dim]"
        )
