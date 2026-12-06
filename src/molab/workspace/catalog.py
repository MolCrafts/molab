"""Each level's catalog of its direct children: ``<level>/.molab/<container>.jsonl``.

A catalog is a cache (format spec §6). The workspace keeps ``projects.jsonl``,
a project ``experiments.jsonl``, an experiment ``runs.jsonl`` and a run
``executions.jsonl``, each beside that level's own records, so moving a level
carries it and deleting it loses nothing.

The file is text, one JSON object a line. Line 1 is the header
(:class:`CatalogHeader`); each further line is one direct child, sorted by
directory name (attempts by sequence).

**Stamp.** Every row carries ``stamp``, the ``[mtime, size]`` of the child's
canonical file (its ``index.md``, or an attempt's ``execution.json``). A
refresh lists the container once and re-reads only a child whose stamp moved.

**Metrics (G15).** An attempt row carries the summary of its scalar metrics
(:mod:`~molab.workspace.metric_summary`) and ``metrics_end``, how many bytes
of its ``metrics.mlp.jsonl`` the summary covers. The WAL is append-only, so a
refresh folds only what it gained; a sealed attempt's costs one ``stat``. A
run row's ``metrics`` are its latest attempt's.

**Recursive.** A level row's counts (``experiments``, ``runs``,
``attempts``, ``by_status``, ``latest``) are computed from the child's own
catalog, refreshed first, and never from a deeper level directly. So the
counts are always current, and a whole-workspace query is one walk that
re-reads only what changed.

**Written only when it changed**, atomically (temp file + rename, safe on
NFS); two concurrent refreshes simply race to the same content. A catalog
that is missing, unreadable or of another shape is rebuilt, never an error.
A child record that does not validate is the same error the Folder API
raises (:class:`~molab.workspace.errors.WorkspaceFormatError`).
"""

from __future__ import annotations

from collections import Counter
from dataclasses import dataclass
from datetime import datetime
from typing import TYPE_CHECKING, Final

from mollog import get_logger
from pydantic import BaseModel, ConfigDict, Field, ValidationError

from molab._typing import JSONValue

from .base import _load_metadata
from .domain import Execution, ExecutionMode, ExecutionStatus
from .entity_record import ENTITY_FILENAME, read_canonical, read_type
from .errors import WorkspaceFormatError
from .execution_fields import EXECUTION_RECORD_FILENAME
from .execution_repository import _read_execution
from .machine import machine_dir, machine_path
from .metric_summary import MetricSummary, summarize_since
from .models import ExperimentMetadata, ProjectMetadata, RunMetadata
from .naming import (
    EXECUTION_CONTAINER,
    EXPERIMENT_CONTAINER,
    PROJECT_CONTAINER,
    RUN_CONTAINER,
    parse_execution_seq,
)

if TYPE_CHECKING:
    from molab._typing import PathArg
    from molab.fs import FileSystem

_logger = get_logger(__name__)

__all__ = [
    "AttemptRow",
    "Catalog",
    "CatalogHeader",
    "ExperimentRow",
    "LatestAttempt",
    "ProjectRow",
    "RunRow",
    "catalog_path",
    "refresh_catalog",
]

#: The status a run with no attempt reads as (``Run.status_label``).
PENDING: Final = "pending"


class _Row(BaseModel):
    model_config = ConfigDict(extra="forbid", frozen=True)

    dir: str
    id: str
    stamp: tuple[float, int]


class AttemptRow(_Row):
    """One attempt of a run, in the run's ``executions.jsonl``."""

    mode: ExecutionMode
    status: ExecutionStatus
    started_at: datetime | None = None
    finished_at: datetime | None = None
    sealed: bool
    metrics: dict[str, MetricSummary] = Field(default_factory=dict)
    """One summary per scalar key of the attempt's ``metrics.mlp.jsonl``."""
    metrics_end: int = 0
    """How many bytes of the WAL ``metrics`` covers."""


class LatestAttempt(BaseModel):
    """The latest attempt of a run, as its row in the experiment shows it."""

    model_config = ConfigDict(extra="forbid", frozen=True)

    id: str
    status: ExecutionStatus
    started_at: datetime | None = None
    finished_at: datetime | None = None


class RunRow(_Row):
    """One run, in its experiment's ``runs.jsonl``."""

    parameters: dict[str, JSONValue] = Field(default_factory=dict)
    inputs: tuple[str, ...] = ()
    attempts: int
    latest: LatestAttempt | None = None
    metrics: dict[str, MetricSummary] = Field(default_factory=dict)
    """The latest attempt's metric summary."""

    @property
    def status(self) -> str:
        """The run's status: its latest attempt's, or ``pending``."""
        return PENDING if self.latest is None else self.latest.status.value


