"""``molab knowledge`` — notes and literature from the CLI.

Commands open a tree with :class:`molab.knowledge.Knowledge` and read one file
as the class named in its frontmatter. ``import literature`` writes
:class:`Literature` documents. ``--pdf`` stores one work's file as a project asset
(copied or moved, as asked); ``--zotero`` reads a library whose PDFs are pointed
at, never copied.
"""

from __future__ import annotations

import json
import os
import sqlite3
from enum import StrEnum
from pathlib import Path
from typing import TYPE_CHECKING, Annotated, NoReturn

import typer

from molab.cli._common import rprint
from molab.cli._out import JsonOption, emit_json, err_console

if TYPE_CHECKING:
    from molab.knowledge.edges import Edge
    from molab.workspace import Project, Workspace
    from molab.workspace.folder import Folder

knowledge_app = typer.Typer(
    name="knowledge",
    help="Notes and literature (OKF Concepts).",
    no_args_is_help=True,
)

_ZOTERO_DB_FILENAME = "zotero.sqlite"


def _resolve_zotero_db(database: Path) -> Path:
    """Resolve *database* to a zotero.sqlite file, failing with a human message.

    Accepts either the ``zotero.sqlite`` file itself or the Zotero data
    directory that contains it (the way Zotero presents its library on disk).

    Raises:
        typer.Exit: code 1 when nothing readable exists at the location.
    """
    db = database / _ZOTERO_DB_FILENAME if database.is_dir() else database
    if not db.is_file():
        err_console.print(f"[red]Error:[/red] Zotero database not found: {db}")
        rprint(
            "Point at the [bold]zotero.sqlite[/bold] file inside your Zotero data "
            "directory (or at the directory itself)."
        )
        raise typer.Exit(1)
    return db


class SourceAction(StrEnum):
    """What an import does with the source file."""

    COPY = "copy"
    MOVE = "move"


def _bib_fields(**options: object) -> dict[str, object]:
    """The bibliographic fields that were given. An omitted one is left alone."""
    return {key: value for key, value in options.items() if value not in (None, [], ())}


def _fail(message: str) -> NoReturn:
    """Print *message* as an error and exit 1."""
    err_console.print(f"[red]Error:[/red] {message}")
    raise typer.Exit(1)


def _owner(workspace: Workspace, project: str) -> Project:
    """The project *project* names, failing with a human message."""
    from molab.workspace.errors import ProjectNotFoundError

    try:
        return workspace.project(project)
    except ProjectNotFoundError as exc:
        _fail(str(exc))


def _import_zotero(workspace: Workspace, host: Workspace | Project, db: Path) -> None:
    """Link the library at *db* as Literature documents under *host*."""
    from molab.knowledge import Knowledge

    tree = Knowledge(workspace.root, fs=workspace.fs)
    try:
        refs = tree.import_zotero(db, under=host)
    except sqlite3.Error as exc:
        if "locked" in str(exc).lower():
            err_console.print(
                f"[red]Error:[/red] {db} is locked — close Zotero and retry "
                "(the import only ever reads the database)."
            )
        else:
            err_console.print(f"[red]Error:[/red] {db} is not a Zotero database ({exc}).")
            rprint(
                "Expected the [bold]zotero.sqlite[/bold] library file from your "
                "Zotero data directory."
            )
        raise typer.Exit(1) from exc

    rprint(f"[green]OK[/green] Imported {len(refs)} literature record(s) into {host.resolve()}")
    for ref in refs:
        meta = ref.fields()
        title = meta.title or "(untitled)"
        year = f" ({meta.year})" if meta.year else ""
        rprint(f"  {_rel_to_workspace(workspace, ref.path)}  [dim]{title}{year}[/dim]")


def _import_pdf(
    workspace: Workspace,
    owner: Project,
    *,
    name: str,
    pdf: Path,
    action: SourceAction,
    bib: dict[str, object],
    text: str,
    created_by: str,
) -> None:
    """Store *pdf* as an asset of *owner* and write its Literature document."""
    from molab.ids import slugify
    from molab.knowledge import KnowledgeNotFoundError, Literature
    from molab.knowledge.concepts import _open_document
    from molab.knowledge.write import _landed_path, write_knowledge
    from molab.workspace.asset_repository import content_ref
    from molab.workspace.errors import WorkspaceFormatError

    with pdf.open("rb") as handle:
        if handle.read(5) != b"%PDF-":
            _fail(f"not a PDF: {pdf}")
    if action is SourceAction.MOVE and pdf.is_symlink():
        _fail(f"{pdf} is a symlink; move its target, or use --action copy.")
    if not name or slugify(name) != name:
        _fail(f"NAME must be a slug, e.g. {slugify(name)!r}.")
    try:
        path = _landed_path(owner, name, Literature, None, workspace.fs)
        existing = _open_document(path, fs=workspace.fs)
    except KnowledgeNotFoundError:
        existing = None
    except ValueError as exc:
        _fail(str(exc))
    if existing is not None and not isinstance(existing, Literature):
        _fail(f"{name!r} is a {type(existing).__name__}, not Literature.")
    if existing is None and "title" not in bib:
        _fail("a new record needs --title.")

    source = pdf.resolve()
    try:
        asset, imported = owner.assets.import_asset_once(
            name,
            source,
            media_type="application/pdf",
            tags={"role": "literature", "import_action": action.value},
        )
        workspace.assets_at(asset.scope).payload_path(asset.id)
    except (OSError, ValueError, WorkspaceFormatError) as exc:
        _fail(str(exc))

    fields = {**bib, "pdf_asset_id": asset.id}
    if existing is None:
        fields["source"] = "manual"
    doc = write_knowledge(
        owner,
        name=name,
        of=Literature,
        created_by=created_by,
        text=text,
        title=str(bib.get("title") or name),
        fields=fields,
        fs=workspace.fs,
    )
    if action is SourceAction.MOVE:
        if imported:
            try:
                if source.is_symlink() or content_ref(_local_fs(), source) != asset.content:
                    _fail(f"source changed during import; source left at {pdf}")
                source.unlink()
            except OSError as exc:
                _fail(f"Literature was written, but the source could not be removed: {exc}")
        else:
            rprint(f"[yellow]Note:[/yellow] already imported; source left at {pdf}")
    disposition = action.value if imported else "present"
    print(f"{disposition}\t{name}\t{asset.id}")
    rprint(f"[green]OK[/green] Literature {_rel_to_workspace(workspace, doc.path)}")


