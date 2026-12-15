"""Find, rank and compare runs by their parameters and metrics (G15).

MLflow's ``search_runs`` over molab's catalogs. :func:`query_runs` reads the
``runs.jsonl`` of an experiment, of every experiment of a project, or of the
whole workspace (refreshing them first, so a run that finished a moment ago
is there), keeps the runs a filter accepts and sorts them. :func:`compare_runs`
lays a set of runs side by side.

The filter grammar is MLflow's, smaller::

    expression = clause ("and" clause)*
    clause     = field op value
    field      = params.<key> | metrics.<key>[:last|min|max|count]
                 | status | attempts | dir
    op         = "=" | "!=" | "<" | "<=" | ">" | ">="
    value      = number | 'text' | "text" | true | false | null | bareword

``metrics.<key>`` is the latest value; ``:min`` / ``:max`` / ``:count`` reach
the rest of the summary. A run that lacks the field, or holds a value of
another type, fails the clause; that is never an error.
"""

from __future__ import annotations

import operator
import re
from collections.abc import Callable, Iterable, Sequence
from dataclasses import dataclass
from pathlib import PurePosixPath
from typing import TYPE_CHECKING, Any, Final

from .catalog import ExperimentRow, ProjectRow, RunRow, refresh_catalog
from .naming import EXPERIMENT_CONTAINER, PROJECT_CONTAINER, RUN_CONTAINER

if TYPE_CHECKING:
    from molab._typing import JSONValue
    from molab.fs import FileSystem, PathArg

__all__ = [
    "Clause",
    "RunComparison",
    "RunHit",
    "SortKey",
    "compare_runs",
    "field_value",
    "parse_sort",
    "parse_where",
    "query_runs",
]

_OPS: Final[dict[str, Callable[[Any, Any], bool]]] = {
    "=": operator.eq,
    "!=": operator.ne,
    "<": operator.lt,
    "<=": operator.le,
    ">": operator.gt,
    ">=": operator.ge,
}
_STATS: Final = ("last", "min", "max", "count")
_PLAIN_FIELDS: Final = ("status", "attempts", "dir")
_CLAUSE: Final = re.compile(
    r"""\s*(?P<field>[^\s=!<>]+)\s*(?P<op>!=|<=|>=|=|<|>)\s*
        (?P<value>'[^']*'|"[^"]*"|[^\s'"]+)\s*""",
    re.VERBOSE,
)
_AND: Final = re.compile(r"\s+and\s+", re.IGNORECASE)


@dataclass(frozen=True)
class RunHit:
    """One run a query found.

    Attributes:
        path: The run directory, as the filesystem names it.
        experiment: The experiment directory's name.
        row: The run's catalog row (parameters, status, metric summary).
    """

    path: str
    experiment: str
    row: RunRow


@dataclass(frozen=True)
class Clause:
    field: str
    op: str
    value: JSONValue

    def accepts(self, hit: RunHit) -> bool:
        found, value = field_value(hit.row, self.field)
        if not found:
            return False
        if value is None or self.value is None:
            return self.op in ("=", "!=") and _OPS[self.op](value, self.value)
        if isinstance(value, bool) != isinstance(self.value, bool):
            return False
        numeric = isinstance(value, int | float) and isinstance(self.value, int | float)
        if not numeric and type(value) is not type(self.value):
            return False
        try:
            return _OPS[self.op](value, self.value)
        except TypeError:
            return False


@dataclass(frozen=True)
class SortKey:
    field: str
    descending: bool = False


def _check_field(field: str) -> None:
    if field in _PLAIN_FIELDS:
        return
    namespace, _, rest = field.partition(".")
    if namespace == "params" and rest:
        return
    if namespace == "metrics" and rest:
        key, _, stat = rest.rpartition(":") if ":" in rest else (rest, "", "last")
        if key and stat in _STATS:
            return
        raise ValueError(f"{field!r}: a metric statistic is one of {', '.join(_STATS)}")
    raise ValueError(
        f"{field!r} is not a field: use params.<key>, metrics.<key>[:stat], status, attempts or dir"
    )


def field_value(row: RunRow, field: str) -> tuple[bool, JSONValue]:
    """``(found, value)`` of *field* for *row*."""
    if field == "status":
        return True, row.status
    if field == "attempts":
        return True, row.attempts
    if field == "dir":
        return True, row.dir
    namespace, _, rest = field.partition(".")
    if namespace == "params":
        return (rest in row.parameters), row.parameters.get(rest)
    key, _, stat = rest.rpartition(":") if ":" in rest else (rest, "", "last")
    summary = row.metrics.get(key)
    if summary is None:
        return False, None
    return True, getattr(summary, stat)


def _literal(text: str) -> JSONValue:
    if text[:1] in ("'", '"'):
        return text[1:-1]
    lowered = text.lower()
    if lowered in ("true", "false"):
        return lowered == "true"
    if lowered in ("null", "none"):
        return None
    for kind in (int, float):
        try:
            return kind(text)
        except ValueError:
            continue
    return text


def parse_where(expression: str | None) -> tuple[Clause, ...]:
    """The clauses of a filter expression; ``()`` for none.

    Raises:
        ValueError: The expression is malformed; the message names the clause.
    """
    if expression is None or not expression.strip():
        return ()
    clauses = []
    for part in _AND.split(expression.strip()):
        match = _CLAUSE.fullmatch(part)
        if match is None:
            raise ValueError(
                f"cannot read {part.strip()!r}: a clause is FIELD OP VALUE, "
                "e.g. metrics.loss < 0.1 or params.seed = 42"
            )
        _check_field(match["field"])
        clauses.append(Clause(match["field"], match["op"], _literal(match["value"])))
    return tuple(clauses)


