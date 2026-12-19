"""``molab.workspace.entity_record`` — the single read/write path of a Folder's record.

A Folder's ``index.md`` holds two zones (the canonical frontmatter and the
narrative body). A write replaces the zones it is given
and keeps the others; concurrent writers of different zones never lose one
another's work; a directory that still holds a JSON record is refused.
"""

from __future__ import annotations

import multiprocessing
from multiprocessing.synchronize import Barrier
from pathlib import Path

import pytest

from molab._typing import JSONValue
from molab.fs import LocalFS
from molab.workspace import Workspace
from molab.workspace.entity_record import (
    KEEP,
    read_body,
    read_record,
    read_type,
    write_record,
)
from molab.workspace.errors import WorkspaceFormatError

_FS = LocalFS()
_CANONICAL: dict[str, JSONValue] = {"type": "workspace.project", "id": "p1", "name": "alpha"}


class TestZones:
    def test_each_zone_is_written_without_touching_the_others(self, tmp_path: Path) -> None:
        write_record(_FS, tmp_path, canonical=_CANONICAL, body="# Alpha\n")
        write_record(_FS, tmp_path, body="# Alpha, revised\n")
        write_record(_FS, tmp_path, canonical={**_CANONICAL, "name": "alpha-2"})

        record = read_record(_FS, tmp_path)

        assert record is not None
        assert record.canonical == {**_CANONICAL, "name": "alpha-2"}
        assert record.body == "# Alpha, revised\n"

    def test_a_kept_or_unchanged_write_leaves_the_file_alone(self, tmp_path: Path) -> None:
        write_record(_FS, tmp_path, canonical=_CANONICAL, body="# A\n")
        path = tmp_path / "index.md"
        before = path.read_bytes()
        mtime = path.stat().st_mtime_ns

        write_record(_FS, tmp_path, canonical=KEEP, body=KEEP)
        write_record(_FS, tmp_path, canonical=dict(_CANONICAL))

        assert path.read_bytes() == before
        assert path.stat().st_mtime_ns == mtime

    def test_a_plain_narrative_is_all_body_and_no_record(self, tmp_path: Path) -> None:
        (tmp_path / "index.md").write_text("# Hand-written\n\nnotes\n", encoding="utf-8")

        assert read_record(_FS, tmp_path) is None
        assert read_type(_FS, tmp_path) is None
        assert read_body(_FS, tmp_path) == "# Hand-written\n\nnotes\n"

        write_record(_FS, tmp_path, canonical=_CANONICAL)

        record = read_record(_FS, tmp_path)
        assert record is not None
        assert record.body == "# Hand-written\n\nnotes\n"
        assert read_type(_FS, tmp_path) == "workspace.project"

    def test_a_record_without_type_is_no_record(self, tmp_path: Path) -> None:
        write_record(_FS, tmp_path, canonical={"id": "x"})

        assert read_record(_FS, tmp_path) is None

    def test_a_missing_directory_has_no_record(self, tmp_path: Path) -> None:
        assert read_record(_FS, tmp_path / "nope") is None
        assert read_body(_FS, tmp_path / "nope") == ""


def _write_body(directory: str, worker: int, rounds: int, start: Barrier) -> None:
    fs = LocalFS()
    start.wait()
    for i in range(rounds):
        write_record(fs, directory, body=f"# body {worker}-{i}\n")


def _write_canonical(directory: str, worker: int, rounds: int, start: Barrier) -> None:
    fs = LocalFS()
    start.wait()
    for i in range(rounds):
        write_record(fs, directory, canonical={**_CANONICAL, "name": f"{worker}-{i}"})


class TestConcurrency:
    def test_concurrent_writers_never_lose_the_body(self, tmp_path: Path) -> None:
        """Record writes racing narrative edits keep a body and a record every time."""
        directory = tmp_path / "projects" / "alpha"
        write_record(_FS, directory, canonical=_CANONICAL, body="# start\n")
        # Spawned, not forked: forking this multi-threaded process can deadlock the child.
        ctx = multiprocessing.get_context("spawn")
        rounds = 40
        # The writers start together, so their writes overlap despite spawn's startup.
        start = ctx.Barrier(3)
        procs = [
            ctx.Process(target=_write_body, args=(str(directory), 0, rounds, start)),
            ctx.Process(target=_write_canonical, args=(str(directory), 1, rounds, start)),
            ctx.Process(target=_write_canonical, args=(str(directory), 2, rounds, start)),
        ]
        for proc in procs:
            proc.start()
        for proc in procs:
            proc.join(timeout=60)
            assert proc.exitcode == 0

        record = read_record(_FS, directory)
        assert record is not None
        assert record.body == f"# body 0-{rounds - 1}\n"
        assert record.canonical["name"] in {f"1-{rounds - 1}", f"2-{rounds - 1}"}
        assert (directory / ".molab" / "lock").is_file()
        assert not (tmp_path / ".molab").exists()


class TestFormerLayout:
    @pytest.mark.parametrize(
        "former", ["workspace.json", "project.json", "experiment.json", "run.json", "meta.json"]
    )
    def test_a_former_record_without_index_md_is_refused(self, tmp_path: Path, former: str) -> None:
        (tmp_path / former).write_text('{"id": "x"}', encoding="utf-8")

        with pytest.raises(WorkspaceFormatError) as caught:
            read_record(_FS, tmp_path)

        assert caught.value.path == str(tmp_path)
        assert former in str(caught.value)
        assert "no migration path" in str(caught.value)

    def test_a_former_workspace_root_refuses_to_open(self, tmp_path: Path) -> None:
        (tmp_path / "workspace.json").write_text('{"id": "lab", "name": "lab"}', encoding="utf-8")

        with pytest.raises(WorkspaceFormatError):
            Workspace(tmp_path)

    def test_a_legacy_child_refuses_to_list(self, tmp_path: Path) -> None:
        ws = Workspace(tmp_path, name="lab")
        ws.materialize()
        legacy = tmp_path / "projects" / "old"
        legacy.mkdir(parents=True)
        (legacy / "project.json").write_text('{"id": "old", "name": "old"}', encoding="utf-8")

        with pytest.raises(WorkspaceFormatError):
            ws.list_projects()
