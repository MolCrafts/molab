"""When a live attempt last moved: its newest task event or metric record.

The run page reads the attempt's journal and metrics and shows the newest of
them as *Last activity*. The experiment and project pages list many runs, so
the server answers the same question once per live attempt and puts it on the
attempt's row (``lastActivityAt``). A sealed attempt needs no probe: nothing
moves after ``finished_at``.
"""

from __future__ import annotations

import json
from datetime import UTC, datetime
from typing import TYPE_CHECKING

from molab.workflow._engine.persistence import JOURNAL_NAME
from molab.workspace.domain import ACTIVE_EXECUTION_STATUSES
from molab.workspace.fs_cached import CachedRemoteFS

if TYPE_CHECKING:
    from molab.fs import FileSystem
    from molab.workspace import Run
    from molab.workspace.domain import Execution

#: The bytes read from the end of a metrics file: enough for its last records.
METRICS_TAIL_BYTES = 64 * 1024

#: The metrics files an attempt writes at its top level.
METRICS_PATTERN = "*.mlp.jsonl"


def _instant(value: object) -> datetime | None:
    if not isinstance(value, str) or not value:
        return None
    try:
        parsed = datetime.fromisoformat(value.replace("Z", "+00:00"))
    except ValueError:
        return None
    return parsed if parsed.tzinfo is not None else parsed.replace(tzinfo=UTC)


def _journal_events(fs: FileSystem, execution_dir: str) -> list[datetime]:
    """Every task's start and finish in the attempt's journal."""
    path = fs.join(execution_dir, JOURNAL_NAME)
    try:
        doc = json.loads(fs.read_bytes(path))
    except (FileNotFoundError, OSError, ValueError):
        return []
    if not isinstance(doc, dict):
        return []
    tasks = doc.get("task_configs")
    found: list[datetime] = []
    for task in tasks if isinstance(tasks, list) else []:
        if not isinstance(task, dict):
            continue
        for key in ("started_at", "finished_at"):
            at = _instant(task.get(key))
            if at is not None:
                found.append(at)
    return found


def _metrics_tail(fs: FileSystem, path: str) -> list[datetime]:
    """The wall time (``w``) of each complete record in the file's last bytes."""
    try:
        size = fs.getsize(path)
        offset = max(0, size - METRICS_TAIL_BYTES)
        tail = fs.read_range(path, offset, size - offset)
    except (FileNotFoundError, OSError):
        return []
    lines = tail.decode("utf-8", errors="replace").splitlines()
    if offset > 0 and lines:
        lines = lines[1:]  # the first line was cut by the window
    found: list[datetime] = []
    for line in lines:
        try:
            record = json.loads(line)
        except ValueError:
            continue
        at = _instant(record.get("w")) if isinstance(record, dict) else None
        if at is not None:
            found.append(at)
    return found


def last_activity(run: Run, record: Execution) -> str | None:
    """The newest task event or metric record of a live attempt, as ISO 8601.

    ``None`` for a sealed attempt (its ``finished_at`` says it) and for a live
    one that has not yet journalled a task or written a metric.
    """
    if record.status not in ACTIVE_EXECUTION_STATUSES:
        return None
    fs = run.experiment.project.workspace.fs
    execution_dir = str(run.execution_dir(record.id))
    if isinstance(fs, CachedRemoteFS):
        # The files grow while the attempt runs: a pin from an earlier read
        # would answer with old bytes.
        fs.invalidate(execution_dir)
    found = _journal_events(fs, execution_dir)
    try:
        metrics = list(fs.glob(execution_dir, METRICS_PATTERN))
    except (FileNotFoundError, OSError):
        metrics = []
    for path in metrics:
        found.extend(_metrics_tail(fs, path))
    return max(found).isoformat() if found else None


__all__ = ["last_activity"]
