"""Inversion seam for the plugin-provided run metrics writer.

The mlp host-metrics surface (filename contract + JSONL WAL) is owned by the
:mod:`molab.plugins.metrics` plugin. Workspace is the bottom layer and must
not import plugins, so the writer reaches
:class:`~molab.workspace.execution_context.ExecutionContext` through this seam — the same pattern as
:func:`molab.workspace.run.set_run_executor`. Importing
:mod:`molab.plugins.metrics` registers its factory here, and the reader the
node cache reads a task's records back with (:class:`MetricsLog`); ``molab/__init__``
performs that import, so any ``import molab`` process is wired.
"""

from __future__ import annotations

from collections.abc import Callable, Iterable, Iterator
from datetime import datetime
from pathlib import Path
from typing import Protocol

from molab._typing import JSONValue
from molab.fs import FileSystem

#: One compact WAL event (``t`` / ``k`` / ``s`` / ``w`` / ``v`` / ``tags``).
MetricRecord = dict[str, JSONValue]

#: ``append(name, line)`` lands one WAL line at the attempt root.
MetricsAppend = Callable[[str | Path, str], object]


class MetricsSink(Protocol):
    """What workspace needs from a run metrics writer (D93).

    The five WAL record types — ``scalar`` / ``histogram`` / ``text`` /
    ``image_ref`` / ``json`` — with the plugin writer's exact signatures, plus
    ``log_many`` (the node-cache replay appends recorded events as they are)
    and ``flush``. Each record method returns the record it appended.
    """

    def scalar(
        self,
        key: str,
        value: int | float,
        step: int | float | None = None,
        *,
        wall_time: str | datetime | None = None,
        tags: dict[str, JSONValue] | None = None,
    ) -> MetricRecord: ...

    def histogram(
        self,
        key: str,
        bins: list[int | float],
        counts: list[int | float],
        step: int | float | None = None,
        *,
        wall_time: str | datetime | None = None,
        tags: dict[str, JSONValue] | None = None,
    ) -> MetricRecord: ...

    def text(
        self,
        key: str,
        text: str,
        step: int | float | None = None,
        *,
        wall_time: str | datetime | None = None,
        tags: dict[str, JSONValue] | None = None,
    ) -> MetricRecord: ...

    def image_ref(
        self,
        key: str,
        path: str | Path,
        step: int | float | None = None,
        *,
        caption: str | None = None,
        wall_time: str | datetime | None = None,
        tags: dict[str, JSONValue] | None = None,
    ) -> MetricRecord: ...

    def json(
        self,
        key: str,
        value: JSONValue,
        step: int | float | None = None,
        *,
        wall_time: str | datetime | None = None,
        tags: dict[str, JSONValue] | None = None,
    ) -> MetricRecord: ...

    def log_many(
        self, records: Iterable[MetricRecord], *, tags: dict[str, JSONValue] | None = None
    ) -> int: ...

    def flush(self) -> None: ...


#: ``factory(run_dir, append)`` builds the writer for one execution.
MetricsWriterFactory = Callable[[Path, MetricsAppend], MetricsSink]

_factory: MetricsWriterFactory | None = None


def get_metrics_writer_factory() -> MetricsWriterFactory | None:
    """Return the registered factory, or ``None`` if the seam is unwired."""
    return _factory


def set_metrics_writer_factory(factory: MetricsWriterFactory | None) -> None:
    """Register the writer factory, or ``None`` to unwind it.

    Called by ``molab.plugins.metrics`` on import.
    """
    global _factory
    _factory = factory


class MetricsLog(Protocol):
    """What the node cache needs to read an attempt's WAL back (D94).

    A task's records are whatever the attempt's WAL gained, tagged with the
    task, while its body ran: the owner's, a process worker's, and those of
    a child the body started (``molab.track()``) alike. The cache marks the
    WAL's end before the body and reads from that mark after it.
    """

    def end(self, execution_dir: Path, *, fs: FileSystem) -> int:
        """The WAL's size in bytes; ``0`` when it does not exist yet."""
        ...

    def records_since(
        self, execution_dir: Path, offset: int, *, task: str, fs: FileSystem
    ) -> Iterator[MetricRecord]:
        """Each whole, valid record tagged ``tags.task == task``, from byte *offset* on.

        Read through *fs*, the disk the attempt is written on. A line that
        names another task is skipped before it is parsed, so the cost is the
        bytes written since the mark plus this task's own records. A line that
        does not parse, and a last line still being written, are skipped.

        Raises:
            OSError: The WAL exists and cannot be read.
        """
        ...

    def scan(
        self, execution_dir: Path, offset: int, *, fs: FileSystem
    ) -> tuple[list[MetricRecord], int]:
        """Every whole, valid record from byte *offset* on, and where the next scan starts.

        The second value is the offset just past the last whole line read,
        so a line still being written is read by the next scan, whole. The
        catalog folds an attempt's metric summary this way (G15), reading
        only what the WAL gained since its last refresh.

        Raises:
            OSError: The WAL exists and cannot be read.
        """
        ...


_figure_suffix: str | None = None


def set_figure_suffix(suffix: str) -> None:
    """Declare the run-level figure extension owned by the metrics plugin."""
    global _figure_suffix
    _figure_suffix = suffix


def figure_suffix() -> str:
    """Return the registered figure extension."""
    if _figure_suffix is None:
        raise RuntimeError("No figure extension registered")
    return _figure_suffix


_log: MetricsLog | None = None


def get_metrics_log() -> MetricsLog | None:
    """Return the registered WAL reader, or ``None`` if the seam is unwired."""
    return _log


def set_metrics_log(log: MetricsLog | None) -> None:
    """Register the WAL reader, or ``None`` to unwind it.

    Called by ``molab.plugins.metrics`` on import, beside the writer.
    """
    global _log
    _log = log


def create_metrics_writer(run_dir: Path, append: MetricsAppend) -> MetricsSink:
    """Build a metrics writer through the registered factory.

    Raises:
        RuntimeError: If no factory is registered — ``import molab`` (which
            wires :mod:`molab.plugins.metrics`) has not run in this process.
    """
    if _factory is None:
        raise RuntimeError(
            "no metrics writer factory registered; `import molab` wires the "
            "molab.plugins.metrics plugin onto this seam"
        )
    return _factory(run_dir, append)


__all__ = [
    "MetricRecord",
    "MetricsAppend",
    "MetricsLog",
    "MetricsSink",
    "MetricsWriterFactory",
    "create_metrics_writer",
    "get_metrics_log",
    "get_metrics_writer_factory",
    "set_metrics_log",
    "set_metrics_writer_factory",
]
