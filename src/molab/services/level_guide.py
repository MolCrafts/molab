"""The level part of every ``AGENTS.md``: what the level is, its names, the way down and up.

Each level of a workspace (the workspace, a project, an experiment, a run)
has an ``AGENTS.md`` whose managed block molab renders (format spec §5). An
agent entering a level reads it, then follows "Go down" into a child and
reads the child's ``AGENTS.md``: the recursion is that chain. An attempt is a
leaf with no guide; the run's guide says how to read it.

Everything here is rendered from declarations molab itself acts on — the
record models, the validator's legal names (``layout_names.legal_names``),
the catalog containers — and depends only on the level's kind, never on its
children. So ten thousand runs share one guide text, and the guide changes
only when molab does.
"""

from __future__ import annotations

from functools import cache
from typing import Final

__all__ = ["LEVELS", "LEVEL_COMMANDS", "level_sections"]

#: The record levels, top down.
LEVELS: Final = ("workspace", "project", "experiment", "run")

_RECORD_TYPE: Final = {
    "workspace": "workspace.root",
    "project": "workspace.project",
    "experiment": "workspace.experiment",
    "run": "workspace.run",
}

_RUN_ADOPT: Final = (
    "molab runs adopt RUN -p PROJECT -e EXPERIMENT --product TASK=PATH --log FILE "
    "--job FILE --source FILE [--params '{...}'] [--mode MODE]"
)

#: ``(what you want to do here, the molab command that does it)`` per level.
#: Every command resolves in the ``molab`` CLI (pinned by a test).
LEVEL_COMMANDS: Final[dict[str, tuple[tuple[str, str], ...]]] = {
    "workspace": (
        ("List the projects", "molab workspace ls ."),
        ("Create a project", "molab project create NAME"),
        (
            "See what is out of step: asset bytes, runs whose inputs changed, sealed evidence",
            "molab history status",
        ),
        ("See what changed since a version", "molab history diff REV"),
    ),
    "project": (
        ("List the experiments", "molab workspace ls ."),
        ("Create an experiment", "molab experiment create NAME -p PROJECT"),
        ("Import external data", "molab asset import TITLE PATH -p PROJECT"),
        ("Every run of the project, as JSON", "molab runs list -p PROJECT --json"),
    ),
    "experiment": (
        ("List the runs", "molab workspace ls ."),
        ("Preview what the workflow would run, writing nothing", "molab run workflow.py --dry-run"),
        ("Execute the workflow", "molab run workflow.py"),
        ("Create a run", "molab runs create -e EXPERIMENT --params '{...}'"),
        (
            "Rank the runs by a metric, filtered",
            "molab runs compare -e EXPERIMENT --where 'metrics.KEY < X' --sort -metrics.KEY",
        ),
        ("Record a job that ran outside molab", _RUN_ADOPT),
        ("Empty old scratch entries", "molab experiment scratch clean --older-than 7d"),
    ),
    "run": (
        (
            "Keep a live molplot spec from stdin, without image files",
            "molab runs figure RUN NAME -",
        ),
        ("List the attempts", "molab workspace ls ."),
        ("The run and every attempt, as JSON", "molab runs info RUN --json"),
        ("Why the last attempt failed", "molab runs logs RUN --stream traceback"),
        ("Record a job that ran outside molab", _RUN_ADOPT),
        ("Cancel the active attempt", "molab runs cancel RUN"),
        ("Delete the run (cancel an active attempt first)", "molab runs delete RUN --yes"),
    ),
}


def _md(text: str) -> str:
    return text.replace("``", "`")


def _fields(level: str) -> str:
    from molab.workspace.models import (
        ExperimentMetadata,
        ProjectMetadata,
        RunMetadata,
        WorkspaceMetadata,
    )

    model = {
        "workspace": WorkspaceMetadata,
        "project": ProjectMetadata,
        "experiment": ExperimentMetadata,
        "run": RunMetadata,
    }[level]
    return ", ".join(f"`{name}`" for name in model.model_fields if name != "type")


