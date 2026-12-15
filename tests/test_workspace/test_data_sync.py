"""Records through git, bytes through the data remote (G14).

Two machines share a workspace: A pushes, B clones and pulls. Git carries
every record (an asset's record names its digest) and the data remote carries
the bytes git leaves out, the way DVC pairs git with a content store.
"""

from __future__ import annotations

import json
import shutil
import subprocess
from pathlib import Path

import pytest
from typer.testing import CliRunner

import molab.cli
from molab.workspace import Workspace
from molab.workspace.data_sync import (
    asset_states,
    changed_evidence,
    data_store_of,
    fetch_assets,
    pull_workspace,
    push_assets,
    push_workspace,
    set_data_remote,
    stale_runs,
)
from molab.workspace.history import GitHistory, HistoryRemoteError

pytestmark = pytest.mark.skipif(shutil.which("git") is None, reason="git not on PATH")


def _git(*args: str, cwd: Path | None = None) -> None:
    subprocess.run(["git", *args], cwd=cwd, check=True, capture_output=True)


@pytest.fixture
def machines(tmp_path: Path) -> dict[str, Path]:
    """A's workspace with history and a data remote, plus a bare git origin."""
    origin = tmp_path / "origin.git"
    _git("init", "--bare", "-b", "main", "-q", str(origin))
    root = tmp_path / "a"
    ws = Workspace(root, name="lab")
    ws.materialize()
    assert GitHistory(root).init()
    set_data_remote(ws, str(tmp_path / "store"))
    source = tmp_path / "traj.csv"
    source.write_text("step,e\n0,-1.0\n")
    ws.add_project("p").import_asset("traj", source)
    return {"a": root, "origin": origin, "store": tmp_path / "store", "tmp": tmp_path}


def _clone(machines: dict[str, Path]) -> Workspace:
    b = machines["tmp"] / "b"
    _git("clone", "-q", str(machines["origin"]), str(b))
    return Workspace.load(b)


def _asset(ws: Workspace):
    return ws.get_project("p").assets.list()[0]


class TestRemote:
    def test_the_remote_is_in_the_record_and_must_be_absolute(
        self, machines: dict[str, Path]
    ) -> None:
        ws = Workspace.load(machines["a"])
        assert ws.metadata.data_remote == str(machines["store"])
        with pytest.raises(ValueError, match="absolute"):
            set_data_remote(ws, "relative/store")
        with pytest.raises(ValueError, match="not a compute target"):
            set_data_remote(ws, "@cluster")
        set_data_remote(ws, str(machines["tmp"] / "x" / ".." / "store"))
        assert ws.metadata.data_remote == str(machines["store"])
        set_data_remote(ws, None)
        assert data_store_of(Workspace.load(machines["a"])) is None


class TestPushAndClone:
    def test_a_clone_gets_the_records_and_fetches_the_bytes(
        self, machines: dict[str, Path]
    ) -> None:
        a = Workspace.load(machines["a"])
        result = push_workspace(a, str(machines["origin"]))
        assert result.data is not None and result.data.objects == 1

        b = _clone(machines)
        (state,) = asset_states(b, data_store_of(b))
        assert state.state == "missing"  # git left the payload out
        assert state.pushed is True

        report = fetch_assets(b, data_store_of(b))  # type: ignore[arg-type]

        assert report.fetched == 1
        assert [s.state for s in asset_states(b)] == ["ok"]
        assert state.path.read_text() == "step,e\n0,-1.0\n"

    def test_a_second_push_sends_nothing_new(self, machines: dict[str, Path]) -> None:
        a = Workspace.load(machines["a"])
        store = data_store_of(a)
        assert store is not None
        push_assets(a, store)
        assert push_assets(a, store).objects == 0

    def test_bytes_go_to_the_remote_before_git_is_pushed(
        self, machines: dict[str, Path], tmp_path: Path
    ) -> None:
        a = Workspace.load(machines["a"])
        with pytest.raises(HistoryRemoteError):
            push_workspace(a, str(tmp_path / "no-such.git"))
        assert asset_states(a, data_store_of(a))[0].pushed is True

    def test_a_pull_brings_the_new_version_of_an_asset(
        self, machines: dict[str, Path], tmp_path: Path
    ) -> None:
        a = Workspace.load(machines["a"])
        push_workspace(a, str(machines["origin"]))
        b = _clone(machines)
        fetch_assets(b, data_store_of(b))  # type: ignore[arg-type]

        newer = tmp_path / "traj2.csv"
        newer.write_text("step,e\n0,-2.0\n")
        a.get_project("p").assets.replace_bytes(_asset(a).id, newer)
        push_workspace(a, str(machines["origin"]))

        result = pull_workspace(b, str(machines["origin"]))

        assert result.data is not None and result.data.fetched == 1
        assert asset_states(Workspace.load(b.root))[0].path.read_text() == "step,e\n0,-2.0\n"


