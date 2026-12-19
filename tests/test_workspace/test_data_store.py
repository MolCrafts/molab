"""The content-addressed data remote (G14, D1)."""

from __future__ import annotations

import json
from pathlib import Path

import pytest

from molab.workspace.asset_repository import content_ref
from molab.workspace.data_store import DataStore, DataStoreError
from molab.workspace.fs_local import LocalFS


@pytest.fixture
def store(tmp_path: Path) -> DataStore:
    return DataStore(LocalFS(), str(tmp_path / "remote"))


def _file(path: Path, text: str) -> Path:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(text, encoding="utf-8")
    return path


def test_a_file_goes_in_by_digest_and_comes_back(store: DataStore, tmp_path: Path) -> None:
    source = _file(tmp_path / "a" / "data.csv", "x,y\n1,2\n")
    ref = content_ref(LocalFS(), source)

    assert store.push(source, ref) == ref.size
    hexdigest = ref.digest.removeprefix("sha256:")
    assert (tmp_path / "remote" / "sha256" / hexdigest[:2] / hexdigest[2:]).is_file()
    assert store.push(source, ref) == 0  # already there

    dest = tmp_path / "b" / "data.csv"
    assert store.fetch(ref, dest) == ref.size
    assert dest.read_text() == "x,y\n1,2\n"


def test_a_directory_is_a_manifest_and_one_object_per_file(
    store: DataStore, tmp_path: Path
) -> None:
    tree = tmp_path / "tree"
    _file(tree / "a.txt", "same")
    _file(tree / "sub" / "b.txt", "same")
    _file(tree / "sub" / "c.txt", "other")
    ref = content_ref(LocalFS(), tree)

    sent = store.push(tree, ref)

    assert sent == len("same") + len("other")  # identical bytes are stored once
    assert store.has(ref)
    dest = tmp_path / "restored"
    store.fetch(ref, dest)
    assert content_ref(LocalFS(), dest) == ref
    assert not [p for p in tmp_path.iterdir() if p.name.startswith(".restored")]


def test_bytes_that_are_not_their_record_are_refused(store: DataStore, tmp_path: Path) -> None:
    source = _file(tmp_path / "data.csv", "one")
    ref = content_ref(LocalFS(), source)
    source.write_text("two")

    with pytest.raises(DataStoreError, match="its record says"):
        store.push(source, ref)
    assert not store.has(ref)


def test_a_corrupt_object_never_reaches_its_destination(store: DataStore, tmp_path: Path) -> None:
    source = _file(tmp_path / "data.csv", "good")
    ref = content_ref(LocalFS(), source)
    store.push(source, ref)
    Path(store.object_path(ref.digest)).write_text("evil", encoding="utf-8")
    dest = _file(tmp_path / "out" / "data.csv", "local")

    with pytest.raises(DataStoreError, match="holds"):
        store.fetch(ref, dest)

    assert dest.read_text() == "local"
    assert [p.name for p in dest.parent.iterdir()] == ["data.csv"]


def test_a_manifest_cannot_write_outside_its_directory(store: DataStore, tmp_path: Path) -> None:
    tree = tmp_path / "tree"
    _file(tree / "a.txt", "a")
    ref = content_ref(LocalFS(), tree)
    store.push(tree, ref)
    manifest = Path(store.manifest_path(ref.digest))
    data = json.loads(manifest.read_text(encoding="utf-8"))
    data["files"][0]["path"] = "../escape.txt"
    manifest.write_text(json.dumps(data), encoding="utf-8")

    with pytest.raises(DataStoreError, match="outside"):
        store.fetch(ref, tmp_path / "restored")

    assert not (tmp_path / "escape.txt").exists()


def test_a_missing_object_is_named(store: DataStore, tmp_path: Path) -> None:
    ref = content_ref(LocalFS(), _file(tmp_path / "x", "x"))
    with pytest.raises(DataStoreError, match="has no"):
        store.fetch(ref, tmp_path / "y")


def test_a_malformed_digest_is_refused(store: DataStore) -> None:
    with pytest.raises(DataStoreError, match="not a sha256 digest"):
        store.object_path("sha256:../../etc")