def _names(level: str) -> str:
    from molab.workspace.layout_names import legal_names

    from .workspace_check import host_extra

    directories, files = legal_names(level, extra=host_extra())
    shown_dirs = " · ".join(f"`{name}/`" for name in sorted(directories))
    shown_files = " · ".join(f"`{name}`" for name in sorted(files))
    return f"Directories: {shown_dirs}. Files: {shown_files}."


def _down(level: str) -> list[str]:
    from molab.workspace.execution_fields import EXECUTION_RECORD_FILENAME
    from molab.workspace.naming import (
        AGENT_GUIDE_FILENAME,
        EXECUTION_CONTAINER,
        EXPERIMENT_CONTAINER,
        MOLAB_DIR,
        PROJECT_CONTAINER,
        RUN_CONTAINER,
        execution_slug,
    )

    if level == "run":
        attempt = f"{EXECUTION_CONTAINER}/{execution_slug(1)}/"
        return [
            f"Each attempt of this run is `{attempt}` (`e01`, `e02`, …; an id is never reused). "
            f"Their summary is `{MOLAB_DIR}/{EXECUTION_CONTAINER}.jsonl`; refresh it with "
            "`molab workspace ls .`. An attempt is a leaf with no guide:",
            "",
            f"- `{EXECUTION_RECORD_FILENAME}` is the attempt: its `status` goes `queued` → "
            "`running` → `succeeded`, `stopped` (finished, goal not met; `outcome_reason` says "
            "why), `failed`, `cancelled` or `interrupted`, and it is sealed "
            "(`sealed_at`) when the attempt ends. A sealed attempt never changes.",
            "- Failure evidence is `run.log` and `traceback.txt`; what each task wrote is "
            "`out/<task>/`.",
            "- Never write into an attempt. Record a job that ran outside molab with "
            "`molab runs adopt`.",
        ]
    container, child = {
        "workspace": (PROJECT_CONTAINER, "project"),
        "project": (EXPERIMENT_CONTAINER, "experiment"),
        "experiment": (RUN_CONTAINER, "run"),
    }[level]
    named = "its parameters, sorted" if child == "run" else f"a slug of the {child} name"
    return [
        f"Each {child} is `{container}/<name>/` (the name is {named}). Their summary is "
        f"`{MOLAB_DIR}/{container}.jsonl`; refresh it with `molab workspace ls .`. "
        f"**Entering {'an' if child[0] in 'aeiou' else 'a'} {child}, read its "
        f"`{AGENT_GUIDE_FILENAME}` first.**",
    ]


@cache
def level_sections(level: str) -> str:
    """The level part of *level*'s managed block (no markers), as markdown.

    Args:
        level: One of :data:`LEVELS`.
    """
    from molab.workspace.entity_record import INDEX_FILENAME
    from molab.workspace.naming import AGENT_GUIDE_FILENAME, MOLAB_DIR

    lines = [
        f"### This level: {level}",
        "",
        f"`{INDEX_FILENAME}` is this {level}'s record. Its frontmatter, `type: "
        f"{_RECORD_TYPE[level]}` and the fields {_fields(level)}, is molab's: never edit it. "
        "The body below the closing `---` is the narrative, yours to write "
        "(`molab workspace record write --from FILE`).",
        "",
        "### Names here",
        "",
        _names(level),
        f"Anything else is a stray: `molab check path PATH` refuses it and `molab check tree` "
        f"reports it. `{MOLAB_DIR}/` holds molab's locks and caches; never write into it. "
        "Knowledge documents go under `knowledges/` through `molab knowledge write`.",
        "",
        "### What to do here",
        "",
        "| to | run |",
        "|---|---|",
        *(f"| {task} | `{command}` |" for task, command in LEVEL_COMMANDS[level]),
        "",
        "### Go down",
        "",
        *_down(level),
    ]
    if level != "workspace":
        parent = LEVELS[LEVELS.index(level) - 1]
        lines += ["", "### Go up", "", f"The {parent} above: `../../{AGENT_GUIDE_FILENAME}`."]
    return _md("\n".join(lines))