class ExperimentRow(_Row):
    """One experiment, in its project's ``experiments.jsonl``."""

    name: str
    tags: tuple[str, ...] = ()
    runs: int
    by_status: dict[str, int] = Field(default_factory=dict)


class ProjectRow(_Row):
    """One project, in the workspace's ``projects.jsonl``."""

    name: str
    tags: tuple[str, ...] = ()
    experiments: int


type Row = ProjectRow | ExperimentRow | RunRow | AttemptRow


class CatalogHeader(BaseModel):
    """Line 1 of a catalog: what it lists and whose children they are."""

    model_config = ConfigDict(extra="forbid", frozen=True)

    kind: str
    level: str
    id: str


class Catalog(BaseModel):
    """A level's catalog: its header and one row per direct child."""

    model_config = ConfigDict(extra="forbid", frozen=True)

    header: CatalogHeader
    rows: tuple[Row, ...] = ()


@dataclass(frozen=True)
class _Level:
    container: str
    child_type: str | None  # None: the children are attempts
    row: type[_Row]


_LEVELS: Final[dict[str, _Level]] = {
    "workspace.root": _Level(PROJECT_CONTAINER, "workspace.project", ProjectRow),
    "workspace.project": _Level(EXPERIMENT_CONTAINER, "workspace.experiment", ExperimentRow),
    "workspace.experiment": _Level(RUN_CONTAINER, "workspace.run", RunRow),
    "workspace.run": _Level(EXECUTION_CONTAINER, None, AttemptRow),
}


def catalog_path(directory: PathArg, level_type: str) -> str:
    """``<level>/.molab/<container>.jsonl`` for a level of *level_type*."""
    return str(machine_path(directory, f"{_LEVELS[level_type].container}.jsonl"))


def refresh_catalog(fs: FileSystem, directory: PathArg) -> Catalog:
    """Bring *directory*'s catalog, and every catalog below it, up to date.

    Args:
        fs: The filesystem the workspace lives on.
        directory: A level: the workspace root, a project, an experiment or a run.

    Returns:
        The level's catalog, as it is now on disk.

    Raises:
        ValueError: *directory* is not a molab level.
        WorkspaceFormatError: A child's record does not validate.
    """
    level_type = read_type(fs, directory)
    canonical = read_canonical(fs, directory) if level_type in _LEVELS else None
    if level_type is None or level_type not in _LEVELS or canonical is None:
        raise ValueError(
            f"{directory} is not a molab level: it holds no index.md record of a "
            "workspace, project, experiment or run"
        )
    return _refresh(fs, directory, level_type, str(canonical["id"]))


def _refresh(fs: FileSystem, directory: PathArg, level_type: str, level_id: str) -> Catalog:
    """Refresh one level whose type and id the caller already knows."""
    level = _LEVELS[level_type]
    path = catalog_path(directory, level_type)
    header = CatalogHeader(kind=f"molab.{level.container}", level=level_type, id=level_id)
    loaded = _read(fs, path, header, level.row)
    previous = loaded if loaded is not None else {}
    container = fs.join(directory, level.container)
    if level.child_type is None:
        rows: list[Row] = _attempt_rows(fs, container, previous)
    else:
        rows = _level_rows(fs, container, level.child_type, previous)
    catalog = Catalog(header=header, rows=tuple(rows))
    if loaded is None or tuple(loaded.values()) != catalog.rows:
        _write(fs, directory, path, catalog)
    return catalog


def _read(
    fs: FileSystem, path: str, header: CatalogHeader, row: type[_Row]
) -> dict[str, _Row] | None:
    """The rows of the catalog on disk by directory, or ``None`` to rebuild it."""
    try:
        lines = fs.read_text(path).splitlines()
        if not lines or CatalogHeader.model_validate_json(lines[0]) != header:
            return None
        rows = [row.model_validate_json(line) for line in lines[1:] if line.strip()]
    except FileNotFoundError:
        return None
    except (OSError, ValueError, ValidationError) as exc:
        _logger.debug(f"rebuilding catalog {path}: {exc}")
        return None
    return {r.dir: r for r in rows}


def _write(fs: FileSystem, directory: PathArg, path: str, catalog: Catalog) -> None:
    lines = [catalog.header.model_dump_json()]
    lines.extend(row.model_dump_json() for row in catalog.rows)
    fs.mkdir(str(machine_dir(directory)), parents=True, exist_ok=True)
    fs.atomic_write_text(path, "\n".join(lines) + "\n")


def _stamp(fs: FileSystem, path: str) -> tuple[float, int] | None:
    try:
        stat = fs.stat(path)
    except FileNotFoundError:
        return None
    return (stat.mtime, stat.size)


