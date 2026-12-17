"""Metrics of the current execution (D93).

The current execution's ``metrics`` is a :class:`TrackedMetrics` over its one
WAL writer. It tags a record written inside a task with ``tags.task``; the
node cache reads a task's records back from the WAL by that tag, so a child's
records count as the task's too (``metrics_seam.MetricsLog``).
Off-workspace, a task gets a :class:`BufferedMetrics` with the same methods,
which only keeps the records in memory.
"""

from __future__ import annotations

import mimetypes
import threading
from collections.abc import Callable, Iterable
from datetime import UTC, datetime
from pathlib import Path

from molab._typing import JSONValue

from .metrics_seam import MetricRecord, MetricsSink
from .tracking_state import _TASK

#: The ``semantic_type`` of an image archived by ``metrics.image``.
IMAGE_SEMANTIC_TYPE = "molplot.image"


def _wall_time(wall_time: str | datetime | None) -> str:
    """A record's ``w``: the given time, or now in UTC."""
    if isinstance(wall_time, datetime):
        return wall_time.isoformat()
    if isinstance(wall_time, str):
        return wall_time
    return datetime.now(UTC).isoformat()


def _with_task(
    tags: dict[str, JSONValue] | None, default: str | None = None
) -> dict[str, JSONValue] | None:
    """*tags* plus ``task`` when a task scope is active; an explicit ``task`` wins.

    *default* names the task outside a task scope: an attached child's
    ``MOLAB_TASK``.
    """
    task = _TASK.get() or default
    if task is None:
        return tags
    merged: dict[str, JSONValue] = {"task": task}
    if tags:
        merged.update(tags)
    return merged


class _MetricsFront:
    """The five record types over one :class:`MetricsSink`, tagged with the task."""

    def __init__(self, sink: MetricsSink, *, task: str | None = None) -> None:
        self._sink = sink
        self._task = task

    def _tags(self, tags: dict[str, JSONValue] | None) -> dict[str, JSONValue] | None:
        return _with_task(tags, self._task)

    def _wrote(self, record: MetricRecord) -> MetricRecord:
        """Called with every record this front appended; returns it."""
        return record

    def scalar(
        self,
        key: str,
        value: int | float,
        step: int | float | None = None,
        *,
        wall_time: str | datetime | None = None,
        tags: dict[str, JSONValue] | None = None,
    ) -> MetricRecord:
        """Append one number, ``t="scalar"``."""
        return self._wrote(
            self._sink.scalar(key, value, step, wall_time=wall_time, tags=self._tags(tags))
        )

    def histogram(
        self,
        key: str,
        bins: list[int | float],
        counts: list[int | float],
        step: int | float | None = None,
        *,
        wall_time: str | datetime | None = None,
        tags: dict[str, JSONValue] | None = None,
    ) -> MetricRecord:
        """Append one distribution, ``t="histogram"`` with ``v={bins, counts}``."""
        return self._wrote(
            self._sink.histogram(
                key, bins, counts, step, wall_time=wall_time, tags=self._tags(tags)
            )
        )

    def text(
        self,
        key: str,
        text: str,
        step: int | float | None = None,
        *,
        wall_time: str | datetime | None = None,
        tags: dict[str, JSONValue] | None = None,
    ) -> MetricRecord:
        """Append one string, ``t="text"``."""
        return self._wrote(
            self._sink.text(key, text, step, wall_time=wall_time, tags=self._tags(tags))
        )

    def image_ref(
        self,
        key: str,
        path: str | Path,
        step: int | float | None = None,
        *,
        caption: str | None = None,
        wall_time: str | datetime | None = None,
        tags: dict[str, JSONValue] | None = None,
    ) -> MetricRecord:
        """Append a reference to an image file, ``t="image_ref"`` with ``v={path, caption}``."""
        return self._wrote(
            self._sink.image_ref(
                key, path, step, caption=caption, wall_time=wall_time, tags=self._tags(tags)
            )
        )

    def json(
        self,
        key: str,
        value: JSONValue,
        step: int | float | None = None,
        *,
        wall_time: str | datetime | None = None,
        tags: dict[str, JSONValue] | None = None,
    ) -> MetricRecord:
        """Append any JSON value, ``t="json"``."""
        return self._wrote(
            self._sink.json(key, value, step, wall_time=wall_time, tags=self._tags(tags))
        )

    def flush(self) -> None:
        """Push buffered records to their destination."""
        self._sink.flush()


