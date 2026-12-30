"""``molab asset {list,info,lineage,delete,import,link,verify,replace}``."""

from __future__ import annotations

from pathlib import Path
from typing import TYPE_CHECKING, Annotated

import typer
from rich.table import Table
from rich.text import Text

from molab.cli._address import open_ws, rel_path
from molab.cli._common import console as _console
from molab.cli._common import rprint
from molab.cli._out import JsonOption, emit_json, err_console, fail
from molab.cli._target import TargetOption
from molab.workspace.asset_repository import external_status
from molab.workspace.domain import ExternalOrigin

if TYPE_CHECKING:
    from molab.workspace import Workspace
    from molab.workspace.domain import Asset


asset_app = typer.Typer(
    help="Assets: list, show, trace, import, link, verify, replace, delete.", no_args_is_help=True
)


_ASSET_SCOPE_KINDS = ("workspace", "project", "experiment", "run")


def _format_asset_scope(scope) -> str:  # noqa: ANN001
    """Render an ``AssetScope`` as ``kind:id/id/…`` (bare kind at workspace)."""
    if not scope.ids:
        return scope.kind
    return f"{scope.kind}:{'/'.join(scope.ids)}"


def asset_json(ws: Workspace, asset: Asset) -> dict[str, object]:
    """An asset as ``--json`` prints it."""
    repository = ws.assets_at(asset.scope)
    slug = repository.find_slug(asset.id)
    return {
        "id": asset.id,
        "ref": str(asset.ref),
        "title": asset.title,
        "media_type": asset.media_type,
        "scope": _format_asset_scope(asset.scope),
        "digest": asset.content.digest,
        "size": asset.content.size,
        "path": None if slug is None else rel_path(ws, Path(repository.assets_dir) / slug),
        "origin": asset.origin.model_dump(mode="json", exclude={"files"}),
        **(
            {"drift": external_status(asset.origin, ws.fs)[0]}
            if isinstance(asset.origin, ExternalOrigin)
            else {}
        ),
        "created_at": asset.created_at.isoformat(),
    }


@asset_app.command("list")
def asset_list(
    scope: Annotated[
        str | None,
        typer.Option(
            "--scope",
            help="Filter by scope kind: workspace | project | experiment | run.",
        ),
    ] = None,
    limit: Annotated[int, typer.Option("--limit", "-l", help="Limit results")] = 50,
    as_json: JsonOption = False,
    target_spec: TargetOption = ".",
) -> None:
    """List assets in every scope (workspace, project, experiment).

    Named assets are listed with a Scope column. The Asset ID column is the
    full id, so it can be passed to ``info``, ``replace``, and ``delete``.
    Use ``--scope`` to restrict to one scope kind. ``run`` is accepted and
    matches nothing.
    """
    ws = open_ws(target_spec)

    if scope is not None and scope not in _ASSET_SCOPE_KINDS:
        err_console.print(
            f"[red]Error:[/red] unknown scope {scope!r} — "
            f"choose one of: {', '.join(_ASSET_SCOPE_KINDS)}."
        )
        raise typer.Exit(1)

    from molab.workspace.asset_repository import scan_asset_repositories

    assets = [asset for repo in scan_asset_repositories(ws) for asset in repo.list()]
    total = len(assets)
    if scope is not None:
        assets = [asset for asset in assets if asset.scope.kind == scope]
    assets.sort(key=lambda asset: (asset.created_at, asset.id))
    shown = assets[:limit]
    if as_json:
        emit_json([asset_json(ws, asset) for asset in shown])
        return

    if not shown:
        if scope is not None and total:
            rprint(
                f"[yellow]No {scope}-scope assets found[/yellow] "
                f"— {total} asset(s) exist in other scopes (drop --scope to see them)."
            )
        else:
            rprint("[yellow]No assets found[/yellow]")
        return
    title = "Assets (all scopes)" if scope is None else f"Assets ({scope} scope)"
    table = Table(title=title)
    table.add_column("Asset ID", style="cyan", no_wrap=True, overflow="ignore")
    compact = _console.width < 100
    if compact:
        table.add_column("Title / Kind / Scope / Created")
    else:
        table.add_column("Title", style="green")
        table.add_column("Kind")
        table.add_column("Scope", style="magenta")
        table.add_column("Created")
    for asset in shown:
        details = [
            Text(asset.title, style="green"),
            Text(asset.media_type or ""),
            Text(_format_asset_scope(asset.scope), style="magenta"),
            Text(asset.created_at.strftime("%Y-%m-%d %H:%M")),
        ]
        table.add_row(
            asset.id,
            *([Text("\n").join(details)] if compact else details),
        )
    _console.print(table)
    if len(assets) > len(shown):
        rprint(f"[dim]Showing {len(shown)} of {len(assets)} — raise --limit to see more.[/dim]")


