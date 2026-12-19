"""Check a stop event, proposed path, command or workspace tree."""

from __future__ import annotations

import json
from pathlib import Path
from typing import Annotated

import typer

from molab.cli._common import rprint
from molab.cli._out import err_console

check_app = typer.Typer(
    help="Ask whether a write, a shell command, a session's files, or the tree keeps the workspace legal (agent hooks).",
    no_args_is_help=True,
)


def _emit(verdict: object, json_out: bool) -> None:
    from molab.services.workspace_check import Verdict

    assert isinstance(verdict, Verdict)
    if json_out:
        print(json.dumps(verdict.model_dump(mode="json"), ensure_ascii=False))
        return
    if not verdict.in_workspace:
        rprint(f"[dim]{verdict.reason}[/dim]")
        return
    label = "[green]allowed[/green]" if verdict.allowed else "[red]refused[/red]"
    rprint(f"{label} {verdict.path or ''}".rstrip())
    if verdict.reason:
        rprint(f"  {verdict.reason}")
    if verdict.command:
        rprint(f"  use: {verdict.command}")
    # Rule ids are printed bare: rich would eat a bracketed ``[layout.stray]``.
    for issue in verdict.issues:
        detail = f": {issue.detail}" if issue.detail else ""
        rprint(f"  {issue.severity} {issue.rule} — {issue.path}{detail}")
        if issue.hint:
            rprint(f"      [dim]hint:[/dim] {issue.hint}")


@check_app.command("path")
def check_path(
    path: Annotated[str, typer.Argument(help="The file about to be written or edited.")],
    op: Annotated[str, typer.Option("--op", help="write or edit.")] = "write",
    content_file: Annotated[
        Path | None,
        typer.Option("--content-file", help="A file holding the full content after the change."),
    ] = None,
    json_out: Annotated[bool, typer.Option("--json", help="Print the verdict as JSON.")] = False,
) -> None:
    """Would this write keep the workspace legal? Refusals name the molab command to use."""
    from molab.services.path_check import check_path as _check

    if op not in ("write", "edit"):
        err_console.print(f"[red]Error:[/red] --op must be write or edit, got {op!r}")
        raise typer.Exit(2)
    content = None
    if content_file is not None:
        try:
            content = content_file.read_text(encoding="utf-8")
        except (OSError, UnicodeDecodeError) as exc:
            err_console.print(f"[red]Error:[/red] cannot read --content-file: {exc}")
            raise typer.Exit(1) from None
    _emit(_check(path, op, content), json_out)


@check_app.command("command")
def check_command_cmd(
    command: Annotated[
        str, typer.Option("--command", help="The shell command. It is not executed.")
    ],
    cwd: Annotated[
        str, typer.Option("--cwd", help="The directory the command would run in.")
    ] = ".",
    json_out: Annotated[bool, typer.Option("--json", help="Print the verdict as JSON.")] = False,
) -> None:
    """Would the files this command writes keep the workspace legal?"""
    from molab.services.path_check import check_command as _check

    _emit(_check(command, cwd), json_out)


@check_app.command("hook")
def check_hook_cmd() -> None:
    """Answer an agent hook: its event as JSON on stdin, the hook's answer as JSON on stdout.

    The whole of a hook is ``molab check hook``. Exit 1 when the event cannot
    be read, which an agent reports without blocking anything. When the check
    itself fails, the answer is one line for the user (``systemMessage``) and
    exit 0: never a traceback, and the session is not blocked by molab's own fault.
    """
    import sys

    from molab.services.agent_hook import answer

    try:
        event = json.loads(sys.stdin.read())
    except ValueError as exc:
        err_console.print(f"[red]Error:[/red] the hook event is not JSON: {exc}")
        raise typer.Exit(1) from None
    if not isinstance(event, dict):
        err_console.print("[red]Error:[/red] the hook event is not a JSON object")
        raise typer.Exit(1)
    try:
        said = answer(event)
    except (OSError, ValueError, TypeError, KeyError) as exc:
        err_console.print(f"[red]Error:[/red] cannot read stop record: {exc}")
        raise typer.Exit(1) from None
    except Exception as exc:  # the checker itself failed: say so in one line
        first = (str(exc).strip().splitlines() or [type(exc).__name__])[0]
        said = {"systemMessage": f"molab could not check this session's files: {first}"}
    if said is not None:
        print(json.dumps(said, ensure_ascii=False))


@check_app.command("tree")
def check_tree(
    directory: Annotated[str, typer.Argument(help="Any directory inside the workspace.")] = ".",
    snapshot: Annotated[
        str | None,
        typer.Option("--snapshot", help="Record the current errors under this name."),
    ] = None,
    since: Annotated[
        str | None,
        typer.Option("--since", help="Report only errors the named snapshot did not have."),
    ] = None,
    new_only: Annotated[
        bool,
        typer.Option("--new-only", help="Report only errors the workspace baseline did not have."),
    ] = False,
    update_baseline: Annotated[
        bool,
        typer.Option("--update-baseline", help="Record the current errors as the baseline."),
    ] = False,
    strict: Annotated[bool, typer.Option("--strict", help="Also exit 1 on a warning.")] = False,
    json_out: Annotated[bool, typer.Option("--json", help="Print the verdict as JSON.")] = False,
) -> None:
    """Check the enclosing workspace against the layout and knowledge laws.

    Read-only unless it records a snapshot or the baseline. Exits 1 when the
    tree is refused, so it drops into a pre-commit hook or a CI step. For a
    remote workspace: ``molab target exec -- molab check tree``.
    """
    from molab.services.workspace_check import check_tree as _check

    modes = (snapshot is not None, since is not None, new_only, update_baseline)
    if sum(modes) > 1:
        err_console.print(
            "[red]Error:[/red] pass at most one of --snapshot, --since, --new-only, "
            "--update-baseline"
        )
        raise typer.Exit(2)
    verdict = _check(
        directory,
        since=since,
        snapshot=snapshot,
        new_only=new_only,
        update_baseline=update_baseline,
    )
    _emit(verdict, json_out)
    warned = any(issue.severity == "warning" for issue in verdict.issues)
    if verdict.in_workspace and (not verdict.allowed or (strict and warned)):
        raise typer.Exit(1)