import_app = typer.Typer(
    name="import",
    help="Bring existing material in as knowledge.",
    no_args_is_help=True,
)
knowledge_app.add_typer(import_app, name="import")


@import_app.command("literature")
def import_literature(
    name: Annotated[
        str | None,
        typer.Argument(help="With --pdf: document and asset name, e.g. petravic-delhommelle-2003."),
    ] = None,
    pdf: Annotated[
        Path | None,
        typer.Option("--pdf", help="One work as a PDF file.", exists=True, dir_okay=False),
    ] = None,
    zotero: Annotated[
        Path | None,
        typer.Option(
            "--zotero", help="A library: zotero.sqlite, or the Zotero data directory holding it."
        ),
    ] = None,
    project: Annotated[
        str | None,
        typer.Option(
            "--project",
            help="Project that owns the records. Required with --pdf; "
            "--zotero defaults to the workspace.",
        ),
    ] = None,
    action: Annotated[
        SourceAction | None,
        typer.Option(
            "--action",
            help="With --pdf: copy keeps the source file; move removes it. Default: copy.",
        ),
    ] = None,
    title: Annotated[str | None, typer.Option("--title", help="Work title.")] = None,
    author: Annotated[
        list[str] | None, typer.Option("--author", help="One author, in order (repeatable).")
    ] = None,
    year: Annotated[int | None, typer.Option("--year", help="Publication year.")] = None,
    doi: Annotated[str | None, typer.Option("--doi", help="Digital Object Identifier.")] = None,
    venue: Annotated[str | None, typer.Option("--venue", help="Journal or publisher.")] = None,
    volume: Annotated[str | None, typer.Option("--volume", help="Volume.")] = None,
    issue: Annotated[str | None, typer.Option("--issue", help="Issue.")] = None,
    pages: Annotated[
        str | None, typer.Option("--pages", help="Page range or article number.")
    ] = None,
    url: Annotated[str | None, typer.Option("--url", help="Canonical URL.")] = None,
    body: Annotated[
        Path | None,
        typer.Option(
            "--from",
            help="File holding the document body. Omitted: an existing body is kept.",
            exists=True,
            dir_okay=False,
        ),
    ] = None,
    created_by: Annotated[
        str | None,
        typer.Option(
            "--created-by",
            help="With --pdf: author recorded in the frontmatter (a person or tool). Default: cli.",
        ),
    ] = None,
    path: Annotated[
        Path | None, typer.Option("--workspace", "-ws", help="Workspace root (default: cwd).")
    ] = None,
) -> None:
    """Import literature: one work from a file, or a Zotero library.

    Give one source. ``--pdf`` imports the work NAME. The file becomes a
    project asset: ``--action copy`` (the default) leaves the source where it
    is, ``--action move`` removes it once the asset holds the bytes. The
    document is ``<project>/knowledges/<name>.md`` and names the asset in
    ``pdf_asset_id``. Identical bytes already in the workspace reuse their
    existing asset. Other bytes under the same name are refused.

    ``--zotero`` writes one document per item, named by the item key. The
    library is only read, and its PDFs are pointed at in place.

    Re-running merges frontmatter and does not duplicate documents.
    """
    if (pdf is None) == (zotero is None):
        _fail("give one source: --pdf FILE or --zotero DB.")
    bib = _bib_fields(
        title=title,
        authors=author,
        year=year,
        doi=doi,
        venue=venue,
        volume=volume,
        issue=issue,
        pages=pages,
        url=url,
    )
    if zotero is not None:
        if bib or any(item is not None for item in (name, action, body, created_by)):
            _fail(
                "--zotero takes names, fields and files from the library; "
                "NAME, --action, --from, --created-by and the field options go with --pdf."
            )
        db = _resolve_zotero_db(zotero)
        workspace = _require_workspace(path)
        _import_zotero(workspace, _owner(workspace, project) if project else workspace, db)
        return
    if pdf is None or name is None or project is None:
        _fail("--pdf needs NAME and --project.")
    workspace = _require_workspace(path)
    _import_pdf(
        workspace,
        _owner(workspace, project),
        name=name,
        pdf=pdf,
        action=action or SourceAction.COPY,
        bib=bib,
        text=body.read_text(encoding="utf-8") if body is not None else "",
        created_by=created_by or "cli",
    )


sources_app = typer.Typer(
    name="sources",
    help="Registered knowledge bases (group wikis).",
    no_args_is_help=True,
)
knowledge_app.add_typer(sources_app, name="sources")


def _workspace_root(path: Path | None) -> Path | None:
    """The workspace root to use as the upper config tier, if *path* is one.

    A knowledge command must work from anywhere — inside a workspace, or in a
    plain shell asking about the lab wiki — so a missing workspace is a normal
    condition here, not an error. A directory inside a workspace is not
    promoted to that workspace: the path itself has to be the root.
    """
    from molab.fs import LocalFS
    from molab.workspace import Workspace

    root = path or Path.cwd()
    found = Workspace.enclosing_root(root, fs=LocalFS())
    if found is None or os.path.normpath(str(found)) != os.path.normpath(str(root)):
        return None
    return Path(str(found))