@asset_app.command("info")
def asset_info(
    spec: Annotated[
        str,
        typer.Argument(
            help=(
                "The asset: its id, its molab:asset/<id> ref, or its workspace-relative "
                "slot directory (projects/P/experiments/E/assets/<run>--<title>)."
            )
        ),
    ],
    as_json: JsonOption = False,
    target_spec: TargetOption = ".",
) -> None:
    """Show one asset: identity, content, and where the bytes came from."""
    from molab.services.asset_delete import resolve_asset
    from molab.workspace.domain import ExecutionOrigin, ImportOrigin
    from molab.workspace.errors import AmbiguousRefError, RefNotFoundError
    from molab.workspace.refs import InvalidRefError

    ws = open_ws(target_spec)
    try:
        asset, _repository = resolve_asset(ws, spec)
    except (RefNotFoundError, AmbiguousRefError, InvalidRefError, OSError, ValueError) as exc:
        err_console.print(f"[red]Error:[/red] {exc}")
        raise typer.Exit(1) from exc
    if as_json:
        emit_json(asset_json(ws, asset))
        return
    origin = asset.origin
    if isinstance(origin, ImportOrigin):
        origin_text = f"import {origin.uri}"
    elif isinstance(origin, ExecutionOrigin):
        task = origin.task or "-"
        origin_text = f"execution {origin.execution_id} task {task} run {origin.run_id}"
    else:
        origin_text = origin.kind
    rprint(f"[bold]{asset.title}[/bold]  ({asset.id})")
    rprint(f"  ref          : {asset.ref}")
    rprint(f"  media type   : {asset.media_type or ''}")
    rprint(f"  scope        : {_format_asset_scope(asset.scope)}")
    rprint(f"  digest       : {asset.content.digest}")
    rprint(f"  size         : {asset.content.size}")
    if isinstance(origin, ExternalOrigin):
        print(f"  location     : {origin.location}")
        print(f"  drift        : {external_status(origin, ws.fs)[0]}")
    else:
        rprint(f"  file         : {asset.file}")
    slug = ws.assets_at(asset.scope).find_slug(asset.id)
    if slug is not None:
        slot = Path(ws.assets_at(asset.scope).assets_dir) / slug
        rprint(f"  slot         : {slot.relative_to(Path(str(ws.root))).as_posix()}")
    rprint(f"  origin       : {origin_text}")
    rprint(f"  created      : {asset.created_at.isoformat()}")


