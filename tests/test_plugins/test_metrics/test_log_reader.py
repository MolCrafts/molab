"""``MetricsLogReader``: what the node cache reads a task's records back with (D94)."""

from __future__ import annotations

from pathlib import Path

import pytest

from molab.fs import LocalFS
from molab.plugins.metrics import wal
from molab.plugins.metrics.wal import MetricsLogReader, MetricsWriter
from molab.workspace import metrics_seam

FS = LocalFS()


def _write(directory: Path, key: str, task: str | None = "train") -> None:
    """One record exactly as the attempt's writer spells it."""
    tags = {"task": task} if task is not None else None
    MetricsWriter(directory).scalar(key, 1.0, tags=tags)


def _keys(directory: Path, offset: int = 0, task: str = "train") -> list[str]:
    reader = MetricsLogReader()
    return [r["k"] for r in reader.records_since(directory, offset, task=task, fs=FS)]


def test_the_plugin_registers_the_reader() -> None:
    assert isinstance(metrics_seam.get_metrics_log(), MetricsLogReader)


def test_a_missing_wal_ends_at_zero_and_yields_nothing(tmp_path: Path) -> None:
    assert MetricsLogReader().end(tmp_path, fs=FS) == 0
    assert _keys(tmp_path) == []


def test_only_records_after_the_mark_are_read(tmp_path: Path) -> None:
    _write(tmp_path, "before")
    mark = MetricsLogReader().end(tmp_path, fs=FS)
    _write(tmp_path, "after")
    assert _keys(tmp_path, mark) == ["after"]


def test_only_the_named_task_is_returned(tmp_path: Path) -> None:
    _write(tmp_path, "mine")
    _write(tmp_path, "theirs", task="other")
    _write(tmp_path, "untagged", task=None)
    _write(tmp_path, "prefix", task="train2")
    assert _keys(tmp_path) == ["mine"]


@pytest.mark.parametrize("name", ['a"b', "模拟", "back\\slash"])
def test_a_task_name_that_needs_escaping_is_still_found(tmp_path: Path, name: str) -> None:
    _write(tmp_path, "k", task=name)
    assert _keys(tmp_path, task=name) == ["k"]


def test_a_bad_line_and_an_unfinished_last_line_are_skipped(tmp_path: Path) -> None:
    _write(tmp_path, "a")
    wal_path = tmp_path / "metrics.mlp.jsonl"
    with wal_path.open("a") as handle:
        handle.write('{"task":"train", not json\n')
    _write(tmp_path, "b")
    with wal_path.open("a") as handle:
        handle.write('{"t":"scalar","tags":{"task":"train"')
    assert _keys(tmp_path) == ["a", "b"]


def test_a_record_split_across_read_chunks_is_whole(tmp_path: Path, monkeypatch) -> None:
    monkeypatch.setattr(wal, "_TAIL_CHUNK", 7)
    for i in range(5):
        _write(tmp_path, f"k{i}")
    assert _keys(tmp_path) == [f"k{i}" for i in range(5)]
