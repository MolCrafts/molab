"""Each level keeps its machine state in its own ``.molab/`` (G13, format spec §6).

A level's locks and the caches it can rebuild sit beside its ``index.md``, so
moving the level's directory carries them, and the workspace ``.molab/`` holds
only workspace-level files.
"""

from __future__ import annotations

import shutil
import zipfile
from pathlib import Path

import pytest

from molab.services.path_check import check_path
from molab.workspace import Workspace
from molab.workspace.fs_local import LocalFS
from molab.workspace.machine import RECORD_LOCK, lock_path, machine_dir


@pytest.fixture
def lab(tmp_path: Path) -> Workspace:
    ws = Workspace(tmp_path / "lab", name="Lab")
    ws.materialize()
    run = ws.add_project("p").add_experiment("e").add_run(params={"t": 1})
    with run.start():
        pass
    return ws


def _levels(root: Path) -> dict[str, Path]:
    experiment = root / "projects" / "p" / "experiments" / "e"
    return {
        "workspace": root,
        "project": root / "projects" / "p",
        "experiment": experiment,
        "run": next((experiment / "runs").iterdir()),
    }


def test_every_level_holds_its_own_record_lock(lab: Workspace) -> None:
    for level, directory in _levels(Path(str(lab.root))).items():
        assert (directory / ".molab" / RECORD_LOCK).is_file(), level


def test_the_attempt_locks_are_the_runs_and_the_workspace_keeps_none(lab: Workspace) -> None:
    root = Path(str(lab.root))
    run = _levels(root)["run"]
    names = {path.name for path in (run / ".molab").iterdir()}
    assert {"executions.create.lock", "e01.state.lock", "e01.seal.lock"} <= names
    assert not (root / ".molab" / "locks").exists()
    assert not (root / ".molab" / "runs").exists()


def test_the_node_cache_moves_with_the_run(lab: Workspace) -> None:
    run = lab.get_project("p").get_experiment("e").list_runs()[0]
    cache = run.machine_dir() / "cache"
    cache.mkdir(parents=True)
    (cache / "entry.json").write_text("{}")
    experiment = _levels(Path(str(lab.root)))["experiment"]
    moved = experiment.parent / "e-moved"

    shutil.move(experiment, moved)

    assert (
        moved / "runs" / Path(str(run.run_dir)).name / ".molab" / "cache" / "entry.json"
    ).is_file()


def test_the_tree_with_its_machine_dirs_is_legal(lab: Workspace) -> None:
    report = lab.validate()
    assert report.ok, report.violations


@pytest.mark.parametrize("level", ["workspace", "project", "experiment", "run"])
def test_a_write_into_any_levels_machine_dir_is_refused(lab: Workspace, level: str) -> None:
    target = _levels(Path(str(lab.root)))[level] / ".molab" / "x.json"
    verdict = check_path(target, "write", "{}")
    assert verdict.allowed is False
    assert verdict.rule == "path.machine"


def test_an_export_leaves_out_every_machine_dir(lab: Workspace, tmp_path: Path) -> None:
    from molab.services.ro_crate import export_ro_crate

    experiment = lab.get_project("p").get_experiment("e")
    with zipfile.ZipFile(export_ro_crate(experiment, tmp_path / "x.zip")) as archive:
        names = archive.namelist()
    assert names
    assert not [name for name in names if ".molab" in name.split("/")]


def test_machine_dir_does_no_io(tmp_path: Path) -> None:
    assert machine_dir(tmp_path / "nowhere") == tmp_path / "nowhere" / ".molab"
    assert not (tmp_path / "nowhere").exists()


def test_a_lock_for_a_tree_molab_cannot_lock_lives_under_the_user_dir(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    # The type decides, not the place: make the local disk read as one molab cannot lock.
    monkeypatch.setattr("molab.workspace.machine.LocalFS", type("Other", (), {}))
    monkeypatch.setenv("HOME", str(tmp_path / "home"))
    remote_level = "/scratch/user/lab/projects/p"

    path = lock_path(LocalFS(), remote_level, "lock")

    assert path.is_relative_to(tmp_path / "home" / ".molcrafts" / ".molab" / "locks")
    assert not Path(remote_level).exists()