@asset_app.command("lineage")
def asset_lineage(
    spec: Annotated[
        str,
        typer.Argument(
            help=(
                "The asset: its id, its molab:asset/<id> ref, or its workspace-relative "
                "slot directory (projects/P/experiments/E/assets/<run>--<title>)."
            )
        ),
    ],
    direction: Annotated[
        str,
        typer.Option("--direction", help="ancestors | descendants | both."),
    ] = "both",
    as_json: JsonOption = False,
    target_spec: TargetOption = ".",
) -> None:
    """Trace which assets an asset was made from, and which were made from it."""
    from molab.services.asset_delete import resolve_asset
    from molab.workspace.asset_repository import scan_asset_repositories
    from molab.workspace.assets import lineage as asset_lineage_mod
    from molab.workspace.errors import AmbiguousRefError, RefNotFoundError
    from molab.workspace.refs import InvalidRefError

    if direction not in ("ancestors", "descendants", "both"):
        err_console.print(
            f"[red]Error:[/red] --direction must be ancestors|descendants|both, got {direction!r}."
        )
        raise typer.Exit(1)
    ws = open_ws(target_spec)
    try:
        resolved, _repository = resolve_asset(ws, spec)
    except (RefNotFoundError, AmbiguousRefError, InvalidRefError, OSError, ValueError) as exc:
        err_console.print(f"[red]Error:[/red] {exc}")
        raise typer.Exit(1) from exc
    asset_id = resolved.id

    named: dict[str, Asset] = {
        asset.id: asset for repo in scan_asset_repositories(ws) for asset in repo.list()
    }

    def _render(label: str, arrow: str, ids: set[str]) -> None:
        rprint(f"[bold]{label}[/bold] ({len(ids)}):")
        if not ids:
            rprint("  (none)")
            return
        for related_id in sorted(ids):
            related = named.get(related_id)
            suffix = (
                f"  {related.title} ({related.media_type or 'asset'})"
                if related is not None
                else ""
            )
            rprint(f"  {arrow} {related_id}{suffix}")

    if as_json:
        emit_json(
            {
                "asset": asset_id,
                **(
                    {"ancestors": sorted(asset_lineage_mod.ancestors(ws, asset_id))}
                    if direction in ("ancestors", "both")
                    else {}
                ),
                **(
                    {"descendants": sorted(asset_lineage_mod.descendants(ws, asset_id))}
                    if direction in ("descendants", "both")
                    else {}
                ),
            }
        )
        return
    if direction in ("ancestors", "both"):
        _render("ancestors", "<-", asset_lineage_mod.ancestors(ws, asset_id))
    if direction in ("descendants", "both"):
        _render("descendants", "->", asset_lineage_mod.descendants(ws, asset_id))


@asset_app.command("delete")
def asset_delete(
    spec: Annotated[
        str,
        typer.Argument(
            help=(
                "The asset: its id, its molab:asset/<id> ref, or its workspace-relative "
                "slot directory (projects/P/experiments/E/assets/<run>--<title>)."
            )
        ),
    ],
    target_spec: TargetOption = ".",
) -> None:
    """Delete one asset that nothing cites; one history commit.

    Refused while a knowledge document names the asset or a run declares it
    as an input: the citing places are listed and nothing is removed.
    """
    from molab.services.asset_delete import AssetCitedError, delete_asset
    from molab.workspace.errors import AmbiguousRefError, RefNotFoundError
    from molab.workspace.refs import InvalidRefError

    ws = open_ws(target_spec)
    try:
        deleted = delete_asset(ws, spec)
    except AssetCitedError as exc:
        err_console.print(f"[red]Refusing:[/red] asset {exc.asset_id} is still cited by:")
        for citation in exc.citations:
            rprint(f"  {citation}")
        raise typer.Exit(1) from None
    except (RefNotFoundError, AmbiguousRefError, InvalidRefError, OSError, ValueError) as exc:
        err_console.print(f"[red]Error:[/red] {exc}")
        raise typer.Exit(1) from None
    rel = Path(deleted.path).relative_to(Path(str(ws.root))).as_posix()
    print(f"deleted\t{deleted.asset.title}\t{deleted.asset.id}\t{rel}")


