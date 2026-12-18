"""molab CLI — a short top level of verbs and noun groups.

Verbs: ``init`` / ``run`` / ``serve`` (plus the hidden molq worker entry
``execute``). Noun groups: ``project`` / ``experiment`` (with ``scratch``) /
``runs`` / ``asset`` / ``knowledge`` / ``history`` / ``workspace`` (``info`` /
``context`` / ``explore`` / ``monitor`` / ``index`` / ``agents``) / ``target``
(with ``connect`` / ``exec`` / ``shell`` / ``sync`` / ``push`` / ``pull``) /
``check`` / ``config`` / ``auth``. A command lives in the group of the noun it
acts on. Each workspace-bound command resolves its execution target via
:mod:`molab.cli._target`, names a project / experiment / run through
:mod:`molab.cli._address`, and writes results to stdout and errors to stderr
through :mod:`molab.cli._out`.
"""

from __future__ import annotations

import contextlib

import typer
from mollog import get_logger

from molab.cli import connect_cmd as _connect_cmd
from molab.cli._app import app, workspace_app

# ── init (top-level command function) ────────────────────────────────────────
from molab.cli.init_cmd import init as _init_cmd

# ── Verbs — self-register on `app` via @app.command when imported ─────────────
from molab.cli.workspace import context as _context
from molab.cli.workspace import execute_cmd as _execute_cmd
from molab.cli.workspace import explore as _explore
from molab.cli.workspace import lifecycle as _lifecycle
from molab.cli.workspace import ls_cmd as _ls_cmd
from molab.cli.workspace import monitor as _monitor
from molab.cli.workspace import run as _run
from molab.cli.workspace import serve as _serve
from molab.cli.workspace import sync as _sync

app.command(name="init")(_init_cmd)

# ── Noun groups (resource CRUD) — flat at top level ──────────────────────────
from molab.cli.prune import register as _register_prune  # noqa: E402
from molab.cli.target_cmd import target_app  # noqa: E402
from molab.cli.workspace import runs_adopt as _runs_adopt  # noqa: E402 — `runs adopt`
from molab.cli.workspace import runs_cancel as _runs_cancel  # noqa: E402 — `runs cancel`
from molab.cli.workspace import runs_delete as _runs_delete  # noqa: E402 — `runs delete`
from molab.cli.workspace.asset_cmd import asset_app  # noqa: E402
from molab.cli.workspace.experiment_cmd import experiment_app  # noqa: E402
from molab.cli.workspace.project_cmd import project_app  # noqa: E402
from molab.cli.workspace.runs_cmd import run_app  # noqa: E402

_register_prune(run_app)  # add `prune` to the runs group (list / info / prune / …)
from molab.cli.workspace.compare_cmd import register as _register_compare  # noqa: E402

_register_compare(run_app)  # `runs compare`: side by side by parameters and metrics (G15)
from molab.cli import export_cmd as _export_cmd  # noqa: E402 — `experiment export`
from molab.cli import target_exec as _target_exec  # noqa: E402 — `target exec` / `target shell`

app.add_typer(project_app, name="project")
app.add_typer(experiment_app, name="experiment")
app.add_typer(run_app, name="runs")
app.add_typer(asset_app, name="asset")
app.add_typer(target_app, name="target")

# ── git checkpoint projection group ──────────────────────────────────────────
from molab.cli.history_cmd import history_app  # noqa: E402

app.add_typer(history_app, name="history")

# ── a record's index.md: show it, write its body ───────────────────────────
from molab.cli.record_cmd import record_app  # noqa: E402

workspace_app.add_typer(record_app, name="record")

# ── agent paths: scratch, the agent guide, the hook checks (D90 / D91) ───────
from molab.cli.agents_cmd import agents_app  # noqa: E402
from molab.cli.check_cmd import check_app  # noqa: E402
from molab.cli.scratch_cmd import scratch_app  # noqa: E402

experiment_app.add_typer(scratch_app, name="scratch")

# ── a project's own metric readers (run at ingest) ───────────────────────────
from molab.cli.workspace.project_readers_cmd import readers_app  # noqa: E402

project_app.add_typer(readers_app, name="readers")
workspace_app.add_typer(agents_app, name="agents")
app.add_typer(workspace_app, name="workspace")
app.add_typer(check_app, name="check")

# ── session + config groups ──────────────────────────────────────────────────


from molab.cli.config_cmd import config_app  # noqa: E402

app.add_typer(config_app, name="config")

# ── auth (filesystem users + gh-shaped login) ────────────────────────────────
from molab.cli.auth_cmd import auth_app  # noqa: E402

app.add_typer(auth_app, name="auth")

# ── knowledge group (OKF notes + literature) ─────────────────────────────────
from molab.cli.knowledge_cmd import knowledge_app  # noqa: E402

app.add_typer(knowledge_app, name="knowledge")

# ── Third-party CLI plugin discovery ─────────────────────────────────────────
_logger = get_logger(__name__)


def _register_third_party_cli_plugins(app: typer.Typer) -> None:
    from molab.plugins import discover_cli_plugins

    for plugin in discover_cli_plugins():
        try:
            plugin.register(app)
        except Exception as exc:
            _logger.warning(f"plugin '{plugin.id}' register raised; skipping: {exc}")


_register_third_party_cli_plugins(app)