@sources_app.command("list")
def sources_list(
    path: Annotated[
        Path | None, typer.Option("--workspace", "-ws", help="Workspace root (default: cwd).")
    ] = None,
    as_json: JsonOption = False,
) -> None:
    """List every registered knowledge base and where it lives."""
    from rich import print as _rich_print
    from rich.table import Table

    from molab.knowledge.sources import KnowledgeSourceStore

    entries = KnowledgeSourceStore(_workspace_root(path)).list()
    if as_json:
        emit_json(
            [
                {
                    "name": source.name,
                    "root": str(source.path()),
                    "scope": str(scope),
                    "exists": source.path().is_dir(),
                }
                for source, scope in entries
            ]
        )
        return
    if not entries:
        rprint("[dim]No knowledge sources registered.[/dim]")
        rprint("Add one with [bold]molab knowledge sources add <name> <dir>[/bold].")
        return
    table = Table(title="knowledge sources")
    table.add_column("Name", style="bold")
    table.add_column("Root")
    table.add_column("Scope", style="dim")
    table.add_column("Status")
    for source, scope in entries:
        root = source.path()
        status = "[green]ok[/green]" if root.is_dir() else "[yellow]missing[/yellow]"
        table.add_row(source.name, str(root), str(scope), status)
    _rich_print(table)


@sources_app.command("add")
def sources_add(
    name: Annotated[str, typer.Argument(help="Handle for the wiki, e.g. 'lab-wiki'.")],
    root: Annotated[Path, typer.Argument(help="The knowledge tree directory.")],
    description: Annotated[str, typer.Option("--description", help="What this wiki covers.")] = "",
    workspace_scope: Annotated[
        bool,
        typer.Option(
            "--workspace",
            help="Register for this workspace only, instead of the current user.",
        ),
    ] = False,
    path: Annotated[
        Path | None, typer.Option("--workspace", "-ws", help="Workspace root (default: cwd).")
    ] = None,
) -> None:
    """Register a knowledge base so searches can reach it by name."""
    from pydantic import ValidationError

    from molab.knowledge.sources import KnowledgeScope, KnowledgeSourceStore, WikiSource

    ws_root = _workspace_root(path)
    scope = KnowledgeScope.WORKSPACE if workspace_scope else KnowledgeScope.USER
    if scope is KnowledgeScope.WORKSPACE and ws_root is None:
        err_console.print("[red]Error:[/red] --workspace needs a molab workspace; none found here.")
        raise typer.Exit(1)
    try:
        source = WikiSource(name=name, root=str(root.expanduser()), description=description)
    except ValidationError:
        err_console.print(f"[red]Error:[/red] invalid source name {name!r}.")
        rprint("Use lowercase letters, digits, '-' or '_' (max 64 chars).")
        raise typer.Exit(1) from None

    resolved = source.path()
    if not resolved.is_dir():
        # Registering a path that is not there yet is legal (a wiki on a share
        # that is not mounted right now), but it is worth saying out loud.
        rprint(f"[yellow]Note:[/yellow] {resolved} does not exist yet.")
    else:
        from molab.knowledge import Knowledge

        if next(iter(Knowledge(resolved).walk()), None) is None:
            rprint(f"[yellow]Note:[/yellow] {resolved} holds no knowledge documents yet.")
            rprint("Create one with [bold]molab knowledge init[/bold].")

    KnowledgeSourceStore(ws_root).add(source, scope=scope)
    rprint(f"[green]OK[/green] Registered [bold]{name}[/bold] -> {resolved} ({scope})")


@sources_app.command("remove")
def sources_remove(
    name: Annotated[str, typer.Argument(help="The registered source name.")],
    workspace_scope: Annotated[
        bool, typer.Option("--workspace", help="Remove the workspace-scoped entry.")
    ] = False,
    path: Annotated[
        Path | None, typer.Option("--workspace", "-ws", help="Workspace root (default: cwd).")
    ] = None,
) -> None:
    """Unregister a knowledge base. The wiki's files are never touched."""
    from molab.knowledge.sources import (
        KnowledgeScope,
        KnowledgeSourceStore,
        SourceNotFoundError,
    )

    scope = KnowledgeScope.WORKSPACE if workspace_scope else KnowledgeScope.USER
    try:
        KnowledgeSourceStore(_workspace_root(path)).remove(name, scope=scope)
    except (SourceNotFoundError, ValueError):
        err_console.print(f"[red]Error:[/red] no {scope} knowledge source named {name!r}.")
        raise typer.Exit(1) from None
    rprint(f"[green]OK[/green] Unregistered [bold]{name}[/bold] ({scope}). Files left in place.")


@knowledge_app.command("init")
def knowledge_init(
    directory: Annotated[Path, typer.Argument(help="Directory to turn into a knowledge tree.")],
    title: Annotated[
        str,
        typer.Option("--title", help="Note name. A workspace root writes it under knowledges/."),
    ] = "",
) -> None:
    """Create a knowledge tree directory — a group wiki needs no workspace.

    Makes the directory. With ``--title``, writes one Note. A workspace root
    lands it in ``knowledges/``; a directory outside any workspace keeps it at
    the tree root. A directory inside a workspace is refused: knowledge there
    lives on a host. Idempotent: an existing tree is left alone.
    """
    from molab.fs import LocalFS
    from molab.knowledge import Knowledge, Note
    from molab.knowledge.location import bare_container
    from molab.knowledge.write import write_knowledge

    target = directory.expanduser().resolve()
    target.mkdir(parents=True, exist_ok=True)
    disk = LocalFS()
    try:
        bare_container(target, fs=disk)
    except TypeError as exc:
        if "inside workspace" not in str(exc):
            raise
        found = str(exc).split("lies inside workspace ", 1)[-1].split(";", 1)[0]
        err_console.print(
            f"[red]Error:[/red] {target} is inside workspace {found}; "
            "knowledge there lives on a host"
        )
        raise typer.Exit(1) from None
    if any(True for _ in Knowledge(target, fs=disk).walk()):
        rprint(f"[dim]Already a knowledge tree: {target}[/dim]")
        return
    if title:
        write_knowledge(
            Knowledge(target, fs=disk),
            name=title,
            of=Note,
            created_by="cli",
            text=f"# {title}\n\nNotes in this wiki.\n",
        )
    rprint(f"[green]OK[/green] Initialised knowledge tree at [bold]{target}[/bold]")
    rprint(
        "Register it with "
        f"[bold]molab knowledge sources add <name> {target}[/bold] to make it searchable."
    )