class TrackedMetrics(_MetricsFront):
    """One execution's metrics: its WAL writer, tagged and captured per task (D93).

    ``ExecutionContext.metrics`` returns it, and so does ``TaskContext.metrics``
    under an execution, so a driver script and a workflow task write the same
    ``metrics.mlp.jsonl`` at the attempt root, live.

    - A record written while a task scope is active gets ``tags.task`` (an
      explicit ``tags["task"]`` wins). The node cache reads a task's records
      back from the WAL by that tag and replays them on a hit (:meth:`replay`).
    - :meth:`image` registers the image as an asset, then appends an
      ``image_ref`` to that asset's ref. A child cannot mint the id, so it
      records the staged path until the owner registers the file.

    Args:
        sink: The execution's WAL writer (``metrics_seam.create_metrics_writer``).
        register: The execution's ``register``, which :meth:`image` calls.
            ``None``: :meth:`image` raises.
        execution_dir: The attempt's directory. An image file outside it is
            registered from a copy of its bytes.
        task: The task a record is tagged with outside a task scope (an
            attached child's ``MOLAB_TASK``, D94).
    """

    def __init__(
        self,
        sink: MetricsSink,
        *,
        register: Callable[..., object] | None = None,
        execution_dir: Path | None = None,
        task: str | None = None,
    ) -> None:
        super().__init__(sink, task=task)
        self._register = register
        self._execution_dir = execution_dir
        self._touched = False

    @property
    def sink(self) -> MetricsSink:
        """The WAL writer underneath."""
        return self._sink

    @property
    def touched(self) -> bool:
        """True once any record of any type was appended through this object."""
        return self._touched

    def _wrote(self, record: MetricRecord) -> MetricRecord:
        self._touched = True
        return record

    def replay(self, records: Iterable[MetricRecord], *, replayed_from: str) -> int:
        """Append recorded events again, each tagged ``replayed_from``.

        Each record keeps its ``w``, ``s`` and other tags. The node cache
        skips a ``replayed_from`` record when it reads a task back, so a
        replay is never cached as the task's own.

        Returns:
            How many records were appended.
        """
        tagged: list[MetricRecord] = []
        for record in records:
            if not isinstance(record, dict):
                continue
            copy = dict(record)
            old = copy.get("tags")
            tags: dict[str, JSONValue] = dict(old) if isinstance(old, dict) else {}
            tags["replayed_from"] = replayed_from
            copy["tags"] = tags
            tagged.append(copy)
        if not tagged:
            return 0
        self._touched = True
        return self._sink.log_many(tagged)

    def _inside_execution(self, path: Path) -> bool:
        if self._execution_dir is None:
            return True
        return path.resolve().is_relative_to(self._execution_dir.resolve())

    def image(
        self,
        key: str,
        data: Path | str | bytes,
        step: int | float | None = None,
        *,
        caption: str | None = None,
        name: str | None = None,
        tags: dict[str, JSONValue] | None = None,
    ) -> MetricRecord:
        """Register an image as an asset, then reference it with ``image_ref``.

        Args:
            key: The metric key.
            data: A path to an existing image file (one outside the attempt
                is registered from a copy of its bytes), or the image's bytes.
            step: The step this image belongs to.
            caption: A caption for the viewer.
            name: Title of the asset; required for bytes, the file's name by
                default. Each image is its own asset, so two images need
                two titles.
            tags: Record tags.

        Returns:
            The ``image_ref`` record. ``v.path`` is ``molab:asset/<id>`` when
            the owner registered it, or the staged path when a child wrote it.

        Raises:
            ValueError: *data* is bytes without *name*, or a string that is not
                an existing path.
            RuntimeError: No ``register`` was given.
        """
        if self._register is None:
            raise RuntimeError("metrics.image needs an execution to register the image")
        source: object
        if isinstance(data, (bytes, bytearray)):
            if not name:
                raise ValueError("metrics.image: name is required when data is bytes")
            source = bytes(data)
            label = name
        else:
            path = Path(data)
            if not path.is_file():
                raise ValueError(f"metrics.image: {str(data)!r} is not an existing file")
            label = name or path.name
            source = path if self._inside_execution(path) else path.read_bytes()
        media_type, _ = mimetypes.guess_type(label)
        registered = self._register(source, title=label, media_type=media_type)
        pointer = getattr(registered, "ref", None)
        if not isinstance(pointer, str):
            pointer = getattr(registered, "path", label)
        return self.image_ref(key, pointer, step, caption=caption, tags=tags)


