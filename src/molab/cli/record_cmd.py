"""``molab workspace record {show,write}`` — read and write a record's ``index.md``.

Each Folder's ``index.md`` is its record: the frontmatter is molab's (the
canonical fields) and the body is the narrative a person or an agent writes.

* ``show`` prints one ``index.md``: whole, its frontmatter, or its body.
* ``write`` replaces the body only (``Folder.write_index``); the frontmatter
  is kept. Text that carries a frontmatter differing from the record is
  refused.

With no ``-p`` / ``-e`` / ``--run``, ``show`` and ``write`` address the
workspace root. ``--run`` takes a run's id, ref or directory on its own.
"""

from __future__ import annotations

import sys
from pathlib import Path
from typing import TYPE_CHECKING, Annotated

import typer

from molab.cli._address import (
    ExperimentOption,
    ProjectOption,
    experiment_of,
    project_of,
    run_of,
)
from molab.cli._common import rprint
from molab.cli._out import err_console
from molab.cli._target import TargetOption, open_workspace

if TYPE_CHECKING:
    from molab.workspace import Folder, Workspace

record_app = typer.Typer(help="Read and write a record's index.md", no_args_is_help=True)

RunOption = Annotated[
    str | None, typer.Option("--run", help="Run: its id, molab: ref or directory.")
]


def _folder(ws: Workspace, project: str | None, experiment: str | None, run: str | None) -> Folder:
    """The Folder the flags name: a run, an experiment, a project, or the workspace."""
    if run is not None:
        return run_of(ws, run)
    if experiment is not None:
        return experiment_of(ws, project, experiment)
    if project is not None:
        return project_of(ws, project)
    return ws


@record_app.command("show")
def record_show(
    project: ProjectOption = None,
    experiment: ExperimentOption = None,
    run: RunOption = None,
    frontmatter_only: Annotated[
        bool, typer.Option("--frontmatter", help="Print only the frontmatter (the record).")
    ] = False,
    body_only: Annotated[bool, typer.Option("--body", help="Print only the body.")] = False,
    target_spec: TargetOption = ".",
) -> None:
    """Print one record's index.md (whole, --frontmatter, or --body)."""
    from molab import frontmatter
    from molab.workspace.entity_record import INDEX_FILENAME

    if frontmatter_only and body_only:
        err_console.print("[red]Error:[/red] pass at most one of --frontmatter, --body")
        raise typer.Exit(2)
    _target, _fs, ws = open_workspace(target_spec)
    folder = _folder(ws, project, experiment, run)
    path = folder.fs.join(folder.resolve(), INDEX_FILENAME)
    try:
        text = folder.fs.read_text(path)
    except FileNotFoundError:
        err_console.print(f"[red]Error:[/red] no {INDEX_FILENAME} at {folder.resolve()}")
        raise typer.Exit(1) from None
    meta, body = frontmatter.split(text)
    if frontmatter_only:
        out = frontmatter.dump(meta, "") if meta else ""
    elif body_only:
        out = body
    else:
        out = text
    sys.stdout.write(out)


@record_app.command("write")
def record_write(
    source: Annotated[
        str, typer.Option("--from", help="File holding the new body, or - for stdin.")
    ],
    project: ProjectOption = None,
    experiment: ExperimentOption = None,
    run: RunOption = None,
    target_spec: TargetOption = ".",
) -> None:
    """Replace the body of one record's index.md; its frontmatter is kept."""
    from molab import frontmatter
    from molab.workspace.entity_record import read_record

    text = sys.stdin.read() if source == "-" else Path(source).read_text(encoding="utf-8")
    _target, _fs, ws = open_workspace(target_spec)
    folder = _folder(ws, project, experiment, run)
    record = read_record(folder.fs, folder.resolve())
    if record is None:
        err_console.print(f"[red]Error:[/red] no record at {folder.resolve()}")
        raise typer.Exit(1)
    meta, body = frontmatter.split(text)
    if meta:
        if meta != dict(record.canonical):
            err_console.print(
                "[red]Error:[/red] the text carries a frontmatter that differs from the "
                "record; the frontmatter is molab's — pass the body only."
            )
            raise typer.Exit(1)
    else:
        body = text
    path = folder.write_index(body)
    rprint(f"[green]OK[/green] wrote the body of {path}")