@asset_app.command("import")
def asset_import(
    name: Annotated[str, typer.Argument(help="Asset title.")],
    src: Annotated[
        Path,
        typer.Argument(help="File or directory to copy into the project.", exists=True),
    ],
    project: Annotated[
        str, typer.Option("--project", "-p", help="The project that owns the asset.")
    ],
    target_spec: TargetOption = ".",
) -> None:
    """Copy a file in as a project asset.

    The same bytes registered again return the existing asset. The same title
    with new bytes replaces that slot and keeps its id. A run's product is
    not an import: put new bytes there with ``molab asset replace``.
    """
    ws = open_ws(target_spec)
    try:
        owner = ws.project(project)
    except Exception as exc:
        err_console.print(f"[red]Error:[/red] {exc}")
        raise typer.Exit(1) from None
    previous = next((item for item in owner.assets.list() if item.title == name), None)
    try:
        asset = owner.import_asset(name, src, tags={"role": "import"})
    except (FileNotFoundError, ValueError, OSError) as exc:
        err_console.print(f"[red]Error:[/red] {exc}")
        raise typer.Exit(1) from None
    replaced = (
        previous is not None
        and previous.id == asset.id
        and previous.content.digest != asset.content.digest
    )
    print(f"{'replaced' if replaced else 'imported'}\t{asset.title}\t{asset.id}")


@asset_app.command("link")
def asset_link(
    title: Annotated[str, typer.Argument(help="Asset title.")],
    path: Annotated[Path, typer.Argument(help="Absolute file or directory path.")],
    project: Annotated[str, typer.Option("--project", "-p", help="Owning project.")],
    target_spec: TargetOption = ".",
) -> None:
    """Register external data in place without copying it."""
    ws = open_ws(target_spec)
    try:
        owner = ws.project(project)
        asset = owner.link_asset(title, path, tags={"role": "external"})
    except (LookupError, OSError, ValueError) as exc:
        fail(str(exc))
    print(f"registered\t{asset.title}\t{asset.id}")


@asset_app.command("verify")
def asset_verify(
    spec: Annotated[str, typer.Argument(help="Asset id, ref or slot.")],
    as_json: JsonOption = False,
    target_spec: TargetOption = ".",
) -> None:
    """Rehash an asset and compare it with its recorded digest."""
    from molab.services.asset_delete import resolve_asset
    from molab.workspace.errors import AmbiguousRefError, RefNotFoundError
    from molab.workspace.refs import InvalidRefError

    ws = open_ws(target_spec)
    try:
        asset, repository = resolve_asset(ws, spec)
        content = repository.verify(asset.id)
    except (
        RefNotFoundError,
        AmbiguousRefError,
        InvalidRefError,
        OSError,
        ValueError,
        KeyError,
    ) as exc:
        fail(str(exc))
    if as_json:
        emit_json({"id": asset.id, "digest": content.digest, "status": "ok"})
    else:
        print(f"ok\t{asset.id}\t{content.digest}")


@asset_app.command("replace")
def asset_replace(
    spec: Annotated[
        str,
        typer.Argument(
            help=(
                "The asset: its id, its molab:asset/<id> ref, or its workspace-relative "
                "slot directory (projects/P/experiments/E/assets/<run>--<title>)."
            )
        ),
    ],
    src: Annotated[Path, typer.Argument(help="The new bytes.", exists=True)],
    media_type: Annotated[
        str | None,
        typer.Option("--media-type", help="Media type. Omitted, the suffix is guessed."),
    ] = None,
    target_spec: TargetOption = ".",
) -> None:
    """Put new bytes into an existing asset. The id stays, so citations still name it.

    Use this when a product is regenerated outside the workflow that first
    registered it. Do not edit ``payload`` or ``asset.json``. The same bytes
    change nothing. A log is refused.
    """
    from molab.services.asset_replace import replace_asset
    from molab.workspace.errors import AmbiguousRefError, RefNotFoundError
    from molab.workspace.refs import InvalidRefError

    ws = open_ws(target_spec)
    try:
        replaced = replace_asset(ws, spec, src, media_type=media_type)
    except (RefNotFoundError, AmbiguousRefError, InvalidRefError, OSError, ValueError) as exc:
        err_console.print(f"[red]Error:[/red] {exc}")
        raise typer.Exit(1) from None
    verb = "replaced" if replaced.changed else "unchanged"
    print(f"{verb}\t{replaced.asset.title}\t{replaced.asset.id}\t{replaced.asset.content.digest}")