@knowledge_app.command("search")
def knowledge_search(
    query: Annotated[str, typer.Argument(help="What you want to know, in words.")],
    source: Annotated[
        list[str] | None,
        typer.Option("--source", help="Restrict to these sources (repeatable)."),
    ] = None,
    doc_class: Annotated[
        str | None,
        typer.Option("--class", help="Only documents of this knowledge class."),
    ] = None,
    tag: Annotated[str | None, typer.Option("--tag", help="Only concepts with this tag.")] = None,
    limit: Annotated[int, typer.Option("--limit", help="Maximum hits to show.")] = 10,
    path: Annotated[
        Path | None, typer.Option("--workspace", "-ws", help="Workspace root (default: cwd).")
    ] = None,
    as_json: JsonOption = False,
) -> None:
    """Search the knowledge bases — every registered wiki plus this workspace.

    Keyword-ranked (BM25F), so a question in your own words finds the document
    that answers it; Chinese works without a segmenter. Read a hit in full with
    ``molab knowledge read <ref>``.
    """
    from rich import print as _rich_print
    from rich.table import Table

    from molab.knowledge.concepts import _product
    from molab.knowledge.sources import KnowledgeSourceStore

    ws_root = _workspace_root(path)
    try:
        cls = _product(doc_class) if doc_class else None
    except ValueError as exc:
        err_console.print(f"[red]Error:[/red] {exc}")
        raise typer.Exit(1) from None
    hits = KnowledgeSourceStore(ws_root).search(
        query,
        sources=source or None,
        workspace_root=ws_root,
        include_workspace=ws_root is not None,
        limit=limit,
        of=cls,
        tag=tag,
    )
    if as_json:
        emit_json(
            [
                {
                    "ref": sourced.ref,
                    "title": sourced.hit.entry.title or sourced.hit.entry.path,
                    "source": sourced.source,
                    "score": sourced.hit.score,
                    "snippet": sourced.hit.snippet,
                    "matched_fields": list(sourced.hit.matched_fields),
                }
                for sourced in hits
            ]
        )
        return
    if not hits:
        rprint(f"[dim]No knowledge matches for {query!r}.[/dim]")
        _hint_when_nothing_registered(ws_root)
        return
    table = Table(title=f"knowledge search: {query!r}")
    # A ref is meant to be copied straight into `molab knowledge read`, so it
    # must wrap rather than be ellipsized on a narrow terminal — a truncated ref
    # is worse than useless.
    table.add_column("Ref", style="bold", overflow="fold")
    table.add_column("Title", overflow="fold")
    table.add_column("Source", style="dim")
    table.add_column("Score", justify="right", style="dim")
    table.add_column("Match")
    for sourced in hits:
        entry = sourced.hit.entry
        table.add_row(
            sourced.ref,
            entry.title or entry.path,
            sourced.source or "(workspace)",
            f"{sourced.hit.score:.2f}",
            sourced.hit.snippet or ", ".join(sourced.hit.matched_fields),
        )
    _rich_print(table)


def _hint_when_nothing_registered(ws_root: Path | None) -> None:
    """Say why a search could not match when there is nothing to search."""
    from molab.knowledge.sources import KnowledgeSourceStore

    if not KnowledgeSourceStore(ws_root).list() and ws_root is None:
        rprint("No knowledge sources are registered and this is not a workspace.")
        rprint("Register a wiki with [bold]molab knowledge sources add <name> <dir>[/bold].")


def _print_document(
    heading: str, cls: str, tags: list[str], file: str, body: str, edges: list[Edge]
) -> None:
    """Print one document as ``molab knowledge read`` shows it."""
    rprint(f"[bold]{heading}[/bold]  [dim]{cls}[/dim]")
    if tags:
        rprint(f"[dim]tags: {', '.join(tags)}[/dim]")
    print(f"file: {file}")
    rprint("")
    # The body is markdown the user wrote; print it verbatim rather than letting
    # rich reinterpret its brackets as markup.
    print(body)
    if edges:
        rprint("[dim]links:[/dim]")
        for edge in edges:
            rprint(f"  [dim][{edge.role}][/dim] {edge.target}")


def _read_version(ref: str, number: int, path: Path | None) -> None:
    """Print version *number* of the workspace document *ref* (``read --version``)."""
    from molab.knowledge.concepts import class_of
    from molab.knowledge.frontmatter import split_frontmatter
    from molab.services.document_history import document_version

    workspace = _require_workspace(path)
    try:
        read = document_version(workspace, ref, number)
    except (ValueError, LookupError) as exc:
        err_console.print(f"[red]Error:[/red] {exc}")
        raise typer.Exit(1) from None
    meta, body = split_frontmatter(read.text, path=read.file)
    klass = class_of(meta) or type(_document(workspace, ref))
    handle = klass(read.file)
    raw_tags = meta.get("tags")
    scan = handle.scan_links(body)
    _print_document(
        f"{ref} @ v{number}",
        klass.__name__,
        [str(tag) for tag in raw_tags] if isinstance(raw_tags, list) else [],
        f"{read.version.path} @ {read.version.commit[:8]} ({read.version.occurred_at})",
        scan.narrative,
        scan.typed_concepts,
    )


