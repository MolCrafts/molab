"""Each level's catalog of its children (``molab.workspace.catalog``, format spec §6).

``<level>/.molab/<container>.jsonl``: a header line and one row per direct
child, stamped with the child's canonical file. The counts come from the
child's own catalog, a refresh re-reads only what changed, and the file is a
cache: deleting or corrupting it loses nothing.
"""

from __future__ import annotations

import json
import os
import shutil
from pathlib import Path

import pytest

from molab.cli import app
from molab.fs import LocalFS
from molab.workspace import Workspace
from molab.workspace.catalog import (
    AttemptRow,
    ExperimentRow,
    ProjectRow,
    RunRow,
    refresh_catalog,
)
from molab.workspace.domain import ExecutionStatus
from molab.workspace.entity_record import read_canonical, read_type, write_record
from molab.workspace.errors import WorkspaceFormatError
from tests.support.counting_fs import CountingFileSystem


@pytest.fixture
def lab(tmp_path: Path) -> Workspace:
    ws = Workspace(tmp_path / "lab", name="Lab")
    ws.materialize()
    experiment = ws.add_project("p").add_experiment("e")
    done = experiment.add_run(params={"t": 1})
    with done.start():
        pass
    experiment.add_run(params={"t": 2})
    return ws


def _root(ws: Workspace) -> Path:
    return Path(str(ws.root))


def _experiment_dir(ws: Workspace) -> Path:
    return _root(ws) / "projects" / "p" / "experiments" / "e"


def _lines(path: Path) -> list[dict[str, object]]:
    return [json.loads(line) for line in path.read_text(encoding="utf-8").splitlines()]


class TestShape:
    def test_every_level_lists_its_direct_children(self, lab: Workspace) -> None:
        catalog = refresh_catalog(lab.fs, str(lab.root))

        assert catalog.header.kind == "molab.projects"
        assert catalog.header.level == "workspace.root"
        [project] = catalog.rows
        assert isinstance(project, ProjectRow)
        assert (project.dir, project.name, project.experiments) == ("p", "p", 1)

        experiments = _lines(_root(lab) / "projects" / "p" / ".molab" / "experiments.jsonl")
        assert experiments[0]["kind"] == "molab.experiments"
        assert experiments[1]["runs"] == 2
        assert experiments[1]["by_status"] == {"pending": 1, "succeeded": 1}

        runs = _lines(_experiment_dir(lab) / ".molab" / "runs.jsonl")
        assert [r["dir"] for r in runs[1:]] == ["t=1", "t=2"]
        assert runs[1]["parameters"] == {"t": 1}
        assert runs[1]["attempts"] == 1
        assert runs[1]["latest"]["status"] == "succeeded"
        assert runs[2]["latest"] is None

        attempts = _lines(_experiment_dir(lab) / "runs" / "t=1" / ".molab" / "executions.jsonl")
        assert attempts[0] == {
            "kind": "molab.executions",
            "level": "workspace.run",
            "id": lab.get_project("p").get_experiment("e").list_runs()[0].id,
        }
        assert attempts[1]["id"] == "e01"
        assert attempts[1]["sealed"] is True

    def test_a_row_is_stamped_with_its_childs_canonical_file(self, lab: Workspace) -> None:
        catalog = refresh_catalog(lab.fs, str(_experiment_dir(lab)))
        record = _experiment_dir(lab) / "runs" / "t=1" / "index.md"

        row = catalog.rows[0]

        assert isinstance(row, RunRow)
        assert row.stamp == (record.stat().st_mtime, record.stat().st_size)

    def test_any_level_can_be_listed(self, lab: Workspace) -> None:
        run_dir = _experiment_dir(lab) / "runs" / "t=1"

        [attempt] = refresh_catalog(lab.fs, str(run_dir)).rows

        assert isinstance(attempt, AttemptRow)
        assert attempt.status is ExecutionStatus.SUCCEEDED

    def test_a_directory_that_is_no_level_is_refused(self, lab: Workspace) -> None:
        with pytest.raises(ValueError, match="not a molab level"):
            refresh_catalog(lab.fs, str(_root(lab) / "projects"))