def _child_dirs(fs: FileSystem, container: str) -> list[str]:
    if not fs.is_dir(container):
        return []
    return sorted(
        entry.name
        for entry in fs.ls(container, l=True)
        if entry.is_dir and not entry.name.startswith(".")
    )


def _attempt_rows(fs: FileSystem, container: str, previous: dict[str, _Row]) -> list[AttemptRow]:
    found = [(parse_execution_seq(name), name) for name in _child_dirs(fs, container)]
    rows: list[AttemptRow] = []
    for _seq, name in sorted((s, n) for s, n in found if s is not None):
        record = fs.join(container, name, EXECUTION_RECORD_FILENAME)
        stamp = _stamp(fs, record)
        if stamp is None:  # still being created
            continue
        old = previous.get(name)
        if not isinstance(old, AttemptRow):
            old = None
        row = (
            old
            if old is not None and old.stamp == stamp
            else _attempt_row(name, stamp, _read_execution(fs, record))
        )
        rows.append(_with_metrics(fs, fs.join(container, name), row, old))
    return rows


def _with_metrics(
    fs: FileSystem, attempt_dir: str, row: AttemptRow, old: AttemptRow | None
) -> AttemptRow:
    """*row* with its metric summary brought up to date from *old*'s."""
    summary, offset = ({}, 0) if old is None else (old.metrics, old.metrics_end)
    metrics, end = summarize_since(fs, attempt_dir, summary, offset)
    if row.metrics == metrics and row.metrics_end == end:
        return row
    return row.model_copy(update={"metrics": metrics, "metrics_end": end})


def _attempt_row(name: str, stamp: tuple[float, int], state: Execution) -> AttemptRow:
    return AttemptRow(
        dir=name,
        id=state.id,
        stamp=stamp,
        mode=state.mode,
        status=state.status,
        started_at=state.started_at,
        finished_at=state.finished_at,
        sealed=state.sealed,
    )


def _level_rows(
    fs: FileSystem, container: str, child_type: str, previous: dict[str, _Row]
) -> list[Row]:
    """One row per child level; an unchanged child costs one ``stat`` and its catalog."""
    row_type = _LEVELS[_parent_of(child_type)].row
    rows: list[Row] = []
    for name in _child_dirs(fs, container):
        child = fs.join(container, name)
        stamp = _stamp(fs, fs.join(child, ENTITY_FILENAME))
        if stamp is None:
            continue
        old = previous.get(name)
        if isinstance(old, row_type) and old.stamp == stamp:
            own = old.model_dump(include=_OWN_FIELDS[row_type])
        elif read_type(fs, child) == child_type:
            own = _own_fields(fs, child, child_type)
        else:
            continue  # a directory that is not a child level
        below = _refresh(fs, child, child_type, str(own["id"]))
        rows.append(row_type.model_validate({"dir": name, "stamp": stamp, **own, **_counts(below)}))
    return rows


def _parent_of(child_type: str) -> str:
    return next(t for t, level in _LEVELS.items() if level.child_type == child_type)


#: The fields a level row takes from the child's own record.
_OWN_FIELDS: Final[dict[type[_Row], set[str]]] = {
    ProjectRow: {"id", "name", "tags"},
    ExperimentRow: {"id", "name", "tags"},
    RunRow: {"id", "parameters", "inputs"},
}


def _own_fields(fs: FileSystem, child: str, child_type: str) -> dict[str, object]:
    canonical = read_canonical(fs, child)
    if canonical is None:
        raise WorkspaceFormatError(child, f"{ENTITY_FILENAME} carries no record")
    where = fs.join(child, ENTITY_FILENAME)
    if child_type == "workspace.run":
        run = _load_metadata(RunMetadata, canonical, where=where)
        return {"id": run.id, "parameters": run.parameters, "inputs": run.inputs}
    model = ProjectMetadata if child_type == "workspace.project" else ExperimentMetadata
    meta = _load_metadata(model, canonical, where=where)
    return {"id": meta.id, "name": meta.name, "tags": tuple(meta.tags)}


def _counts(below: Catalog) -> dict[str, object]:
    """The counts a child's row takes from the child's own catalog."""
    rows = below.rows
    if below.header.level == "workspace.run":
        attempts = [r for r in rows if isinstance(r, AttemptRow)]
        latest = attempts[-1] if attempts else None
        return {
            "attempts": len(attempts),
            "metrics": {} if latest is None else latest.metrics,
            "latest": None
            if latest is None
            else LatestAttempt(
                id=latest.id,
                status=latest.status,
                started_at=latest.started_at,
                finished_at=latest.finished_at,
            ),
        }
    if below.header.level == "workspace.experiment":
        statuses = Counter(r.status for r in rows if isinstance(r, RunRow))
        return {"runs": len(rows), "by_status": dict(sorted(statuses.items()))}
    return {"experiments": len(rows)}
