"""``molab project readers {add,ls,test,remove}`` — a project's own metric readers.

A reader is a Python class following the ``MetricReader`` protocol in a file
under the project (``work/readers/``). Registered here, it runs at ingest and
writes the attempt's ``metrics.mlp.jsonl``; the registration lives in the
project record (:mod:`molab.plugins.metrics_ingest.project_readers`).
"""

from __future__ import annotations

import getpass
from typing import TYPE_CHECKING, Annotated

import typer
from rich.table import Table

from molab.cli._address import ProjectOption, open_ws, project_of
from molab.cli._common import console, rprint
from molab.cli._out import JsonOption, emit_json, fail
from molab.cli._target import TargetOption

if TYPE_CHECKING:
    from molab.plugins.metrics_ingest.project_readers import ReaderRow, ReaderTest
    from molab.workspace import Project, Workspace

readers_app = typer.Typer(
    help="A project's metric readers: Python classes run at ingest.", no_args_is_help=True
)


def _project(ws: Workspace, spec: str | None) -> Project:
    """The project ``-p`` names, or the workspace's only project."""
    if spec is not None:
        return project_of(ws, spec)
    projects = ws.list_projects()
    if len(projects) != 1:
        names = ", ".join(p.name for p in projects) or "none"
        fail("name the project with -p", hint=f"Projects: {names}")
    return projects[0]


def _agent():
    from molab.workspace.history import AgentRef

    who = getpass.getuser()
    return AgentRef(id=who, type="person", name=who)


def reader_row_json(row: ReaderRow) -> dict[str, object]:
    """One reader as ``ls --json`` prints it."""
    return {
        "name": row.name,
        "kind": row.kind,
        "source": row.source,
        "format": row.format,
        "patterns": list(row.patterns),
        "matched": row.matched,
        "sniff_failed": row.sniff_failed,
        "error": row.error,
    }


def reader_test_json(test: ReaderTest) -> dict[str, object]:
    """A dry run as ``test --json`` prints it."""
    example = test.unreadable_example
    return {
        "name": test.name,
        "format": test.format,
        "matched": test.matched,
        "read": test.read,
        "unreadable": test.unreadable,
        "unreadable_example": None
        if example is None
        else {"path": example[0], "reason": example[1]},
        "records": test.records,
        "series": test.series,
        "error": test.error,
    }


@readers_app.command("add")
def readers_add(
    source: Annotated[
        str,
        typer.Argument(
            help="FILE:CLASS, the file relative to the project (work/readers/x.py:Reader)."
        ),
    ],
    name: Annotated[str, typer.Option("--name", help="The reader's name in this project.")],
    pattern: Annotated[
        list[str],
        typer.Option("--pattern", help="A glob over paths inside an attempt (repeatable)."),
    ],
    project: ProjectOption = None,
    as_json: JsonOption = False,
    target_spec: TargetOption = ".",
) -> None:
    """Register a reader in the project record, once it loads."""
    from pydantic import ValidationError

    from molab.plugins.metrics_ingest.project_readers import (
        ProjectReaderSpec,
        ReaderError,
        add_reader,
        list_readers,
    )

    ws = open_ws(target_spec)
    owner = _project(ws, project)
    try:
        spec = ProjectReaderSpec(name=name, source=source, patterns=tuple(pattern))
        add_reader(owner, spec, agent=_agent())
    except ValidationError as exc:
        fail("; ".join(error["msg"] for error in exc.errors()))
    except ReaderError as exc:
        fail(str(exc))
    owner = ws.get_project(owner.id)
    row = next(r for r in list_readers(owner) if r.kind == "project" and r.name == name)
    if as_json:
        emit_json(reader_row_json(row))
        return
    rprint(
        f"[green]OK[/green] reader {name} ({row.format}) matches {row.matched} file(s) "
        f"in project {owner.name}"
    )


@readers_app.command("ls")
def readers_ls(
    project: ProjectOption = None, as_json: JsonOption = False, target_spec: TargetOption = "."
) -> None:
    """List the built-in and project readers, with the files each matches in the project."""
    from molab.plugins.metrics_ingest.project_readers import list_readers

    ws = open_ws(target_spec)
    rows = list_readers(_project(ws, project))
    if as_json:
        emit_json([reader_row_json(row) for row in rows])
        return
    if not rows:
        rprint(
            "[yellow]No readers.[/yellow] Install a reader package or `molab project readers add`."
        )
        return
    table = Table(title="Metric readers")
    for column in ("Name", "Kind", "Format", "Patterns", "Files", "Sniff failed", "Source"):
        table.add_column(column, overflow="fold")
    for row in rows:
        table.add_row(
            row.name,
            row.kind,
            row.format or "",
            " ".join(row.patterns),
            "" if row.error else str(row.matched),
            "" if row.error else str(row.sniff_failed),
            f"[red]{row.error}[/red]" if row.error else row.source,
        )
    console.print(table)


@readers_app.command("test")
def readers_test(
    name: Annotated[str, typer.Argument(help="A project reader's name, or a built-in format.")],
    project: ProjectOption = None,
    as_json: JsonOption = False,
    target_spec: TargetOption = ".",
) -> None:
    """Dry-run a reader on the files it matches in the project; nothing is written."""
    from molab.plugins.metrics_ingest.project_readers import ReaderError, try_reader

    ws = open_ws(target_spec)
    try:
        result = try_reader(_project(ws, project), name)
    except ReaderError as exc:
        fail(str(exc))
    if as_json:
        emit_json(reader_test_json(result))
        return
    if result.error:
        fail(result.error)
    rprint(
        f"[bold]{name}[/bold] ({result.format}): {result.matched} file(s) matched, "
        f"{result.read} read, {result.unreadable} unreadable, {result.records} record(s)"
    )
    if result.unreadable_example is not None:
        path, reason = result.unreadable_example
        rprint(f"  [yellow]unreadable[/yellow] {path}: {reason}")
    if result.series:
        rprint(f"  series: {', '.join(result.series)}")


@readers_app.command("remove")
def readers_remove(
    name: Annotated[str, typer.Argument(help="The project reader's name.")],
    project: ProjectOption = None,
    target_spec: TargetOption = ".",
) -> None:
    """Drop a reader's registration from the project record (its file stays)."""
    from molab.plugins.metrics_ingest.project_readers import ReaderError, remove_reader

    ws = open_ws(target_spec)
    owner = _project(ws, project)
    try:
        remove_reader(owner, name, agent=_agent())
    except ReaderError as exc:
        fail(str(exc))
    rprint(f"[green]OK[/green] removed reader {name} from project {owner.name}")
