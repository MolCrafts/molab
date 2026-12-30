"""Readers a project registers for its own formats, run at ingest.

A package that owns a format ships its reader through the
``molcrafts.metric_readers`` entry point (:mod:`.readers`). A project with a
log format nobody packages — a training script's own text log — keeps the
reader beside its work instead: a Python file under the project (by
convention ``work/readers/``) holding a class that follows the same
:class:`~.readers.MetricReader` protocol, registered in the project record::

    config:
      metric_readers:
        - name: train-log
          source: work/readers/train_log.py:TrainLogReader
          patterns: ["**/train.log"]

The record is the registration's one home. A project reader runs only at
ingest (``molab runs ingest-metrics``, ``POST …/molplot/ingest``) and writes
the attempt's ``metrics.mlp.jsonl``; a chart then reads that file like any
other. The browser never asks Python about a format at view time.

A project reader claims a file only when the file's path inside the attempt
matches one of its *patterns* (gitignore syntax) **and** its ``sniff``
accepts it, and it is asked before the entry-point readers. Loading runs the
project's own code in this process, the way ``molab run`` runs its script. A
file that does not load is reported against that reader and never stops a
listing or an ingest.
"""

from __future__ import annotations

import hashlib
import importlib.util
import re
import sys
from collections.abc import Iterator
from dataclasses import dataclass, field
from pathlib import Path, PurePosixPath
from typing import TYPE_CHECKING

from pathspec import GitIgnoreSpec
from pydantic import BaseModel, ConfigDict, Field, ValidationError, field_validator

from molab.source_loader import spec_from_source

from .detect import DEFAULT_MAX_DEPTH, _iter_files
from .readers import MetricReader, ReadRequest, readers

if TYPE_CHECKING:
    from molab._typing import JSONValue
    from molab.workspace import Project, Run
    from molab.workspace.history import AgentRef

    from .ingest import IngestResult

__all__ = [
    "CONFIG_KEY",
    "ProjectReaderBinding",
    "ProjectReaderSpec",
    "ReaderError",
    "ReaderRow",
    "ReaderTest",
    "add_reader",
    "ingest_attempt",
    "list_readers",
    "load_project_readers",
    "remove_reader",
    "try_reader",
    "try_spec",
]

#: The key of the project record's ``config`` that holds the registrations.
CONFIG_KEY = "metric_readers"

#: Records a dry run reads from one file: enough to see every series of an
#: interleaved table, bounded so a test of a huge log stays quick.
_TEST_RECORDS_PER_FILE = 5000

_NAME = re.compile(r"^[A-Za-z0-9][A-Za-z0-9_.-]*$")


class ReaderError(ValueError):
    """A registration refused, a reader that does not load, or a name that is unknown."""


class ProjectReaderSpec(BaseModel):
    """One registration in the project record's ``config.metric_readers``."""

    model_config = ConfigDict(extra="forbid", frozen=True)

    name: str
    """The handle commands use (``molab project readers test NAME``)."""
    source: str
    """``<file under the project>:<attribute>``, e.g. ``work/readers/x.py:TrainLogReader``."""
    patterns: tuple[str, ...] = Field(min_length=1)
    """Gitignore-style globs over a file's path inside an attempt directory."""

    @field_validator("name")
    @classmethod
    def _name(cls, value: str) -> str:
        if not _NAME.match(value):
            raise ValueError(f"a reader name is letters, digits, '_', '.', '-': {value!r}")
        return value

    @field_validator("source")
    @classmethod
    def _source(cls, value: str) -> str:
        file, sep, attribute = value.rpartition(":")
        if not sep or not file or not attribute:
            raise ValueError(f"source is FILE:ATTRIBUTE, got {value!r}")
        path = PurePosixPath(file)
        if path.is_absolute() or ".." in path.parts or path.suffix != ".py":
            raise ValueError(f"source names a .py file inside the project, got {file!r}")
        return value

    @field_validator("patterns")
    @classmethod
    def _patterns(cls, value: tuple[str, ...]) -> tuple[str, ...]:
        cleaned = tuple(p.strip() for p in value if p.strip())
        if not cleaned:
            raise ValueError("a reader needs at least one pattern")
        return cleaned


