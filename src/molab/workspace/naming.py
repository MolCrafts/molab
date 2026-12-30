"""Directory names a human can read.

A workspace path is navigated by people — with ``ls``, with tab completion,
in a paper's methods section. So the path is a *name*, not an identity: an
Experiment directory is its slug, a Run directory is its parameters, an
Execution directory is its attempt number.

Identity stays where identity belongs: the UUIDv7 in the entity record's
``id`` field, which history and cross-entity references cite. Renaming a
directory therefore never breaks a reference, and reading a directory
listing tells you what was actually run.
"""

from __future__ import annotations

import re
from typing import TYPE_CHECKING

from molab.ids import slugify

if TYPE_CHECKING:
    from molab._typing import JSONValue

MAX_RUN_SLUG = 96
"""Beyond this a name stops helping; the tail becomes a hash."""

PROJECT_CONTAINER = "projects"
"""The container subdir holding a level's children is the child kind pluralized."""

EXPERIMENT_CONTAINER = "experiments"
"""The container subdir holding a level's children is the child kind pluralized."""

RUN_CONTAINER = "runs"
"""The container subdir holding a level's children is the child kind pluralized."""

EXECUTION_CONTAINER = "executions"
"""The subdir of a Run holding its attempts (``e01``, ``e02``, …)."""

VALUE_CONTAINER = "values"
"""The subdir of a Run holding its recorded task values, shared by every attempt.

Content-addressed: each entry is ``<sha256-hex>.json`` or ``<sha256-hex>.pkl``,
the bytes behind a ``sha256:`` ref in a node journal. A record (tracked in
git), written only by the workflow engine.
"""

VALUE_FILE_RE = re.compile(r"^[0-9a-f]{64}\.(json|pkl)$")
"""The only legal entry name inside :data:`VALUE_CONTAINER` (a file)."""

SCRATCH_CONTAINER = "scratch"
"""An experiment's disposable tier for quick tests (D90).

It sits beside ``runs/`` and holds nothing that is cited: a long job or a
result becomes a run (``molab runs adopt`` records one that ran outside
molab). It is gitignored, never listed as a child, and ``molab experiment scratch
clean`` empties it by age.
"""

ASSET_CONTAINER = "assets"
"""The subdir holding a host's assets, one slot per directory (``asset.json`` and any managed payload).

An attempt's product is slotted by run (``<run>--<title>``); an import or external link by title.
"""

WORKFLOW_LIB_CONTAINER = "lib"
"""An experiment's first-party modules, imported by ``workflow.py``.

A workflow that outgrows one file splits its tasks into modules here; the
attempt's ``source/`` snapshot captures them as first-party imports.
"""

WORKFLOW_SCRIPT_FILENAME = "workflow.py"
"""An experiment's own workflow script, beside the runs it produced."""

AGENT_GUIDE_FILENAME = "AGENTS.md"
"""Guide for agents at the workspace or project root."""

CLAUDE_GUIDE_FILENAME = "CLAUDE.md"
"""Optional user-owned guide accepted in existing workspaces."""

PROJECT_WORK_CONTAINER = "work"
"""Portable project files written by users and agents."""

MOLAB_DIR = ".molab"
"""Each level's machine state: its locks and the caches it can rebuild (:mod:`.machine`)."""

_UNSAFE = re.compile(r"[^A-Za-z0-9._=+-]+")
_COLLAPSE = re.compile(r"_{2,}")


def entity_slug(name: str, *, fallback: str) -> str:
    """Directory name for a Project / Experiment: its human name, slugified."""
    slug = slugify(name)
    return slug or _short(fallback)


def execution_slug(seq: int) -> str:
    """Directory name for one attempt: ``e01``, ``e02``, … — time-ordered by eye."""
    if seq < 1:
        raise ValueError(f"execution sequence starts at 1, got {seq}")
    return f"e{seq:02d}"


def parse_execution_seq(slug: str) -> int | None:
    """Recover the attempt number from an execution directory name."""
    match = re.fullmatch(r"e(\d+)", slug)
    return int(match.group(1)) if match else None


def run_slug(params: dict[str, JSONValue] | None, *, fallback: str) -> str:
    """Directory name for a Run: its parameters, ``key=value`` joined by ``_``.

    Keys are sorted so the same cell of a sweep always lands on the same
    name. An empty or unrenderable parameter set, or one that overflows
    :data:`MAX_RUN_SLUG`, falls back to a short digest of *fallback* (the
    run's ``definition_hash``) — never to a UUID, which would tell a reader
    nothing at all.
    """
    if not params:
        return _short(fallback)
    parts = [f"{_token(key)}={_token(value)}" for key, value in sorted(params.items())]
    slug = _COLLAPSE.sub("_", "_".join(part for part in parts if part))
    slug = slug.strip("_")
    if not slug:
        return _short(fallback)
    if len(slug) > MAX_RUN_SLUG:
        keep = MAX_RUN_SLUG - 9
        slug = f"{slug[:keep].rstrip('_')}_{_short(fallback)}"
    return slug


def disambiguate(slug: str, taken: set[str]) -> str:
    """Return *slug*, or the first ``slug-2`` / ``slug-3`` … that is free."""
    if slug not in taken:
        return slug
    for suffix in range(2, 1000):
        candidate = f"{slug}-{suffix}"
        if candidate not in taken:
            return candidate
    raise ValueError(f"cannot disambiguate {slug!r}: 999 siblings already taken")


def _token(value: object) -> str:
    if isinstance(value, bool):
        text = "yes" if value else "no"
    elif isinstance(value, float):
        text = f"{value:g}"
    elif isinstance(value, (list, tuple)):
        text = "-".join(_token(item) for item in value)
    elif isinstance(value, dict):
        text = "-".join(f"{_token(k)}{_token(v)}" for k, v in sorted(value.items()))
    else:
        text = str(value)
    return _UNSAFE.sub("-", text).strip("-_")


def _short(fallback: str) -> str:
    """Eight stable hex characters from a ``sha256:…`` hash or any string."""
    bare = fallback.rsplit(":", 1)[-1] if fallback else ""
    cleaned = re.sub(r"[^0-9a-f]", "", bare.lower())
    if len(cleaned) >= 8:
        return cleaned[:8]
    import hashlib

    return hashlib.sha256((fallback or "molab").encode()).hexdigest()[:8]


__all__ = [
    "AGENT_GUIDE_FILENAME",
    "ASSET_CONTAINER",
    "CLAUDE_GUIDE_FILENAME",
    "EXECUTION_CONTAINER",
    "EXPERIMENT_CONTAINER",
    "MAX_RUN_SLUG",
    "MOLAB_DIR",
    "PROJECT_CONTAINER",
    "PROJECT_WORK_CONTAINER",
    "RUN_CONTAINER",
    "SCRATCH_CONTAINER",
    "VALUE_CONTAINER",
    "VALUE_FILE_RE",
    "WORKFLOW_SCRIPT_FILENAME",
    "disambiguate",
    "entity_slug",
    "execution_slug",
    "parse_execution_seq",
    "run_slug",
]
