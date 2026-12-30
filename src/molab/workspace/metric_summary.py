"""One attempt's scalar metrics, summarized for comparison (G15).

The summary is what MLflow keeps per run, plus the range: for each scalar
key, its latest value, the step it was logged at, its minimum, maximum and
how many values were logged. It is folded from the attempt's
``metrics.mlp.jsonl`` and cached in the run's catalog row, so comparing a
thousand runs reads a thousand catalog rows, not a thousand WALs.

The fold is incremental: :func:`fold` takes the summary so far and the
records appended since, so a refresh reads only what the WAL gained.
"""

from __future__ import annotations

import math
from collections.abc import Iterable, Mapping
from pathlib import Path
from typing import TYPE_CHECKING

from mollog import get_logger
from pydantic import BaseModel, ConfigDict

from .metrics_seam import get_metrics_log

if TYPE_CHECKING:
    from molab.fs import FileSystem

    from .metrics_seam import MetricRecord

_logger = get_logger(__name__)

__all__ = ["MetricSummary", "fold", "summarize_since"]


class MetricSummary(BaseModel):
    """One scalar key of one attempt.

    Attributes:
        last: The latest value: the one at the largest step; among records at
            the same step, or with no step, the one written later.
        step: The step *last* was logged at; ``None`` when it had none.
        min: The smallest value logged.
        max: The largest value logged.
        count: How many values were logged.
    """

    model_config = ConfigDict(extra="forbid", frozen=True)

    last: float
    step: int | float | None = None
    min: float
    max: float
    count: int


def _rank(step: int | float | None) -> float:
    return -math.inf if step is None else float(step)


def fold(
    summary: Mapping[str, MetricSummary], records: Iterable[MetricRecord]
) -> dict[str, MetricSummary]:
    """*summary* with *records* (appended after the ones it covers) folded in.

    Only ``scalar`` records count; every other type is skipped.
    """
    out = dict(summary)
    for record in records:
        key, value = record.get("k"), record.get("v")
        if record.get("t") != "scalar" or not isinstance(key, str):
            continue
        if isinstance(value, bool) or not isinstance(value, int | float):
            continue
        raw_step = record.get("s")
        step = raw_step if isinstance(raw_step, int | float) else None
        value = float(value)
        old = out.get(key)
        if old is None:
            out[key] = MetricSummary(last=value, step=step, min=value, max=value, count=1)
            continue
        newer = _rank(step) >= _rank(old.step)
        out[key] = MetricSummary(
            last=value if newer else old.last,
            step=step if newer else old.step,
            min=min(old.min, value),
            max=max(old.max, value),
            count=old.count + 1,
        )
    return out


def summarize_since(
    fs: FileSystem,
    execution_dir: Path | str,
    summary: Mapping[str, MetricSummary],
    offset: int,
) -> tuple[dict[str, MetricSummary], int]:
    """Bring an attempt's summary up to date with its WAL.

    Args:
        fs: The filesystem the attempt is on.
        execution_dir: The attempt directory (``executions/eNN``).
        summary: The summary of the WAL's first *offset* bytes.
        offset: Where the previous fold stopped; ``0`` for none.

    Returns:
        The summary and the offset to pass next time. A WAL shorter than
        *offset* was replaced, and is folded again from the start.
    """
    log = get_metrics_log()
    if log is None:
        return dict(summary), offset
    directory = Path(str(execution_dir))
    try:
        if log.end(directory, fs=fs) < offset:
            summary, offset = {}, 0
        records, end = log.scan(directory, offset, fs=fs)
    except OSError as exc:
        # A cache: keep what was folded and try again at the next refresh.
        _logger.warning(f"cannot read the metrics of {directory}: {exc}")
        return dict(summary), offset
    return fold(summary, records), end
