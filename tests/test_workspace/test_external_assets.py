"""Linked bytes stay outside the workspace throughout the asset lifecycle."""

import json
import os
from pathlib import Path

import pytest

from molab.workspace import ExternalOrigin, Workspace
from molab.workspace.asset_repository import external_status, payload_path_for
from molab.workspace.data_sync import asset_states
from molab.workspace.errors import WorkspaceFormatError


def test_record_only_and_shared_identity(tmp_path: Path) -> None:
    ws = Workspace(tmp_path / "lab")
    project = ws.add_project("p")
    path = tmp_path / "data"
    path.mkdir()
    (path / ".sample").write_bytes(b"abc")
    asset = project.link_asset("raw", path)
    assert isinstance(asset.origin, ExternalOrigin)
    slot = Path(project.assets.assets_dir) / "raw"
    record = slot / "asset.json"
    assert list(slot.iterdir()) == [record]
    raw = json.loads(record.read_text())
    assert "file" not in raw
    assert raw["origin"]["files"] == {
        ".sample": {"size": 3, "mtime_ns": (path / ".sample").stat().st_mtime_ns}
    }
    assert payload_path_for(ws, asset.id) == str(path)
    assert project.import_asset("raw", path) == asset
    assert ws.assets.link_asset("other", path) == asset
    assert asset_states(ws) == []
    with pytest.raises(ValueError, match="asset link"):
        project.assets.replace_bytes(asset.id, path)
    with pytest.raises(ValueError, match="absolute"):
        project.link_asset("relative", "data")
    record.write_text(json.dumps({**raw, "file": "payload"}))
    with pytest.raises(WorkspaceFormatError):
        project.assets.get(asset.id)


def test_import_first_and_slot_changes(tmp_path: Path) -> None:
    project = Workspace(tmp_path / "lab").add_project("p")
    path = tmp_path / "original"
    path.write_text("one")
    imported = project.import_asset("raw", path)
    assert project.link_asset("raw", path) == imported
    assert project.link_asset("alias", path) == imported
    path.write_text("two")
    linked = project.link_asset("raw", path)
    assert linked.id == imported.id and linked.file is None
    assert list((Path(project.assets.assets_dir) / "raw").glob("payload*")) == []
    path.write_text("three")
    copied = project.import_asset("raw", path)
    assert copied.id == linked.id and copied.file == "payload"
    assert path.read_text() == "three"


@pytest.mark.parametrize("change", ["size", "mtime", "removed", "added"])
def test_member_drift_refuses_start(tmp_path: Path, change: str) -> None:
    project = Workspace(tmp_path / "lab").add_project("p")
    tree = tmp_path / "tree"
    member = tree / "sub" / "data"
    member.parent.mkdir(parents=True)
    member.write_text("abc")
    asset = project.link_asset("trajectory", tree)
    assert isinstance(asset.origin, ExternalOrigin)
    run = project.add_experiment("exp").add_run(inputs=(asset.id,))
    if change == "size":
        member.write_text("larger")
    elif change == "mtime":
        os.utime(member, ns=(0, member.stat().st_mtime_ns + 10**9))
        assert project.assets.verify(asset.id) == asset.content
    elif change == "removed":
        member.unlink()
    else:
        member = tree / "new"
        member.touch()
    status = "missing" if change == "removed" else "changed"
    assert external_status(asset.origin, project.workspace.fs) == (status, str(member))
    with pytest.raises(ValueError, match="trajectory") as exc, run.start():
        pytest.fail("drifted inputs reached the body")
    assert str(member) in str(exc.value) and asset.id in str(exc.value)
    assert not run.executions
    refreshed = project.link_asset("trajectory", tree)
    assert refreshed.id == asset.id
    assert run.asset_path(asset.id) == str(tree)


def test_verify_detects_same_stat_change_without_rewriting(tmp_path: Path) -> None:
    project = Workspace(tmp_path / "lab").add_project("p")
    path = tmp_path / "data"
    path.write_bytes(b"abc")
    asset = project.link_asset("raw", path)
    mtime = path.stat().st_mtime_ns
    path.write_bytes(b"xyz")
    os.utime(path, ns=(mtime, mtime))
    assert project.assets.payload_path(asset.id) == str(path)
    with pytest.raises(ValueError, match=asset.content.digest):
        project.assets.verify(asset.id)
    assert project.assets.get(asset.id) == asset
    new = project.link_asset("raw", path)
    assert new.id == asset.id and new.content != asset.content


def test_link_streams_once_and_resolution_only_stats(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    from molab.fs import LocalFS

    source = tmp_path / "source"
    source.write_bytes(b"sample")
    project = Workspace(tmp_path / "lab").add_project("p")
    original = LocalFS.open
    reads = []

    def observe(path, mode="r", encoding="utf-8"):
        if Path(path) == source:
            reads.append(mode)
        return original(path, mode, encoding)

    monkeypatch.setattr(LocalFS, "open", staticmethod(observe))
    asset = project.link_asset("sample", source)
    assert reads == ["rb"]
    run = project.add_experiment("exp").add_run(inputs=(asset.id,))
    with run.start():
        assert run.asset_path(asset.id) == str(source)
    assert reads == ["rb"]
    assert project.assets.verify(asset.id) == asset.content
    assert reads == ["rb", "rb"]
