"""``molab workspace agents sync`` — write every level's guide for coding agents.

The managed block of each level's ``AGENTS.md`` is rendered from code
(:mod:`molab.services.agent_guide`);
the missing managed ``.gitignore`` rules are appended; the validation baseline
is written when absent. Idempotent. ``molab init`` runs it last.
"""

from __future__ import annotations

import typer

from molab.cli._common import rprint
from molab.cli._target import TargetOption, open_workspace

agents_app = typer.Typer(help="The workspace's guide for coding agents", no_args_is_help=True)


@agents_app.command("sync")
def agents_sync(target_spec: TargetOption = ".") -> None:
    """Rewrite the managed block of every level's AGENTS.md; fill missing project files."""
    from molab.services.agent_guide import sync_agent_files

    _target, _fs, ws = open_workspace(target_spec)
    result = sync_agent_files(ws)
    changed = [
        name
        for name, flag in (
            ("AGENTS.md", result.agents_written),
            (".gitignore", bool(result.ignore_rules_added)),
            (".molab/validate-baseline.json", result.baseline_written),
            (f"guides of {result.levels_updated} level(s) below", result.levels_updated),
        )
        if flag
    ]
    if changed:
        rprint(f"[green]OK[/green] agents sync {ws.root}: wrote {', '.join(changed)}")
    else:
        rprint(f"[green]OK[/green] agents sync {ws.root}: up to date")