@knowledge_app.command("read")
def knowledge_read(
    ref: Annotated[
        str,
        typer.Argument(help="A '<source>:<path>' ref from search, or a workspace-relative path."),
    ],
    version: Annotated[
        int | None,
        typer.Option(
            "--version",
            min=1,
            help="Print this git version (v1 is the oldest; see `molab knowledge versions`).",
        ),
    ] = None,
    path: Annotated[
        Path | None, typer.Option("--workspace", "-ws", help="Workspace root (default: cwd).")
    ] = None,
    as_json: JsonOption = False,
) -> None:
    """Print one knowledge document in full — its metadata, body and edges."""
    from molab.knowledge import KnowledgeNotFoundError
    from molab.knowledge.concepts import _open_document
    from molab.knowledge.sources import KnowledgeSourceStore, SourceNotFoundError

    if version is not None:
        if as_json:
            err_console.print("[red]Error:[/red] --json reads the current version only.")
            raise typer.Exit(2)
        if ":" in ref:
            err_console.print(
                "[red]Error:[/red] --version reads a workspace document, not a source ref."
            )
            raise typer.Exit(1)
        _read_version(ref, version, path)
        return
    ws_root = _workspace_root(path)
    source_name, _, rel = ref.partition(":") if ":" in ref else ("", "", ref)
    if source_name:
        try:
            root = KnowledgeSourceStore(ws_root).get(source_name).path()
        except SourceNotFoundError:
            err_console.print(f"[red]Error:[/red] no knowledge source named {source_name!r}.")
            raise typer.Exit(1) from None
    elif ws_root is not None:
        root = ws_root
    else:
        err_console.print("[red]Error:[/red] not a workspace — use a '<source>:<path>' ref.")
        raise typer.Exit(1)

    try:
        concept = _open_document(root / rel if rel else root)
    except (KnowledgeNotFoundError, FileNotFoundError):
        err_console.print(f"[red]Error:[/red] no knowledge concept at {ref!r}.")
        rprint("Find valid refs with [bold]molab knowledge search[/bold].")
        raise typer.Exit(1) from None
    except ValueError as exc:
        err_console.print(f"[red]Error:[/red] {ref!r} is not a knowledge document: {exc}")
        raise typer.Exit(1) from None

    if as_json:
        emit_json(
            {
                "ref": ref,
                "class": type(concept).__name__,
                "file": str(concept.path),
                "tags": list(concept.tags()),
                "body": concept.read(),
                "links": [{"role": e.role, "target": e.target} for e in concept.links()],
            }
        )
        return
    _print_document(
        ref,
        type(concept).__name__,
        concept.tags(),
        str(concept.path),
        concept.narrative(),
        concept.links(),
    )


@knowledge_app.command("versions")
def knowledge_versions(
    ref: Annotated[str, typer.Argument(help="Workspace-relative document path.")],
    diff: Annotated[
        int | None,
        typer.Option("--diff", min=1, help="Print this version's diff against the working copy."),
    ] = None,
    json_out: Annotated[bool, typer.Option("--json", help="Print the versions as JSON.")] = False,
    path: Annotated[
        Path | None, typer.Option("--workspace", "-ws", help="Workspace root (default: cwd).")
    ] = None,
) -> None:
    """List a document's git versions, newest first. The same read as ``GET /history/document``.

    A version is a commit that changed the file's content; renames and moves
    are followed. Print one with ``molab knowledge read DOC --version N``.
    """
    from molab.services.document_history import document_history

    workspace = _require_workspace(path)
    try:
        history = document_history(workspace, ref, version=diff)
    except (ValueError, LookupError) as exc:
        err_console.print(f"[red]Error:[/red] {exc}")
        raise typer.Exit(1) from None
    if json_out:
        print(history.model_dump_json(indent=2))
        return
    if diff is not None:
        print(history.diff or "", end="")
        return
    if not history.available:
        rprint("[yellow]No history[/yellow] — versions need a local workspace with git.")
        raise typer.Exit(1)
    if history.uncommitted:
        rprint("[yellow]working copy[/yellow]  uncommitted changes")
    if not history.versions:
        rprint("[dim]no committed versions[/dim]")
    for item in history.versions:
        agent = item.agent.name or item.agent.id if item.agent else ""
        print(
            "\t".join(
                (
                    f"v{item.number}",
                    item.commit[:8],
                    item.occurred_at,
                    item.event or "manual commit",
                    agent,
                    item.summary,
                )
            )
        )


@knowledge_app.command("serve")
def knowledge_serve(
    doc: Annotated[
        Path,
        typer.Argument(help="The document: a .md or .html knowledge file in this workspace."),
    ],
    port: Annotated[int, typer.Option("--port", "-p", help="Port; 0 picks a free one.")] = 0,
    host: Annotated[str, typer.Option("--host", help="Address to bind.")] = "127.0.0.1",
    open_browser: Annotated[
        bool, typer.Option("--open/--no-open", help="Open the page in a browser.")
    ] = True,
    export: Annotated[
        Path | None,
        typer.Option(
            "--export",
            help=(
                "Write one self-contained file instead of serving: HTML with assets "
                "inlined, or a PDF when FILE ends in .pdf (needs Playwright)."
            ),
        ),
    ] = None,
    path: Annotated[
        Path | None,
        typer.Option("--workspace", "-ws", help="Workspace root (default: the one DOC is in)."),
    ] = None,
) -> None:
    """Preview one knowledge document as a reader sees it, images in place.

    Serves the rendered page on localhost and re-renders it on every reload,
    so edits show at once; ``molab:asset`` images come from their slots and
    links to other knowledge documents open in the same viewer. With
    ``--export`` the page is written to one HTML file with every image
    inlined, to send on. Stop the server with Ctrl-C.
    """
    from molab.knowledge.preview import export_page, serve
    from molab.workspace import Workspace

    target = doc.resolve()
    if not target.is_file() or target.suffix not in (".md", ".html"):
        err_console.print(f"[red]Error:[/red] not a .md or .html knowledge file: {doc}")
        raise typer.Exit(1)
    root = path or Workspace.enclosing_root(target.parent, fs=_local_fs())
    if root is None:
        err_console.print(f"[red]Error:[/red] {doc} is not inside a molab workspace.")
        raise typer.Exit(1)
    workspace = Workspace.load(Path(str(root)))
    if export is not None:
        try:
            page = export_page(target, workspace, export)
        except RuntimeError as exc:
            err_console.print(f"[red]Error:[/red] {exc}")
            raise typer.Exit(1) from None
        print(f"exported\t{export}\t{len(page.asset_ids)} assets inlined")
        return

    def ready(url: str) -> None:
        print(f"Serving {target.name} at {url}  (Ctrl-C to stop)", flush=True)
        if open_browser:
            import webbrowser

            webbrowser.open(url)

    serve(target, workspace, host=host, port=port, on_ready=ready)


def _local_fs():
    from molab.fs import LocalFS

    return LocalFS()


