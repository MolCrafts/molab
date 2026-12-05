"""The shared Typer app, and the ``workspace`` group commands register on.

Defined in its own module so command modules can register on them via
``@app.command(...)`` / ``@workspace_app.command(...)`` without importing
:mod:`molab.cli` (which imports them back — a cycle). :mod:`molab.cli`
assembles the tree.
"""

from __future__ import annotations

import typer

app = typer.Typer(
    name="molab",
    help="Git-native experiment workspace for computational simulation",
    no_args_is_help=True,
)


#: ``molab workspace …``: the workspace as a whole — statistics, structure,
#: the explorer and the run dashboard, each record's ``index.md``, the agent guide.
workspace_app = typer.Typer(
    help="The workspace as a whole: statistics, structure, records, the agent guide.",
    no_args_is_help=True,
)


def _version_callback(value: bool) -> None:
    if value:
        import molab

        typer.echo(f"molab {molab.__version__}")
        raise typer.Exit()


@app.callback()
def _main(
    version: bool = typer.Option(
        False,
        "--version",
        callback=_version_callback,
        is_eager=True,
        help="Show the molab version and exit.",
    ),
) -> None:
    """Git-native experiment workspace for computational simulation."""