class ProjectReaderBinding:
    """A loaded project reader: the protocol object, bound to its patterns.

    Satisfies :class:`~.readers.MetricReader` itself, so ingest dispatches to
    it like any registered reader.
    """

    def __init__(self, spec: ProjectReaderSpec, reader: MetricReader) -> None:
        self.spec = spec
        self.reader = reader
        self._match = GitIgnoreSpec.from_lines(spec.patterns)

    @property
    def format(self) -> str:
        return self.reader.format

    @property
    def patterns(self) -> tuple[str, ...]:
        return self.spec.patterns

    def matches(self, rel_path: str) -> bool:
        """True when *rel_path* (inside an attempt, ``/``-separated) matches a pattern."""
        return self._match.match_file(rel_path)

    def sniff(self, path: Path) -> bool:
        return bool(self.reader.sniff(path))

    def read(
        self, path: Path, *, source: str, request: ReadRequest
    ) -> Iterator[dict[str, JSONValue]]:
        return self.reader.read(path, source=source, request=request)


def _specs(project: Project) -> list[ProjectReaderSpec]:
    raw = project.config.get(CONFIG_KEY, [])
    if not isinstance(raw, list):
        raise ReaderError(f"config.{CONFIG_KEY} of project {project.name!r} is not a list")
    specs = []
    for entry in raw:
        try:
            specs.append(ProjectReaderSpec.model_validate(entry))
        except ValidationError as exc:
            raise ReaderError(
                f"config.{CONFIG_KEY} holds an invalid entry {entry!r}: {exc}"
            ) from exc
    return specs


def _load(project: Project, spec: ProjectReaderSpec) -> ProjectReaderBinding:
    """Import *spec*'s file from source and build its reader.

    Raises:
        ReaderError: The file is missing, does not import, lacks the
            attribute, or what it names is not a reader.
    """
    file, _, attribute = spec.source.rpartition(":")
    root = Path(str(project.path)).resolve()
    path = (root / file).resolve()
    if not path.is_relative_to(root):
        raise ReaderError(f"{spec.name}: {file} is outside the project")
    if not path.is_file():
        raise ReaderError(f"{spec.name}: {file} does not exist")
    digest = hashlib.sha256(f"{path}:{path.stat().st_mtime_ns}".encode()).hexdigest()[:16]
    module_name = f"molab_project_reader_{digest}"
    module_spec = spec_from_source(module_name, path)
    if module_spec is None or module_spec.loader is None:
        raise ReaderError(f"{spec.name}: {file} cannot be imported")
    module = importlib.util.module_from_spec(module_spec)
    # Registered for the import, so dataclasses and pickling find the module.
    sys.modules[module_name] = module
    try:
        module_spec.loader.exec_module(module)
        target: object = module
        for part in attribute.split("."):
            target = getattr(target, part)
        built = target() if isinstance(target, type) else target
    except Exception as exc:
        sys.modules.pop(module_name, None)
        raise ReaderError(f"{spec.name}: {type(exc).__name__}: {exc}") from exc
    if not isinstance(built, MetricReader) or not isinstance(getattr(built, "format", None), str):
        raise ReaderError(
            f"{spec.name}: {attribute} is not a metric reader (needs format, sniff, read)"
        )
    return ProjectReaderBinding(spec, built)


def load_project_readers(project: Project) -> tuple[list[ProjectReaderBinding], dict[str, str]]:
    """Every reader *project* registers that loads, and the load error of each that does not.

    Returns:
        ``(readers, errors)``: the loaded readers in registration order, and
        ``{name: message}`` for each that failed. An invalid registration
        list is one error under the key ``config``.
    """
    try:
        specs = _specs(project)
    except ReaderError as exc:
        return [], {"config": str(exc)}
    loaded: list[ProjectReaderBinding] = []
    errors: dict[str, str] = {}
    for spec in specs:
        try:
            loaded.append(_load(project, spec))
        except ReaderError as exc:
            errors[spec.name] = str(exc)
    return loaded, errors


def _write_specs(
    project: Project, specs: list[ProjectReaderSpec], *, agent: AgentRef, summary: str
) -> None:
    from molab.workspace.scientific_repository import ScientificRepository

    config: dict[str, JSONValue] = dict(project.config)
    if specs:
        config[CONFIG_KEY] = [spec.model_dump(mode="json") for spec in specs]
    else:
        config.pop(CONFIG_KEY, None)
    updated = project.workspace.set_project(project.name, config=config)
    ScientificRepository(
        project.workspace.resolve(), fs=project.workspace.fs
    ).record_project_configured(
        updated.id,
        path=project.workspace.fs.join(str(updated.resolve()), "index.md"),
        agent=agent,
        summary=summary,
    )


