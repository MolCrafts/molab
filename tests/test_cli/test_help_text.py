"""Every visible CLI command says what it does in one line of help."""

from __future__ import annotations

from collections.abc import Iterator
from typing import Any

import typer.main

from molab.cli import app


def _visible_commands(group: Any, prefix: str = "") -> Iterator[tuple[str, Any]]:
    for name, command in group.commands.items():
        if command.hidden:
            continue
        path = f"{prefix}{name}"
        yield path, command
        if hasattr(command, "commands"):
            yield from _visible_commands(command, f"{path} ")


def test_every_visible_command_has_help() -> None:
    root = typer.main.get_command(app)

    missing = [
        path
        for path, command in _visible_commands(root)
        if not (command.help or command.short_help or "").strip()
    ]

    assert missing == []