class _MemorySink:
    """A :class:`MetricsSink` that keeps records in a list, unvalidated."""

    def __init__(self) -> None:
        self._lock = threading.Lock()
        self.records: list[MetricRecord] = []

    def _add(
        self,
        kind: str,
        key: str,
        value: JSONValue,
        step: int | float | None,
        wall_time: str | datetime | None,
        tags: dict[str, JSONValue] | None,
    ) -> MetricRecord:
        record: MetricRecord = {"t": kind, "k": key}
        if step is not None:
            record["s"] = step
        record["w"] = _wall_time(wall_time)
        record["v"] = value
        if tags is not None:
            record["tags"] = dict(tags)
        with self._lock:
            self.records.append(record)
        return record

    def scalar(
        self,
        key: str,
        value: int | float,
        step: int | float | None = None,
        *,
        wall_time: str | datetime | None = None,
        tags: dict[str, JSONValue] | None = None,
    ) -> MetricRecord:
        return self._add("scalar", key, value, step, wall_time, tags)

    def histogram(
        self,
        key: str,
        bins: list[int | float],
        counts: list[int | float],
        step: int | float | None = None,
        *,
        wall_time: str | datetime | None = None,
        tags: dict[str, JSONValue] | None = None,
    ) -> MetricRecord:
        value: JSONValue = {"bins": list(bins), "counts": list(counts)}
        return self._add("histogram", key, value, step, wall_time, tags)

    def text(
        self,
        key: str,
        text: str,
        step: int | float | None = None,
        *,
        wall_time: str | datetime | None = None,
        tags: dict[str, JSONValue] | None = None,
    ) -> MetricRecord:
        return self._add("text", key, text, step, wall_time, tags)

    def image_ref(
        self,
        key: str,
        path: str | Path,
        step: int | float | None = None,
        *,
        caption: str | None = None,
        wall_time: str | datetime | None = None,
        tags: dict[str, JSONValue] | None = None,
    ) -> MetricRecord:
        value: JSONValue = {"path": str(path), "caption": caption}
        return self._add("image_ref", key, value, step, wall_time, tags)

    def json(
        self,
        key: str,
        value: JSONValue,
        step: int | float | None = None,
        *,
        wall_time: str | datetime | None = None,
        tags: dict[str, JSONValue] | None = None,
    ) -> MetricRecord:
        return self._add("json", key, value, step, wall_time, tags)

    def log_many(
        self, records: Iterable[MetricRecord], *, tags: dict[str, JSONValue] | None = None
    ) -> int:
        count = 0
        for record in records:
            copy = dict(record)
            if tags is not None:
                copy["tags"] = dict(tags)
            with self._lock:
                self.records.append(copy)
            count += 1
        return count

    def flush(self) -> None:
        """Nothing to push; the records are already in the list."""


class BufferedMetrics(_MetricsFront):
    """In-memory metrics for a task that runs without molab (D93).

    The same methods as :class:`TrackedMetrics`, so one task body runs with
    and without an execution. Records (tagged with the task, as under an
    execution) collect in :attr:`records`; nothing is written to disk, and
    :meth:`image` keeps only the reference.
    """

    def __init__(self) -> None:
        self._memory = _MemorySink()
        super().__init__(self._memory)

    @property
    def records(self) -> list[MetricRecord]:
        """Every record written so far, in write order."""
        return self._memory.records

    def image(
        self,
        key: str,
        data: Path | str | bytes,
        step: int | float | None = None,
        *,
        caption: str | None = None,
        name: str | None = None,
        tags: dict[str, JSONValue] | None = None,
    ) -> MetricRecord:
        """Append an ``image_ref`` to *data*'s path (or *name* for bytes); archive nothing."""
        if isinstance(data, (bytes, bytearray)):
            if not name:
                raise ValueError("metrics.image: name is required when data is bytes")
            path: str | Path = name
        else:
            path = data
        return self.image_ref(key, path, step, caption=caption, tags=tags)


__all__ = [
    "IMAGE_SEMANTIC_TYPE",
    "BufferedMetrics",
    "TrackedMetrics",
]
