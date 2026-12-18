"""Workspace surface added for agent paths: ``folder_at``, adopt ``source=``."""

from __future__ import annotations

from datetime import UTC, datetime
from pathlib import Path

import pytest

from molab.workspace import Workspace


@pytest.fixture
def ws(tmp_path: Path) -> Workspace:
    workspace = Workspace(tmp_path / "lab")
    workspace.materialize()
    workspace.add_project("alpha").add_experiment("sweep").add_run(params={"t": 1})
    return workspace


class TestFolderAt:
    def test_each_level_directory_resolves_to_its_folder(self, ws: Workspace) -> None:
        exp = ws.get_project("alpha").get_experiment("sweep")
        run = exp.list_runs()[0]

        assert ws.folder_at(ws.resolve()) is ws
        for folder in (ws.get_project("alpha"), exp, run):
            found = ws.folder_at(folder.resolve())
            assert type(found) is type(folder)
            assert found is not None and found.id == folder.id

    def test_a_non_level_directory_is_none(self, ws: Workspace, tmp_path: Path) -> None:
        exp = Path(str(ws.get_project("alpha").get_experiment("sweep").resolve()))
        run = next(exp.glob("runs/*"))
        (exp / "scratch").mkdir()
        for path in (exp / "runs", run / "executions", exp / "scratch", tmp_path, exp / "nope"):
            assert ws.folder_at(path) is None

    def test_a_symlinked_spelling_of_the_root_still_matches(
        self, ws: Workspace, tmp_path: Path
    ) -> None:
        link = tmp_path / "link"
        link.symlink_to(str(ws.resolve()))
        found = ws.folder_at(link / "projects" / "alpha")
        assert found is not None and found.id == ws.get_project("alpha").id


class TestAdoptSource:
    def test_source_files_are_copied_into_source(self, ws: Workspace, tmp_path: Path) -> None:
        """Regression: ``--source`` moved the user's working script into the attempt."""
        run = ws.get_project("alpha").get_experiment("sweep").list_runs()[0]
        job = tmp_path / "job"
        job.mkdir()
        (job / "md.py").write_text("print('md')\n")
        (job / "traj.dat").write_text("x")
        now = datetime.now(UTC)

        execution = run.adopt_execution(
            started_at=now,
            finished_at=now,
            products={"md": str(job / "traj.dat")},
            source=[str(job / "md.py")],
        )

        attempt = Path(str(run.resolve())) / "executions" / execution.id
        assert (attempt / "source" / "md.py").read_text() == "print('md')\n"
        assert (job / "md.py").read_text() == "print('md')\n", "the working script stays"
        assert not (job / "traj.dat").exists(), "a product is still moved"
        assert "source/md.py" in {ref.rel_path for ref in execution.evidence}
        assert ws.validate().ok, ws.validate().violations