def _require_workspace(path: Path | None) -> Workspace:
    """Load the workspace at *path* (cwd when omitted)."""
    from molab.workspace import Workspace

    root = path or Path.cwd()
    try:
        return Workspace.load(root)
    except FileNotFoundError:
        err_console.print(f"[red]Error:[/red] not a molab workspace: {root}")
        rprint(f"Initialise one first with [bold]molab init {root}[/bold].")
        raise typer.Exit(1) from None


def _host(workspace: Workspace, on: str | None) -> Folder:
    """The folder ``--on`` names: the workspace, a ref, a run id, or a relative path.

    A relative path names the workspace, project, experiment, or run directory
    it points at, or that folder's ``knowledges`` container. Any other path
    exits 1: it is not a host, the same rule as the server's ``host_path``.
    """
    if on is None or on in {"", "."}:
        return workspace
    from molab.knowledge.naming import KNOWLEDGE_CONTAINER
    from molab.workspace.errors import AmbiguousRefError, RefNotFoundError
    from molab.workspace.folder import Folder
    from molab.workspace.refs import InvalidRefError, is_ref, qualify_run_id

    if is_ref(on):
        try:
            found = workspace.find(on)
        except (InvalidRefError, RefNotFoundError, AmbiguousRefError) as exc:
            err_console.print(f"[red]Error:[/red] {exc}")
            raise typer.Exit(1) from None
        if not isinstance(found, Folder):
            err_console.print(f"[red]Error:[/red] {on!r} is not a project, experiment, or run.")
            raise typer.Exit(1)
        return found
    if "/" not in on:
        try:
            run = workspace.find(qualify_run_id(workspace, on))
        except (InvalidRefError, RefNotFoundError, AmbiguousRefError):
            run = None
        if isinstance(run, Folder):
            return run
    path = Path(str(workspace.root)) / on
    if path.name == KNOWLEDGE_CONTAINER:
        path = path.parent
    folder = workspace.folder_at(path)
    if folder is None:
        err_console.print(
            f"[red]Error:[/red] --on {on!r} is not a project, experiment, or run directory "
            "(or its knowledges/ folder)."
        )
        raise typer.Exit(1)
    return folder


def _document(workspace: Workspace, ref: str) -> object:
    """Open one workspace-relative knowledge document."""
    from molab.knowledge import KnowledgeNotFoundError
    from molab.knowledge.concepts import _open_document

    try:
        return _open_document(Path(str(workspace.root)) / ref)
    except (KnowledgeNotFoundError, FileNotFoundError):
        err_console.print(f"[red]Error:[/red] no knowledge document at {ref!r}.")
        raise typer.Exit(1) from None
    except ValueError as exc:
        err_console.print(f"[red]Error:[/red] {ref!r} is not a knowledge document: {exc}")
        raise typer.Exit(1) from None


def _rel_to_workspace(workspace: Workspace, doc_path: object) -> str:
    return Path(str(doc_path)).relative_to(Path(str(workspace.root))).as_posix()


def _load_fields(raw: str | None) -> dict[str, object]:
    """A ``--fields`` JSON object, or the object in a JSON file.

    Inline JSON is told by its leading ``{``; anything else is a path. The
    inline text is never probed as a path, whose name limit an object of any
    size would exceed.
    """
    if raw is None:
        return {}
    text = raw if raw.lstrip().startswith("{") else Path(raw).read_text(encoding="utf-8")
    loaded = json.loads(text)
    if not isinstance(loaded, dict):
        raise ValueError("--fields must be a JSON object")
    return loaded


@knowledge_app.command("write")
def knowledge_write(
    name: Annotated[str, typer.Argument(help="Document name.")],
    text: Annotated[str, typer.Argument(help="Narrative.")] = "",
    on: Annotated[
        str | None,
        typer.Option(
            "--on",
            help="Host: run id, molab: ref, or workspace-relative path. Default: the workspace.",
        ),
    ] = None,
    doc_class: Annotated[
        str,
        typer.Option(
            "--class",
            help="The knowledge class; an unknown name lists them.",
        ),
    ] = "Note",
    path: Annotated[
        Path | None, typer.Option("--workspace", "-ws", help="Workspace root (default: cwd).")
    ] = None,
    created_by: Annotated[
        str,
        typer.Option("--created-by", help="Author recorded in the frontmatter (a person or tool)."),
    ] = "cli",
    source: Annotated[
        list[str] | None,
        typer.Option(
            "--source",
            help="An entity ref, URL or DOI, or a file path (a relative one is read from "
            "the workspace root). Repeat once per source; a sourced class given none "
            "names its host.",
        ),
    ] = None,
    fields: Annotated[
        str | None,
        typer.Option(
            "--fields",
            help=(
                "JSON object of the fields this class declares (a Hypothesis verdict, a "
                "Literature's bibliography, a Note status), or a path to that JSON."
            ),
        ),
    ] = None,
    replaces: Annotated[
        list[str] | None,
        typer.Option(
            "--replaces",
            help=(
                "Workspace-relative document this one supersedes; it is deleted and its "
                "inbound links point here. Repeat once per document."
            ),
        ),
    ] = None,
    doc_format: Annotated[
        str | None,
        typer.Option(
            "--format",
            help=(
                "md (<slug>.md, YAML frontmatter + markdown), html (<slug>.html) or tex "
                "(<slug>.tex, a Manuscript's only format). Default: the class's own format "
                "(tex for a Manuscript, md otherwise), or an existing document's."
            ),
        ),
    ] = None,
) -> None:
    """Write one knowledge document. The same verb as ``write_knowledge``."""
    from molab.knowledge.concepts import _product
    from molab.knowledge.naming import KNOWLEDGE_FORMATS
    from molab.knowledge.write import normalize_sources, write_knowledge

    if doc_format is not None and doc_format not in KNOWLEDGE_FORMATS:
        err_console.print(
            f"[red]Error:[/red] --format must be one of {', '.join(KNOWLEDGE_FORMATS)}"
        )
        raise typer.Exit(1)
    workspace = _require_workspace(path)
    host = _host(workspace, on)
    try:
        cls = _product(doc_class)
    except ValueError as exc:
        err_console.print(f"[red]Error:[/red] {exc}")
        raise typer.Exit(1) from None
    sources = normalize_sources(source or [], default_host=host, of=cls)
    try:
        payload = _load_fields(fields)
    except (OSError, json.JSONDecodeError, ValueError) as exc:
        err_console.print(f"[red]Error:[/red] {exc}")
        raise typer.Exit(1) from None
    try:
        item = write_knowledge(
            host,
            name=name,
            of=cls,
            sources=sources,
            created_by=created_by,
            text=text,
            fields=payload,
            fs=workspace.fs,
            replaces=[workspace.fs.join(str(workspace.resolve()), item) for item in replaces or ()],
            format=doc_format,
        )
    except (TypeError, ValueError) as exc:
        err_console.print(f"[red]Error:[/red] {exc}")
        raise typer.Exit(1) from None
    rprint(f"[green]OK[/green] {type(item).__name__} {_rel_to_workspace(workspace, item.path)}")