def add_reader(
    project: Project, spec: ProjectReaderSpec, *, agent: AgentRef
) -> ProjectReaderBinding:
    """Register *spec* in *project*'s record, once it loads.

    Raises:
        ReaderError: The name is taken, or the reader does not load (nothing
            is written then).
    """
    specs = _specs(project)
    if any(existing.name == spec.name for existing in specs):
        raise ReaderError(f"project {project.name!r} already has a reader named {spec.name!r}")
    reader = _load(project, spec)
    _write_specs(project, [*specs, spec], agent=agent, summary=f"reader {spec.name} added")
    return reader


def remove_reader(project: Project, name: str, *, agent: AgentRef) -> None:
    """Drop the registration *name* from *project*'s record (the file stays).

    Raises:
        ReaderError: No reader of that name.
    """
    specs = _specs(project)
    kept = [spec for spec in specs if spec.name != name]
    if len(kept) == len(specs):
        raise ReaderError(_unknown(project, name, specs))
    _write_specs(project, kept, agent=agent, summary=f"reader {name} removed")


def _unknown(project: Project, name: str, specs: list[ProjectReaderSpec]) -> str:
    names = ", ".join(spec.name for spec in specs) or "none"
    return f"project {project.name!r} has no reader {name!r}; project readers: {names}"


def _attempt_files(project: Project) -> Iterator[tuple[Path, str]]:
    """Every file ingest would look at, in every attempt of *project*: ``(path, rel_path)``."""
    for experiment in project.list_experiments():
        for run in experiment.list_runs():
            for attempt in run.executions:
                root = Path(str(run.execution_dir(attempt.id)))
                for path in _iter_files(root, max_depth=DEFAULT_MAX_DEPTH):
                    yield path, path.relative_to(root).as_posix()


def _file_patterns(patterns: tuple[str, ...]) -> GitIgnoreSpec:
    # A trailing "/" names a directory format (``*.mrec/``); files are counted here.
    return GitIgnoreSpec.from_lines([p for p in patterns if not p.endswith("/")])


@dataclass(frozen=True, slots=True)
class ReaderRow:
    """One reader as ``molab project readers ls`` shows it."""

    name: str
    kind: str
    """``builtin`` (an entry point a package declares) or ``project``."""
    source: str
    format: str | None
    patterns: tuple[str, ...]
    matched: int = 0
    """Files in the project's attempts whose path matches a pattern."""
    sniff_failed: int = 0
    """Matched files the reader's ``sniff`` refused (or raised on)."""
    error: str | None = None
    """Why the reader did not load; nothing is counted then."""


def _counts(
    files: list[tuple[Path, str]], patterns: tuple[str, ...], reader: MetricReader
) -> tuple[int, int]:
    match = _file_patterns(patterns)
    matched = refused = 0
    for path, rel in files:
        if not match.match_file(rel):
            continue
        matched += 1
        try:
            if not reader.sniff(path):
                refused += 1
        except Exception:  # broad-ok: project code; a sniff that raises is a refusal
            refused += 1
    return matched, refused


def list_readers(project: Project) -> list[ReaderRow]:
    """The entry-point readers and *project*'s own, each with what it matches in the project."""
    files = list(_attempt_files(project))
    rows: list[ReaderRow] = []
    for reader in readers():
        patterns = tuple(getattr(reader, "patterns", ()) or ())
        matched, refused = _counts(files, patterns, reader)
        kind = type(reader)
        rows.append(
            ReaderRow(
                name=reader.format,
                kind="builtin",
                source=f"{kind.__module__}:{kind.__qualname__}",
                format=reader.format,
                patterns=patterns,
                matched=matched,
                sniff_failed=refused,
            )
        )
    try:
        specs = _specs(project)
    except ReaderError as exc:
        return [*rows, ReaderRow("config", "project", CONFIG_KEY, None, (), error=str(exc))]
    for spec in specs:
        try:
            loaded = _load(project, spec)
        except ReaderError as exc:
            rows.append(
                ReaderRow(spec.name, "project", spec.source, None, spec.patterns, error=str(exc))
            )
            continue
        matched, refused = _counts(files, spec.patterns, loaded)
        rows.append(
            ReaderRow(
                name=spec.name,
                kind="project",
                source=spec.source,
                format=loaded.format,
                patterns=spec.patterns,
                matched=matched,
                sniff_failed=refused,
            )
        )
    return rows