class TestRefresh:
    def test_an_unchanged_tree_rewrites_nothing(self, lab: Workspace) -> None:
        refresh_catalog(lab.fs, str(lab.root))
        files = sorted(_root(lab).rglob("*.jsonl"))
        before = {f: f.stat().st_mtime_ns for f in files}

        refresh_catalog(lab.fs, str(lab.root))

        assert len(files) == 5
        assert {f: f.stat().st_mtime_ns for f in files} == before

    def test_an_unchanged_child_is_not_reread(self, lab: Workspace) -> None:
        refresh_catalog(lab.fs, str(lab.root))
        root_only = CountingFileSystem(LocalFS())
        read_type(root_only, str(lab.root))
        read_canonical(root_only, str(lab.root))
        fs = CountingFileSystem(LocalFS())

        refresh_catalog(fs, str(lab.root))

        def record_reads(counting: CountingFileSystem) -> int:
            return sum(
                n for (m, b), n in counting.by_basename.items() if b == "index.md" and m != "stat"
            )

        # Only the root's own head is read, to learn its type and id.
        assert record_reads(fs) == record_reads(root_only)
        assert fs.for_basename("execution.json", "read_text") == 0

    def test_a_new_attempt_reaches_every_level_above_it(self, lab: Workspace) -> None:
        refresh_catalog(lab.fs, str(lab.root))
        pending = lab.get_project("p").get_experiment("e").list_runs()[1]
        with pytest.raises(RuntimeError), pending.start():
            raise RuntimeError("boom")

        refresh_catalog(lab.fs, str(lab.root))

        experiments = _lines(_root(lab) / "projects" / "p" / ".molab" / "experiments.jsonl")
        assert experiments[1]["by_status"] == {"failed": 1, "succeeded": 1}
        runs = _lines(_experiment_dir(lab) / ".molab" / "runs.jsonl")
        assert runs[2]["attempts"] == 1
        assert runs[2]["latest"]["status"] == "failed"

    def test_a_new_child_is_found_and_a_removed_one_dropped(self, lab: Workspace) -> None:
        refresh_catalog(lab.fs, str(lab.root))
        experiment = lab.get_project("p").get_experiment("e")
        experiment.add_run(params={"t": 3})
        shutil.rmtree(_experiment_dir(lab) / "runs" / "t=2")

        catalog = refresh_catalog(lab.fs, str(_experiment_dir(lab)))

        assert [r.dir for r in catalog.rows] == ["t=1", "t=3"]

    def test_an_edited_record_is_reread(self, lab: Workspace) -> None:
        refresh_catalog(lab.fs, str(lab.root))
        directory = _experiment_dir(lab)
        canonical = read_canonical(lab.fs, str(directory))
        assert canonical is not None
        write_record(lab.fs, str(directory), canonical={**canonical, "tags": ["md"]})

        catalog = refresh_catalog(lab.fs, str(_root(lab) / "projects" / "p"))

        [row] = catalog.rows
        assert isinstance(row, ExperimentRow)
        assert row.tags == ("md",)


class TestCache:
    def test_a_deleted_catalog_is_rebuilt(self, lab: Workspace) -> None:
        first = refresh_catalog(lab.fs, str(lab.root))
        for machine in _root(lab).rglob(".molab"):
            for catalog in machine.glob("*.jsonl"):
                catalog.unlink()

        assert refresh_catalog(lab.fs, str(lab.root)) == first

    @pytest.mark.parametrize(
        "content",
        ["not json\n", '{"kind":"molab.other","level":"workspace.root","id":"x"}\n', ""],
    )
    def test_a_catalog_of_another_shape_is_rebuilt(self, lab: Workspace, content: str) -> None:
        first = refresh_catalog(lab.fs, str(lab.root))
        (_root(lab) / ".molab" / "projects.jsonl").write_text(content)

        assert refresh_catalog(lab.fs, str(lab.root)) == first
        assert _lines(_root(lab) / ".molab" / "projects.jsonl")[0]["kind"] == "molab.projects"

    def test_a_moved_level_carries_its_catalogs(self, lab: Workspace, tmp_path: Path) -> None:
        refresh_catalog(lab.fs, str(lab.root))
        moved = tmp_path / "elsewhere"
        shutil.move(_experiment_dir(lab), moved)

        assert (moved / ".molab" / "runs.jsonl").is_file()
        assert [r.dir for r in refresh_catalog(lab.fs, str(moved)).rows] == ["t=1", "t=2"]
        assert refresh_catalog(lab.fs, str(lab.root)).rows[0].experiments == 0

    def test_a_child_record_that_does_not_validate_is_the_folder_error(
        self, lab: Workspace
    ) -> None:
        record = _experiment_dir(lab) / "runs" / "t=2" / "index.md"
        record.write_text(record.read_text().replace("type:", "schema_version: 3\ntype:", 1))

        with pytest.raises(WorkspaceFormatError, match="schema_version"):
            refresh_catalog(lab.fs, str(_experiment_dir(lab)))


class TestCli:
    def test_ls_prints_a_levels_children(self, lab: Workspace) -> None:
        from typer.testing import CliRunner

        result = CliRunner().invoke(
            app, ["workspace", "ls", "projects/p/experiments/e", "-ws", str(lab.root)]
        )

        assert result.exit_code == 0, result.output
        assert "t=1" in result.output
        assert "succeeded" in result.output

    def test_ls_json_is_the_catalog(self, lab: Workspace) -> None:
        from typer.testing import CliRunner

        result = CliRunner().invoke(app, ["workspace", "ls", "--json", "-ws", str(lab.root)])

        assert result.exit_code == 0, result.output
        document = json.loads(result.output)
        assert document["header"]["kind"] == "molab.projects"
        assert document["rows"][0]["experiments"] == 1

    def test_ls_of_no_level_exits_1(self, lab: Workspace) -> None:
        from typer.testing import CliRunner

        result = CliRunner().invoke(app, ["workspace", "ls", "projects", "-ws", str(lab.root)])

        assert result.exit_code == 1
        assert "not a molab level" in result.output


def test_catalog_stamp_survives_the_jsonl_round_trip(lab: Workspace) -> None:
    """A float mtime read back from the file equals the one ``stat`` gives."""
    refresh_catalog(lab.fs, str(lab.root))
    record = _root(lab) / "projects" / "p" / "index.md"
    os.utime(record, (1.0e9 + 0.123456789, 1.0e9 + 0.123456789))

    refresh_catalog(lab.fs, str(lab.root))
    files = sorted(_root(lab).rglob("*.jsonl"))
    before = {f: f.stat().st_mtime_ns for f in files}
    refresh_catalog(lab.fs, str(lab.root))

    assert {f: f.stat().st_mtime_ns for f in files} == before