@knowledge_app.command("list")
def knowledge_list(
    path: Annotated[
        Path | None, typer.Option("--workspace", "-ws", help="Workspace root (default: cwd).")
    ] = None,
    as_json: JsonOption = False,
) -> None:
    """List knowledge documents: class and workspace-relative path, one a line."""
    from molab.knowledge import Knowledge

    workspace = _require_workspace(path)
    rows = [
        (type(item).__name__, _rel_to_workspace(workspace, item.path))
        for item in Knowledge(workspace.root, fs=workspace.fs).walk()
    ]
    if as_json:
        emit_json([{"class": kind, "path": rel} for kind, rel in sorted(rows, key=lambda r: r[1])])
        return
    if not rows:
        rprint("[dim]No knowledge documents.[/dim]")
        return
    for kind, rel in sorted(rows, key=lambda row: row[1]):
        print(f"{kind}\t{rel}")


@knowledge_app.command("bib")
def knowledge_bib(
    ref: Annotated[str, typer.Argument(help="Workspace-relative path of a Manuscript.")],
    out: Annotated[
        Path | None,
        typer.Option("--out", help="Write the BibTeX to this file instead of stdout."),
    ] = None,
    path: Annotated[
        Path | None, typer.Option("--workspace", "-ws", help="Workspace root (default: cwd).")
    ] = None,
) -> None:
    """Print a Manuscript's bibliography: one BibTeX entry per Literature it cites.

    Each ``\\cite`` key is the name of a Literature document in the
    manuscript's host or a host above it (``Manuscript.bibliography``). A key
    no Literature answers is refused, so a build never runs on a partial
    bibliography.
    """
    from molab.knowledge import Manuscript

    workspace = _require_workspace(path)
    doc = _document(workspace, ref)
    if not isinstance(doc, Manuscript):
        err_console.print(f"[red]Error:[/red] {ref!r} is a {type(doc).__name__}, not a Manuscript.")
        raise typer.Exit(1)
    try:
        bibliography = doc.bibliography()
    except ValueError as exc:
        err_console.print(f"[red]Error:[/red] {exc}")
        raise typer.Exit(1) from None
    if out is None:
        print(bibliography)
        return
    out.parent.mkdir(parents=True, exist_ok=True)
    out.write_text(bibliography + "\n", encoding="utf-8")
    rprint(f"[green]OK[/green] wrote {out}")


@knowledge_app.command("rename")
def knowledge_rename(
    ref: Annotated[str, typer.Argument(help="Workspace-relative document path.")],
    name: Annotated[str, typer.Argument(help="New document name.")],
    path: Annotated[
        Path | None, typer.Option("--workspace", "-ws", help="Workspace root (default: cwd).")
    ] = None,
) -> None:
    """Rename one document. The same verb as ``Concept.rename``."""
    workspace = _require_workspace(path)
    doc = _document(workspace, ref)
    try:
        doc.rename(name, within=workspace.root)  # ty: ignore[unresolved-attribute]
    except FileExistsError as exc:
        err_console.print(f"[red]Error:[/red] {exc}")
        raise typer.Exit(1) from None
    rprint(f"[green]OK[/green] {_rel_to_workspace(workspace, doc.path)}")  # ty: ignore[unresolved-attribute]


@knowledge_app.command("move")
def knowledge_move(
    ref: Annotated[str, typer.Argument(help="Workspace-relative document path.")],
    on: Annotated[str, typer.Option("--on", help="Destination host: run id, ref, or path.")],
    path: Annotated[
        Path | None, typer.Option("--workspace", "-ws", help="Workspace root (default: cwd).")
    ] = None,
) -> None:
    """Move one document onto another host. The same verb as ``Concept.move_to``."""
    workspace = _require_workspace(path)
    doc = _document(workspace, ref)
    try:
        doc.move_to(_host(workspace, on), within=workspace.root)  # ty: ignore[unresolved-attribute]
    except (FileExistsError, TypeError, ValueError) as exc:
        err_console.print(f"[red]Error:[/red] {exc}")
        raise typer.Exit(1) from None
    rprint(f"[green]OK[/green] {_rel_to_workspace(workspace, doc.path)}")  # ty: ignore[unresolved-attribute]


@knowledge_app.command("delete")
def knowledge_delete(
    ref: Annotated[str, typer.Argument(help="Workspace-relative document path.")],
    path: Annotated[
        Path | None, typer.Option("--workspace", "-ws", help="Workspace root (default: cwd).")
    ] = None,
) -> None:
    """Delete one document. The same verb as ``Concept.delete``."""
    workspace = _require_workspace(path)
    doc = _document(workspace, ref)
    doc.delete()  # ty: ignore[unresolved-attribute]
    rprint(f"[green]OK[/green] deleted {ref}")


