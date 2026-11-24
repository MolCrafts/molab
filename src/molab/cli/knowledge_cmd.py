"""``molab knowledge`` — notes and literature from the CLI.

Commands open a tree with :class:`molab.knowledge.Knowledge` and read one file
as the class named in its frontmatter. ``import literature`` writes
:class:`Literature` documents. ``--pdf`` stores one work's file as a project asset
(copied or moved, as asked); ``--zotero`` reads a library whose PDFs are pointed
at, never copied.
"""

from __future__ import annotations

import os
import sqlite3
from enum import StrEnum
from pathlib import Path
from typing import TYPE_CHECKING, Annotated, NoReturn

import typer

from molab.cli._common import rprint

if TYPE_CHECKING:
    from molab.workspace import Project, Workspace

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
        rprint(f"[red]Error:[/red] Zotero database not found: {db}")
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
    rprint(f"[red]Error:[/red] {message}")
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
            rprint(
                f"[red]Error:[/red] {db} is locked — close Zotero and retry "
                "(the import only ever reads the database)."
            )
        else:
            rprint(f"[red]Error:[/red] {db} is not a Zotero database ({exc}).")
            rprint(
                "Expected the [bold]zotero.sqlite[/bold] library file from your "
                "Zotero data directory."
            )
        raise typer.Exit(1) from exc

    rprint(f"[green]OK[/green] Imported {len(refs)} literature record(s) into {host.resolve()}")
    for ref in refs:
        meta = ref.record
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
    from molab.knowledge.write import write_knowledge
    from molab.workspace.artifact_repository import content_ref

    # Every refusal comes before the import: a move cannot be taken back.
    with pdf.open("rb") as handle:
        if handle.read(5) != b"%PDF-":
            _fail(f"not a PDF: {pdf}")
    if action is SourceAction.MOVE and pdf.is_symlink():
        _fail(f"{pdf} is a symlink; move its target, or use --action copy.")
    # The slug is the name, so one name never reaches two documents.
    if slugify(name) != name:
        _fail(f"NAME must be a slug, e.g. {slugify(name)!r}.")
    try:
        located = Literature(owner, name)  # ty: ignore[invalid-argument-type]
        existing = _open_document(located.path, fs=workspace.fs)
    except KnowledgeNotFoundError:
        existing = None
    if existing is not None and not isinstance(existing, Literature):
        _fail(f"{name!r} is a {type(existing).__name__}, not Literature.")
    if existing is None and "title" not in bib:
        _fail("a new record needs --title.")

    repo = owner.data_assets
    asset = next((item for item in repo.list() if item.title == name), None)
    if asset is not None:
        held = repo.versions(asset.id)[-1].content
        if held is None or held.digest != content_ref(workspace.fs, pdf).digest:
            _fail(f"asset {name!r} already holds other bytes ({asset.id}).")
        print(f"present\t{name}\t{asset.id}")
        if action is SourceAction.MOVE:
            rprint(f"[yellow]Note:[/yellow] already imported; source left at {pdf}")
    else:
        try:
            asset = repo.import_asset(
                name,
                pdf.resolve(),
                action=action.value,
                meta={"role": "literature", "media_type": "application/pdf"},
            )
        except (FileNotFoundError, NotImplementedError, ValueError, OSError) as exc:
            _fail(str(exc))
        print(f"{action.value}\t{name}\t{asset.id}")

    record = {**bib, "pdf_asset_id": asset.id}
    if existing is None:
        record["source"] = "manual"
    doc = write_knowledge(
        owner,
        name=name,
        of=Literature,
        created_by=created_by,
        text=text,
        title=str(bib.get("title") or name),
        record=record,
        fs=workspace.fs,
    )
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
        Path | None, typer.Option("--path", help="Workspace root; defaults to cwd.")
    ] = None,
) -> None:
    """Import literature: one work from a file, or a Zotero library.

    Give one source. ``--pdf`` imports the work NAME. The file becomes a
    project asset: ``--action copy`` (the default) leaves the source where it
    is, ``--action move`` removes it once the asset holds the bytes. The
    document is ``<project>/knowledges/<name>.md`` and names the asset in
    ``pdf_asset_id``. The same bytes are not imported twice, and other bytes
    under the same name are refused.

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
        Path | None, typer.Option("--path", help="Workspace root; defaults to cwd.")
    ] = None,
) -> None:
    """List every registered knowledge base and where it lives."""
    from rich import print as _rich_print
    from rich.table import Table

    from molab.knowledge.sources import KnowledgeSourceStore

    entries = KnowledgeSourceStore(_workspace_root(path)).list()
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
        Path | None, typer.Option("--path", help="Workspace root; defaults to cwd.")
    ] = None,
) -> None:
    """Register a knowledge base so searches can reach it by name."""
    from pydantic import ValidationError

    from molab.knowledge.sources import KnowledgeScope, KnowledgeSourceStore, WikiSource

    ws_root = _workspace_root(path)
    scope = KnowledgeScope.WORKSPACE if workspace_scope else KnowledgeScope.USER
    if scope is KnowledgeScope.WORKSPACE and ws_root is None:
        rprint("[red]Error:[/red] --workspace needs a molab workspace; none found here.")
        raise typer.Exit(1)
    try:
        source = WikiSource(name=name, root=str(root.expanduser()), description=description)
    except ValidationError:
        rprint(f"[red]Error:[/red] invalid source name {name!r}.")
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
        Path | None, typer.Option("--path", help="Workspace root; defaults to cwd.")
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
        rprint(f"[red]Error:[/red] no {scope} knowledge source named {name!r}.")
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
        rprint(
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
    concept_type: Annotated[
        str | None,
        typer.Option(
            "--type",
            help="Knowledge class name filter (Note, Literature, Finding, ...).",
        ),
    ] = None,
    tag: Annotated[str | None, typer.Option("--tag", help="Only concepts with this tag.")] = None,
    limit: Annotated[int, typer.Option("--limit", help="Maximum hits to show.")] = 10,
    path: Annotated[
        Path | None, typer.Option("--path", help="Workspace root; defaults to cwd.")
    ] = None,
) -> None:
    """Search the knowledge bases — every registered wiki plus this workspace.

    Keyword-ranked (BM25F), so a question in your own words finds the document
    that answers it; Chinese works without a segmenter. Read a hit in full with
    ``molab knowledge read <ref>``.
    """
    from rich import print as _rich_print
    from rich.table import Table

    from molab.knowledge import Knowledge
    from molab.knowledge.concepts import _product
    from molab.knowledge.sources import KnowledgeSourceStore

    ws_root = _workspace_root(path)
    try:
        cls = _product(concept_type) if concept_type else None
    except ValueError as exc:
        rprint(f"[red]Error:[/red] {exc}")
        raise typer.Exit(1) from None
    hits = KnowledgeSourceStore(ws_root).search(
        query,
        sources=source or None,
        workspace_root=ws_root,
        include_workspace=ws_root is not None,
        limit=limit,
        concept_type=concept_type,
        tag=tag,
        workspace_searcher=(
            (lambda: Knowledge(ws_root).search(query, of=cls, tag=tag, limit=limit))
            if ws_root is not None
            else None
        ),
    )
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


@knowledge_app.command("read")
def knowledge_read(
    ref: Annotated[
        str,
        typer.Argument(help="A '<source>:<path>' ref from search, or a workspace-relative path."),
    ],
    path: Annotated[
        Path | None, typer.Option("--path", help="Workspace root; defaults to cwd.")
    ] = None,
) -> None:
    """Print one knowledge document in full — its metadata, body and edges."""
    from molab.knowledge import KnowledgeNotFoundError
    from molab.knowledge.concepts import _open_document
    from molab.knowledge.sources import KnowledgeSourceStore, SourceNotFoundError

    ws_root = _workspace_root(path)
    source_name, _, rel = ref.partition(":") if ":" in ref else ("", "", ref)
    if source_name:
        try:
            root = KnowledgeSourceStore(ws_root).get(source_name).path()
        except SourceNotFoundError:
            rprint(f"[red]Error:[/red] no knowledge source named {source_name!r}.")
            raise typer.Exit(1) from None
    elif ws_root is not None:
        root = ws_root
    else:
        rprint("[red]Error:[/red] not a workspace — use a '<source>:<path>' ref.")
        raise typer.Exit(1)

    try:
        concept = _open_document(root / rel if rel else root)
    except (KnowledgeNotFoundError, FileNotFoundError):
        rprint(f"[red]Error:[/red] no knowledge concept at {ref!r}.")
        rprint("Find valid refs with [bold]molab knowledge search[/bold].")
        raise typer.Exit(1) from None

    rprint(f"[bold]{ref}[/bold]  [dim]{type(concept).__name__}[/dim]")
    if tags := concept.tags():
        rprint(f"[dim]tags: {', '.join(tags)}[/dim]")
    print(f"file: {concept.path}")
    rprint("")
    # The body is markdown the user wrote; print it verbatim rather than letting
    # rich reinterpret its brackets as markup.
    print(concept.read())
    if edges := concept.links():
        rprint("[dim]links:[/dim]")
        for edge in edges:
            rprint(f"  [dim][{edge.role}][/dim] {edge.target}")


def _require_workspace(path: Path | None) -> Workspace:
    """Load the workspace at *path* (cwd when omitted)."""
    from molab.workspace import Workspace

    root = path or Path.cwd()
    try:
        return Workspace.load(root)
    except FileNotFoundError:
        rprint(f"[red]Error:[/red] not a molab workspace: {root}")
        rprint(f"Initialise one first with [bold]molab init {root}[/bold].")
        raise typer.Exit(1) from None


def _host(workspace: Workspace, on: str | None) -> object:
    """The folder ``--on`` names: the workspace, a ref, a run id, or a relative path."""
    if on is None or on in {"", "."}:
        return workspace
    from molab.workspace.errors import AmbiguousRefError, RefNotFoundError
    from molab.workspace.folder import Folder
    from molab.workspace.refs import InvalidRefError, is_ref, qualify_run_id

    if is_ref(on):
        try:
            found = workspace.find(on)
        except (InvalidRefError, RefNotFoundError, AmbiguousRefError) as exc:
            rprint(f"[red]Error:[/red] {exc}")
            raise typer.Exit(1) from None
        if not isinstance(found, Folder):
            rprint(f"[red]Error:[/red] {on!r} is not a project, experiment, or run.")
            raise typer.Exit(1)
        return found
    if "/" not in on:
        try:
            return workspace.find(qualify_run_id(workspace, on))
        except (InvalidRefError, RefNotFoundError, AmbiguousRefError):
            pass
    path = Path(str(workspace.root)) / on
    return workspace.folder_at(path) or path


def _document(workspace: Workspace, ref: str) -> object:
    """Open one workspace-relative knowledge document."""
    from molab.knowledge import KnowledgeNotFoundError
    from molab.knowledge.concepts import _open_document

    try:
        return _open_document(Path(str(workspace.root)) / ref)
    except (KnowledgeNotFoundError, FileNotFoundError):
        rprint(f"[red]Error:[/red] no knowledge document at {ref!r}.")
        raise typer.Exit(1) from None


def _rel_to_workspace(workspace: Workspace, doc_path: object) -> str:
    return Path(str(doc_path)).relative_to(Path(str(workspace.root))).as_posix()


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
            help="Note, Literature, Report, Finding, Plan, or Observation.",
        ),
    ] = "Note",
    path: Annotated[
        Path | None, typer.Option("--path", help="Workspace root; defaults to cwd.")
    ] = None,
    created_by: Annotated[
        str,
        typer.Option("--created-by", help="Author recorded in the frontmatter (a person or tool)."),
    ] = "cli",
) -> None:
    """Write one knowledge document. The same verb as ``write_knowledge``."""
    from molab.knowledge.concepts import _product
    from molab.knowledge.write import normalize_sources, write_knowledge

    workspace = _require_workspace(path)
    host = _host(workspace, on)
    try:
        cls = _product(doc_class)
    except ValueError as exc:
        rprint(f"[red]Error:[/red] {exc}")
        raise typer.Exit(1) from None
    sources = (
        normalize_sources(None, default_host=host)
        if getattr(cls, "REQUIRES_SOURCES", False)
        else ()
    )
    try:
        item = write_knowledge(
            host,  # ty: ignore[invalid-argument-type]
            name=name,
            of=cls,
            sources=sources,
            created_by=created_by,
            text=text,
            fs=workspace.fs,
        )
    except (TypeError, ValueError) as exc:
        rprint(f"[red]Error:[/red] {exc}")
        raise typer.Exit(1) from None
    rprint(f"[green]OK[/green] {type(item).__name__} {_rel_to_workspace(workspace, item.path)}")


@knowledge_app.command("list")
def knowledge_list(
    path: Annotated[
        Path | None, typer.Option("--path", help="Workspace root; defaults to cwd.")
    ] = None,
) -> None:
    """List knowledge documents and TeX manuscripts. The same walk as ``GET /knowledge``."""
    from molab.knowledge import Knowledge
    from molab.knowledge.tex_docs import TEX_CLASS, iter_tex_documents

    workspace = _require_workspace(path)
    rows: list[tuple[str, str]] = []
    for item in Knowledge(workspace.root, fs=workspace.fs).walk():
        rows.append((type(item).__name__, _rel_to_workspace(workspace, item.path)))
    for absolute in iter_tex_documents(workspace.root, workspace.fs):
        rows.append((TEX_CLASS, _rel_to_workspace(workspace, absolute)))
    if not rows:
        rprint("[dim]No knowledge documents.[/dim]")
        return
    for kind, rel in sorted(rows, key=lambda row: row[1]):
        print(f"{kind}\t{rel}")


@knowledge_app.command("rename")
def knowledge_rename(
    ref: Annotated[str, typer.Argument(help="Workspace-relative document path.")],
    name: Annotated[str, typer.Argument(help="New document name.")],
    path: Annotated[
        Path | None, typer.Option("--path", help="Workspace root; defaults to cwd.")
    ] = None,
) -> None:
    """Rename one document. The same verb as ``Concept.rename``."""
    workspace = _require_workspace(path)
    doc = _document(workspace, ref)
    try:
        doc.rename(name, within=workspace.root)  # ty: ignore[unresolved-attribute]
    except FileExistsError as exc:
        rprint(f"[red]Error:[/red] {exc}")
        raise typer.Exit(1) from None
    rprint(f"[green]OK[/green] {_rel_to_workspace(workspace, doc.path)}")  # ty: ignore[unresolved-attribute]


@knowledge_app.command("move")
def knowledge_move(
    ref: Annotated[str, typer.Argument(help="Workspace-relative document path.")],
    on: Annotated[str, typer.Option("--on", help="Destination host: run id, ref, or path.")],
    path: Annotated[
        Path | None, typer.Option("--path", help="Workspace root; defaults to cwd.")
    ] = None,
) -> None:
    """Move one document onto another host. The same verb as ``Concept.move_to``."""
    workspace = _require_workspace(path)
    doc = _document(workspace, ref)
    try:
        doc.move_to(_host(workspace, on), within=workspace.root)  # ty: ignore[unresolved-attribute]
    except (FileExistsError, TypeError, ValueError) as exc:
        rprint(f"[red]Error:[/red] {exc}")
        raise typer.Exit(1) from None
    rprint(f"[green]OK[/green] {_rel_to_workspace(workspace, doc.path)}")  # ty: ignore[unresolved-attribute]


@knowledge_app.command("delete")
def knowledge_delete(
    ref: Annotated[str, typer.Argument(help="Workspace-relative document path.")],
    path: Annotated[
        Path | None, typer.Option("--path", help="Workspace root; defaults to cwd.")
    ] = None,
) -> None:
    """Delete one document. The same verb as ``Concept.delete``."""
    workspace = _require_workspace(path)
    doc = _document(workspace, ref)
    doc.delete()  # ty: ignore[unresolved-attribute]
    rprint(f"[green]OK[/green] deleted {ref}")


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
        rprint(f"[red]Error:[/red] not a molab workspace: {root}")
        rprint(f"Initialise one first with [bold]molab init {root}[/bold].")
        raise typer.Exit(1) from None
    try:
        ref = run_id if is_ref(run_id) else qualify_run_id(workspace, run_id)
        found = workspace.find(ref)
    except (InvalidRefError, RefNotFoundError, AmbiguousRefError) as exc:
        rprint(f"[red]Error:[/red] {exc}")
        raise typer.Exit(1) from None
    if not isinstance(found, Run):
        rprint(f"[red]Error:[/red] {run_id!r} is not a run.")
        raise typer.Exit(1)
    return found


@knowledge_app.command("parts")
def knowledge_parts(
    run_id: Annotated[str, typer.Argument(help="Run id, or a molab:experiment/.../run/... ref.")],
    path: Annotated[
        Path | None, typer.Option("--path", help="Workspace root; defaults to cwd.")
    ] = None,
    write: Annotated[
        bool,
        typer.Option("--write", help="Write a Report that shows every generated image part."),
    ] = False,
    narrative: Annotated[
        str,
        typer.Option("--narrative", help="Interpretation stored with --write."),
    ] = "",
    created_by: Annotated[
        str, typer.Option("--created-by", help="Author recorded on the Report.")
    ] = "molab",
    name: Annotated[
        str | None,
        typer.Option("--name", help="Report name. Defaults to parts-<run id>."),
    ] = None,
) -> None:
    """List image parts a run emitted. --write stores them as a Report."""
    from molab.knowledge import GeneratedParts
    from molab.workspace.run import Run

    run = _load_run(run_id, path)
    if not isinstance(run, Run):
        raise typer.Exit(1)
    try:
        parts = GeneratedParts(run).list()
    except ValueError as exc:
        rprint(f"[red]Error:[/red] {exc}")
        raise typer.Exit(1) from None
    if not parts:
        print(f"No generated image parts on run {run.id}.")
    for part in parts:
        print(f"{part.part}\t{part.ref}\t{part.path}")
    if not write:
        return
    text = narrative.strip() or "Generated image parts of this run."
    try:
        report = GeneratedParts(run).view(narrative=text, created_by=created_by, name=name)
    except ValueError as exc:
        rprint(f"[red]Error:[/red] {exc}")
        raise typer.Exit(1) from None
    print(f"report: {report.path}")
