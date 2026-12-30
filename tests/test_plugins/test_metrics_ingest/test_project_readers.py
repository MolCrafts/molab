"""A project's own readers: registered in its record, loaded from its files, run at ingest."""

from __future__ import annotations

from pathlib import Path

import pytest

from molab.plugins.metrics_ingest.project_readers import (
    CONFIG_KEY,
    ProjectReaderSpec,
    ReaderError,
    add_reader,
    ingest_attempt,
    list_readers,
    remove_reader,
    try_reader,
)
from molab.workspace import Project, Run, Workspace
from molab.workspace.history import AgentRef

from .conftest import FAKE_FORMAT, read_wal

_ME = AgentRef(id="ada", type="person", name="ada")

READER = """
from molab.plugins.metrics_ingest.readers import ReadRequest, apply


class TrainLogReader:
    format = "train_log"

    def sniff(self, path):
        return path.read_text(encoding="utf-8").startswith("# train")

    def read(self, path, *, source, request):
        def rows():
            for line in path.read_text(encoding="utf-8").splitlines()[1:]:
                step, loss = line.split()
                yield {"t": "scalar", "k": "loss", "s": int(step), "v": float(loss),
                       "tags": {"source": source}}
        return apply(request, rows())
"""


@pytest.fixture
def lab(tmp_path: Path) -> tuple[Project, Run]:
    ws = Workspace(tmp_path / "lab", name="lab")
    ws.materialize()
    project = ws.add_project("p")
    run = project.add_experiment("e").add_run(params={})
    with run.start() as ctx:
        task = ctx.task_workdir("train")
        task.mkdir(parents=True, exist_ok=True)
        (task / "train.log").write_text("# train\n0 2.0\n10 1.0\n", encoding="utf-8")
        (task / "other.log").write_text("not a training log\n", encoding="utf-8")
        ctx.mark_succeeded()
    readers = Path(str(project.path)) / "work" / "readers"
    readers.mkdir(parents=True)
    (readers / "train_log.py").write_text(READER, encoding="utf-8")
    return project, run


def _spec(**overrides: object) -> ProjectReaderSpec:
    values: dict[str, object] = {
        "name": "train",
        "source": "work/readers/train_log.py:TrainLogReader",
        "patterns": ("**/*.log",),
    }
    return ProjectReaderSpec.model_validate({**values, **overrides})


def _reread(project: Project) -> Project:
    return project.workspace.get_project(project.id)


class TestRegistration:
    def test_add_records_the_spec_in_the_project_record(self, lab) -> None:
        project, _ = lab

        reader = add_reader(project, _spec(), agent=_ME)

        assert reader.format == "train_log"
        assert _reread(project).config[CONFIG_KEY] == [
            {
                "name": "train",
                "source": "work/readers/train_log.py:TrainLogReader",
                "patterns": ["**/*.log"],
            }
        ]

    def test_a_reader_that_does_not_load_is_not_registered(self, lab) -> None:
        project, _ = lab

        with pytest.raises(ReaderError, match="NoSuchClass"):
            add_reader(project, _spec(source="work/readers/train_log.py:NoSuchClass"), agent=_ME)
        with pytest.raises(ReaderError, match="does not exist"):
            add_reader(project, _spec(source="work/readers/gone.py:X"), agent=_ME)

        assert CONFIG_KEY not in _reread(project).config

    def test_a_taken_name_is_refused(self, lab) -> None:
        project, _ = lab
        add_reader(project, _spec(), agent=_ME)

        with pytest.raises(ReaderError, match="already"):
            add_reader(_reread(project), _spec(), agent=_ME)

    @pytest.mark.parametrize("source", ["../x.py:R", "/abs/x.py:R", "work/x.txt:R", "x.py"])
    def test_a_source_outside_the_project_or_not_python_is_invalid(self, source: str) -> None:
        with pytest.raises(ValueError):
            _spec(source=source)

    def test_remove_drops_the_registration_and_keeps_the_file(self, lab) -> None:
        project, _ = lab
        add_reader(project, _spec(), agent=_ME)

        remove_reader(_reread(project), "train", agent=_ME)

        assert CONFIG_KEY not in _reread(project).config
        assert (Path(str(project.path)) / "work/readers/train_log.py").exists()
        with pytest.raises(ReaderError, match="no reader 'train'"):
            remove_reader(_reread(project), "train", agent=_ME)


class TestListAndTry:
    def test_ls_counts_matches_and_sniff_failures_per_reader(self, lab) -> None:
        project, _ = lab
        add_reader(project, _spec(), agent=_ME)

        rows = {row.name: row for row in list_readers(_reread(project))}

        own = rows["train"]
        assert (own.kind, own.format, own.matched, own.sniff_failed) == (
            "project",
            "train_log",
            3,  # train.log, other.log and the attempt's run.log
            2,
        )
        assert rows[FAKE_FORMAT].kind == "builtin"
        assert rows[FAKE_FORMAT].matched == 0

    def test_a_reader_that_stopped_loading_is_reported_not_raised(self, lab) -> None:
        project, _ = lab
        add_reader(project, _spec(), agent=_ME)
        (Path(str(project.path)) / "work/readers/train_log.py").write_text(
            "raise RuntimeError('broken on purpose')\n", encoding="utf-8"
        )

        rows = {row.name: row for row in list_readers(_reread(project))}

        assert "broken on purpose" in (rows["train"].error or "")
        assert try_reader(_reread(project), "train").error is not None

    def test_try_reads_matching_files_and_names_one_unreadable(self, lab) -> None:
        project, _ = lab
        add_reader(project, _spec(), agent=_ME)

        result = try_reader(_reread(project), "train")

        assert (result.matched, result.read, result.unreadable) == (3, 1, 2)
        assert result.records == 2
        assert result.series == ["loss"]
        assert result.unreadable_example is not None
        assert result.unreadable_example[1] == "sniff refused it"

    def test_try_an_unknown_name_lists_what_exists(self, lab) -> None:
        project, _ = lab

        with pytest.raises(ReaderError, match="built-in readers"):
            try_reader(project, "nope")


class TestIngest:
    def test_ingest_runs_the_project_reader_into_the_wal(self, lab) -> None:
        project, run = lab
        add_reader(project, _spec(patterns=("**/train.log",)), agent=_ME)

        result = ingest_attempt(_reread(project).get_experiment("e").get_run(run.id), "e01")

        assert result.ingested == {"train_log": 2}
        rows = read_wal(Path(str(run.execution_dir("e01"))))
        assert [(row["k"], row["s"]) for row in rows if row["k"] == "loss"] == [
            ("loss", 0),
            ("loss", 10),
        ]

    def test_a_reader_that_does_not_load_is_a_skip(self, lab) -> None:
        project, run = lab
        add_reader(project, _spec(), agent=_ME)
        (Path(str(project.path)) / "work/readers/train_log.py").write_text(
            "raise RuntimeError('broken on purpose')\n", encoding="utf-8"
        )

        result = ingest_attempt(_reread(project).get_experiment("e").get_run(run.id), "e01")

        assert result.records == 0
        assert [skip.format for skip in result.skipped] == ["train"]
        assert "broken on purpose" in result.skipped[0].reason
