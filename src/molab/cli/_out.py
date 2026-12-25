"""Where the CLI writes: results to stdout, problems to stderr.

An agent reads a command's stdout (``--json`` is one JSON document there)
and its exit code; anything that is not the result goes to stderr, so a
pipe never carries an error message into a parser. Kept to ``rich`` and the
standard library so the hook path (``molab check hook``) stays light.
"""

from __future__ import annotations

import json
from typing import Annotated, NoReturn

import typer
from rich.console import Console

__all__ = ["JsonOption", "emit_json", "err_console", "fail"]

#: ``--json`` on a read command: the result as one JSON document on stdout.
JsonOption = Annotated[bool, typer.Option("--json", help="Print one JSON document on stdout.")]

#: Errors and warnings. ``Console`` looks ``sys.stderr`` up at each print,
#: so a test runner's capture sees it.
err_console = Console(stderr=True)


def fail(message: str, *, hint: str | None = None, code: int = 1) -> NoReturn:
    """Print ``Error: message`` (and *hint*) to stderr and exit with *code*."""
    err_console.print(f"[red]Error:[/red] {message}")
    if hint:
        err_console.print(f"  {hint}")
    raise typer.Exit(code)


def emit_json(data: object) -> None:
    """Print *data* as one JSON document on stdout (``--json``)."""
    typer.echo(json.dumps(data, indent=2, default=str, ensure_ascii=False))