@dataclass(slots=True)
class ReaderTest:
    """A dry run of one reader over the files it matches in the project. Writes nothing."""

    name: str
    format: str | None
    matched: int = 0
    read: int = 0
    """Files the reader accepted and read without an error."""
    unreadable: int = 0
    """Matched files it refused (``sniff``) or failed to read."""
    unreadable_example: tuple[str, str] | None = None
    """``(path relative to the workspace, reason)`` of the first unreadable file."""
    records: int = 0
    series: list[str] = field(default_factory=list)
    """The series keys the read files produced, sorted."""
    error: str | None = None
    """Why the reader did not load; nothing was read then."""


def try_reader(project: Project, name: str) -> ReaderTest:
    """Read every file *name* matches in *project*'s attempts, keep nothing, report.

    *name* is a project reader's name or an entry-point reader's format.
    Each file is read up to a bounded number of records.

    Raises:
        ReaderError: No reader of that name.
    """
    try:
        specs = _specs(project)
    except ReaderError as exc:
        return ReaderTest(name=name, format=None, error=str(exc))
    reader: MetricReader
    spec = next((s for s in specs if s.name == name), None)
    if spec is not None:
        try:
            reader = _load(project, spec)
        except ReaderError as exc:
            return ReaderTest(name=name, format=None, error=str(exc))
        patterns = spec.patterns
    else:
        builtin = next((r for r in readers() if r.format == name), None)
        if builtin is None:
            builtins = ", ".join(r.format for r in readers()) or "none"
            raise ReaderError(f"{_unknown(project, name, specs)}; built-in readers: {builtins}")
        reader = builtin
        patterns = tuple(getattr(builtin, "patterns", ()) or ())
    return _try(project, name, reader, patterns)


def try_spec(project: Project, spec: ProjectReaderSpec) -> ReaderTest:
    """The dry run of :func:`try_reader` for a reader not registered yet.

    What the Add a reader form's Test runs before anything is written: the
    spec is loaded and read over the files its patterns match; a reader that
    does not load reports its ``error``.
    """
    try:
        reader = _load(project, spec)
    except ReaderError as exc:
        return ReaderTest(name=spec.name, format=None, error=str(exc))
    return _try(project, spec.name, reader, spec.patterns)


def _try(
    project: Project, name: str, reader: MetricReader, patterns: tuple[str, ...]
) -> ReaderTest:
    result = ReaderTest(name=name, format=reader.format)
    match = _file_patterns(patterns)
    root = Path(str(project.workspace.resolve()))
    series: set[str] = set()
    for path, rel in _attempt_files(project):
        if not match.match_file(rel):
            continue
        result.matched += 1
        reason: str | None = None
        try:
            if not reader.sniff(path):
                reason = "sniff refused it"
            else:
                request = ReadRequest(limit=_TEST_RECORDS_PER_FILE)
                for record in reader.read(path, source=rel, request=request):
                    result.records += 1
                    key = record.get("k")
                    if isinstance(key, str):
                        series.add(key)
        except Exception as exc:
            reason = f"{type(exc).__name__}: {exc}"
        if reason is None:
            result.read += 1
            continue
        result.unreadable += 1
        if result.unreadable_example is None:
            shown = path.relative_to(root).as_posix() if path.is_relative_to(root) else str(path)
            result.unreadable_example = (shown, reason)
    result.series = sorted(series)
    return result


def ingest_attempt(run: Run, execution_id: str) -> IngestResult:
    """Ingest one attempt's logs with the entry-point readers and its project's own.

    What ``molab runs ingest-metrics`` and ``POST …/molplot/ingest`` both
    call. A project reader that does not load is a skip, never an error.
    """
    from .ingest import ingest_run

    own, errors = load_project_readers(run.experiment.project)
    return ingest_run(run.execution_dir(execution_id), project_readers=own, reader_errors=errors)