def parse_sort(keys: Iterable[str]) -> tuple[SortKey, ...]:
    """``"metrics.loss"``, ``"metrics.loss desc"``, ``"-metrics.loss"`` → sort keys.

    Raises:
        ValueError: A key names no field, or its direction is not asc / desc.
    """
    out = []
    for key in keys:
        words = key.split()
        if not words or len(words) > 2:
            raise ValueError(f"cannot read sort key {key!r}: FIELD [asc|desc]")
        field, descending = words[0], False
        if field.startswith("-"):
            field, descending = field[1:], True
        if len(words) == 2:
            if words[1].lower() not in ("asc", "desc"):
                raise ValueError(f"{key!r}: the direction is asc or desc")
            descending = words[1].lower() == "desc"
        _check_field(field)
        out.append(SortKey(field, descending))
    return tuple(out)


def _first(item: tuple[Any, RunHit]) -> Any:  # noqa: ANN401 - a field's value
    return item[0]


def _sorted(hits: list[RunHit], keys: Sequence[SortKey]) -> list[RunHit]:
    """Stable multi-key sort; a run that lacks a key sorts after those that have it."""
    out = sorted(hits, key=lambda hit: (hit.experiment, hit.row.dir))
    for key in reversed(keys):
        present: list[tuple[object, RunHit]] = []
        absent: list[RunHit] = []
        for hit in out:
            found, value = field_value(hit.row, key.field)
            if found and value is not None:
                present.append((value, hit))
            else:
                absent.append(hit)
        try:
            present.sort(key=_first, reverse=key.descending)
        except TypeError:  # mixed types: order them by their text
            present.sort(key=lambda item: str(item[0]), reverse=key.descending)
        out = [hit for _value, hit in present] + absent
    return out


def _experiments(fs: FileSystem, directory: str) -> list[str]:
    """The experiment directories under *directory* (a workspace, project or experiment)."""
    catalog = refresh_catalog(fs, directory)
    level = catalog.header.level
    if level == "workspace.experiment":
        return [directory]
    if level == "workspace.project":
        return [
            fs.join(directory, EXPERIMENT_CONTAINER, row.dir)
            for row in catalog.rows
            if isinstance(row, ExperimentRow)
        ]
    if level == "workspace.root":
        return [
            experiment
            for row in catalog.rows
            if isinstance(row, ProjectRow)
            for experiment in _experiments(fs, fs.join(directory, PROJECT_CONTAINER, row.dir))
        ]
    raise ValueError(f"{directory} is a run: query its experiment, project or workspace")


def query_runs(
    fs: FileSystem,
    directory: PathArg,
    *,
    where: str | None = None,
    order_by: Iterable[str] = (),
    limit: int | None = None,
) -> list[RunHit]:
    """The runs under *directory* that *where* accepts, sorted by *order_by*.

    Args:
        fs: The filesystem the workspace lives on.
        directory: An experiment, a project or the workspace root.
        where: A filter expression (see the module).
        order_by: Sort keys (``"metrics.loss"``, ``"metrics.loss desc"``);
            without any, runs come in experiment and directory order.
        limit: Keep at most this many, after sorting.

    Raises:
        ValueError: *directory* is not a level above a run, or *where* /
            *order_by* is malformed.
        WorkspaceFormatError: A record does not validate.
    """
    clauses = parse_where(where)
    sort_keys = parse_sort(order_by)
    hits = []
    for experiment in _experiments(fs, str(directory)):
        for row in refresh_catalog(fs, experiment).rows:
            if not isinstance(row, RunRow):
                continue
            hit = RunHit(
                path=fs.join(experiment, RUN_CONTAINER, row.dir),
                experiment=PurePosixPath(experiment).name,
                row=row,
            )
            if all(clause.accepts(hit) for clause in clauses):
                hits.append(hit)
    ranked = _sorted(hits, sort_keys)
    return ranked if limit is None else ranked[: max(limit, 0)]


@dataclass(frozen=True)
class RunComparison:
    """A set of runs side by side.

    Attributes:
        hits: The runs, in the order given.
        varying: Parameter keys whose values differ between the runs (or that
            some runs lack), sorted.
        constant: Parameter keys every run holds with the same value.
        metrics: Every metric key any of the runs logged, sorted.
    """

    hits: tuple[RunHit, ...]
    varying: tuple[str, ...]
    constant: dict[str, JSONValue]
    metrics: tuple[str, ...]


def compare_runs(hits: Iterable[RunHit]) -> RunComparison:
    """Lay *hits* side by side: which parameters differ, which metrics exist."""
    runs = tuple(hits)
    keys = sorted({key for hit in runs for key in hit.row.parameters})
    varying: list[str] = []
    constant: dict[str, JSONValue] = {}
    for key in keys:
        values = [hit.row.parameters.get(key, _MISSING) for hit in runs]
        if all(value == values[0] for value in values) and values[0] is not _MISSING:
            constant[key] = runs[0].row.parameters[key]
        else:
            varying.append(key)
    metrics = sorted({key for hit in runs for key in hit.row.metrics})
    return RunComparison(
        hits=runs, varying=tuple(varying), constant=constant, metrics=tuple(metrics)
    )


_MISSING: Final = object()