@knowledge_app.command("fields")
def knowledge_fields(
    ref: Annotated[str, typer.Argument(help="Workspace-relative document path.")],
    set_fields: Annotated[
        str | None,
        typer.Option(
            "--set",
            help="The complete new fields: a JSON object, or a path to one. An omitted key "
            "is removed.",
        ),
    ] = None,
    if_match: Annotated[
        str | None,
        typer.Option("--if-match", help="The digest you read; refused if the file changed."),
    ] = None,
    path: Annotated[
        Path | None, typer.Option("--workspace", "-ws", help="Workspace root (default: cwd).")
    ] = None,
) -> None:
    """Print a document's class fields and digest as JSON, or replace them whole with --set.

    The same operation as ``GET`` / ``PATCH /api/knowledge/doc/fields``
    (``replace_fields``): the class checks the new fields before anything is
    written, and the change is one ``knowledge.fields_replaced`` history commit.
    """
    from molab.knowledge.fields import DigestConflictError, digest_of, own_fields, replace_fields

    workspace = _require_workspace(path)
    doc = _document(workspace, ref)
    digest = digest_of(doc)  # ty: ignore[invalid-argument-type]
    if set_fields is not None:
        try:
            digest = replace_fields(doc, _load_fields(set_fields), if_match=if_match)  # ty: ignore[invalid-argument-type]
        except (OSError, json.JSONDecodeError, DigestConflictError, ValueError) as exc:
            err_console.print(f"[red]Error:[/red] {exc}")
            raise typer.Exit(1) from None
    payload = {
        "relPath": ref,
        "cls": type(doc).__name__,
        "fields": own_fields(doc.frontmatter()),  # ty: ignore[unresolved-attribute]
        "digest": digest,
    }
    print(json.dumps(payload, ensure_ascii=False, default=str))


@knowledge_app.command("evaluate")
def knowledge_evaluate(
    ref: Annotated[str, typer.Argument(help="Workspace-relative path of a Milestone.")],
    measure: Annotated[
        list[str],
        typer.Option(
            "--measure",
            help="CHECK=molab:asset/<id>: the registered file that holds a check's value. Repeatable.",
        ),
    ],
    path: Annotated[
        Path | None, typer.Option("--workspace", "-ws", help="Workspace root (default: cwd).")
    ] = None,
    json_out: Annotated[bool, typer.Option("--json", help="Print the fields as JSON.")] = False,
) -> None:
    """Measure a Milestone's checks from registered files and write its status.

    Each check's value is read at its span from the asset given for it. The
    bytes must be a run's own: registered by an attempt molab ran, in a run
    molab ran to success, and not swapped since by ``asset replace``. ``met`` needs
    every critical check measured and passed; a failed critical check is
    ``missed``. The same verb as ``molab.knowledge.acceptance.evaluate_milestone``.
    """
    from molab.knowledge import Milestone
    from molab.knowledge.acceptance import AcceptanceError, evaluate_milestone
    from molab.knowledge.fields import DigestConflictError

    workspace = _require_workspace(path)
    doc = _document(workspace, ref)
    if not isinstance(doc, Milestone):
        err_console.print(f"[red]Error:[/red] {ref!r} is a {type(doc).__name__}, not a Milestone.")
        raise typer.Exit(1)
    measures: dict[str, str] = {}
    for item in measure:
        check, sep, source = item.partition("=")
        if not sep or not check or not source:
            err_console.print(
                f"[red]Error:[/red] --measure takes CHECK=molab:asset/<id>, got {item!r}"
            )
            raise typer.Exit(1)
        if check in measures:
            err_console.print(f"[red]Error:[/red] check {check!r} is given two sources; name one")
            raise typer.Exit(1)
        measures[check] = source
    try:
        fields = evaluate_milestone(doc, measures)
    except (AcceptanceError, DigestConflictError) as exc:
        err_console.print(f"[red]Error:[/red] {exc}")
        raise typer.Exit(1) from None
    if json_out:
        print(json.dumps(fields.model_dump(mode="json"), ensure_ascii=False))
        return
    for item in fields.measurements:
        mark = "[green]pass[/green]" if item.passed else "[red]fail[/red]"
        rprint(f"{mark} {item.check} = {item.value}  ({item.ref})")
    rprint(f"[bold]{fields.status}[/bold] {ref}")


def _load_run(run_id: str, path: Path | None) -> object:
    """Resolve a bare run id or a ``molab:`` ref inside the workspace at *path*."""
    from molab.workspace import Workspace
    from molab.workspace.errors import AmbiguousRefError, RefNotFoundError
    from molab.workspace.refs import InvalidRefError, is_ref, qualify_run_id
    from molab.workspace.run import Run

    root = path or Path.cwd()
    try:
        workspace = Workspace.load(root)
    except FileNotFoundError:
        err_console.print(f"[red]Error:[/red] not a molab workspace: {root}")
        rprint(f"Initialise one first with [bold]molab init {root}[/bold].")
        raise typer.Exit(1) from None
    try:
        ref = run_id if is_ref(run_id) else qualify_run_id(workspace, run_id)
        found = workspace.find(ref)
    except (InvalidRefError, RefNotFoundError, AmbiguousRefError) as exc:
        err_console.print(f"[red]Error:[/red] {exc}")
        raise typer.Exit(1) from None
    if not isinstance(found, Run):
        err_console.print(f"[red]Error:[/red] {run_id!r} is not a run.")
        raise typer.Exit(1)
    return found


@knowledge_app.command("parts")
def knowledge_parts(
    run_id: Annotated[str, typer.Argument(help="Run id, or a molab:experiment/.../run/... ref.")],
    path: Annotated[
        Path | None, typer.Option("--workspace", "-ws", help="Workspace root (default: cwd).")
    ] = None,
) -> None:
    """List image parts a run emitted. The bytes stay on the assets."""
    from molab.knowledge import GeneratedParts
    from molab.workspace.run import Run

    run = _load_run(run_id, path)
    if not isinstance(run, Run):
        raise typer.Exit(1)
    try:
        parts = GeneratedParts(run).list()
    except ValueError as exc:
        err_console.print(f"[red]Error:[/red] {exc}")
        raise typer.Exit(1) from None
    if not parts:
        print(f"No generated image parts on run {run.id}.")
    for part in parts:
        print(f"{part.part}\t{part.ref}\t{part.path}")