class TestFetch:
    def test_bytes_changed_here_are_kept_unless_forced(self, machines: dict[str, Path]) -> None:
        a = Workspace.load(machines["a"])
        store = data_store_of(a)
        assert store is not None
        push_assets(a, store)
        (state,) = asset_states(a)
        state.path.write_text("edited by hand")

        kept = fetch_assets(a, store)
        assert kept.fetched == 0 and [k.asset.id for k in kept.kept] == [state.asset.id]
        assert state.path.read_text() == "edited by hand"

        forced = fetch_assets(a, store, force=True)
        assert forced.fetched == 1
        assert state.path.read_text() == "step,e\n0,-1.0\n"

    def test_checking_out_an_old_record_fetches_its_old_bytes(
        self, machines: dict[str, Path], tmp_path: Path
    ) -> None:
        a = Workspace.load(machines["a"])
        root = machines["a"]
        push_workspace(a, str(machines["origin"]))
        old = subprocess.run(
            ["git", "rev-parse", "HEAD"], cwd=root, capture_output=True, text=True, check=True
        ).stdout.strip()
        newer = tmp_path / "traj2.csv"
        newer.write_text("step,e\n0,-2.0\n", encoding="utf-8")
        a.get_project("p").assets.replace_bytes(_asset(a).id, newer)
        push_workspace(a, str(machines["origin"]))

        _git("checkout", old, "--", "projects/p/assets", cwd=root)
        back = Workspace.load(root)
        (state,) = asset_states(back, data_store_of(back))
        assert state.state == "outdated"  # the newer bytes are safe in the remote

        report = fetch_assets(back, data_store_of(back))  # type: ignore[arg-type]

        assert report.fetched == 1 and not report.kept
        assert state.path.read_text(encoding="utf-8") == "step,e\n0,-1.0\n"

    def test_bytes_the_remote_never_had_are_reported(self, machines: dict[str, Path]) -> None:
        a = Workspace.load(machines["a"])
        (state,) = asset_states(a)
        state.path.unlink()

        report = fetch_assets(a, data_store_of(a))  # type: ignore[arg-type]

        assert [x.asset.id for x in report.absent] == [state.asset.id]

    def test_an_unknown_asset_id_is_refused(self, machines: dict[str, Path]) -> None:
        a = Workspace.load(machines["a"])
        with pytest.raises(KeyError, match="no asset"):
            fetch_assets(a, data_store_of(a), asset_ids=("nope",))  # type: ignore[arg-type]


class TestStatus:
    def test_a_run_is_stale_once_its_input_is_replaced(
        self, machines: dict[str, Path], tmp_path: Path
    ) -> None:
        a = Workspace.load(machines["a"])
        asset = _asset(a)
        run = a.get_project("p").add_experiment("e").add_run(params={"t": 1}, inputs=(asset.id,))
        with run.start() as ctx:
            ctx.mark_succeeded()
        assert stale_runs(a) == []

        newer = tmp_path / "traj2.csv"
        newer.write_text("step,e\n0,-2.0\n")
        a.get_project("p").assets.replace_bytes(asset.id, newer)

        (stale,) = stale_runs(a)
        assert (stale.run.id, stale.execution_id, stale.asset_id) == (run.id, "e01", asset.id)
        assert stale.pinned == asset.content.digest != stale.current

    def test_rewritten_sealed_evidence_is_reported(self, machines: dict[str, Path]) -> None:
        a = Workspace.load(machines["a"])
        run = a.get_project("p").add_experiment("e").add_run(params={"t": 1})
        with run.start() as ctx:
            ctx.log("run").append("line")
            ctx.mark_succeeded()
        log = Path(str(run.run_dir)) / "executions" / "e01" / "run.log"
        log.write_bytes(b"X" * log.stat().st_size)  # same length, other bytes

        (found,) = changed_evidence(a)

        assert (found.run.id, found.execution_id, found.rel_path, found.state) == (
            run.id,
            "e01",
            "run.log",
            "changed",
        )

    def test_the_cli_reports_and_strict_fails(self, machines: dict[str, Path]) -> None:
        root = machines["a"]
        runner = CliRunner()
        clean = runner.invoke(molab.cli.app, ["history", "status", "--json", "-ws", str(root)])
        assert clean.exit_code == 0, clean.output
        assert json.loads(clean.output)["assets"][0]["state"] == "ok"  # unpushed

        strict = runner.invoke(molab.cli.app, ["history", "status", "--strict", "-ws", str(root)])
        assert strict.exit_code == 1
        assert "unpushed" in strict.output
