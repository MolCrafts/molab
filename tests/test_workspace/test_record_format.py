"""The on-disk format has no version stamp: the shape is the format.

Before 1.0 a format change is breaking. A record an older molab wrote is
refused because it does not validate (every record model forbids an unknown
key), and the error names the file and the key.
"""

from __future__ import annotations

import json
from pathlib import Path

import pytest

from molab import frontmatter
from molab.workspace import Workspace
from molab.workspace.errors import WorkspaceFormatError


def _seed(root: Path) -> Workspace:
    ws = Workspace(root=root, name="Lab")
    run = ws.add_project("p").add_experiment("e", params={"lr": 1e-3}).add_run()
    with run.start() as ctx:
        ctx.register({"loss": 0.1}, title="metrics.json")
    return ws


def _records(root: Path) -> list[Path]:
    found = [*root.rglob("index.md"), *root.rglob("execution.json"), *root.rglob("asset.json")]
    return [p for p in found if ".molab" not in p.parts and "knowledges" not in p.parts]


def _canonical(path: Path) -> dict:
    text = path.read_text(encoding="utf-8")
    return json.loads(text) if path.suffix == ".json" else frontmatter.split(text)[0]


def _add_key(path: Path, key: str, value: object) -> None:
    if path.suffix == ".json":
        path.write_text(
            json.dumps({**json.loads(path.read_text(encoding="utf-8")), key: value}),
            encoding="utf-8",
        )
        return
    head, body = frontmatter.split(path.read_text(encoding="utf-8"))
    path.write_text(frontmatter.dump({**head, key: value}, body), encoding="utf-8")


def test_no_record_carries_a_version_stamp(tmp_path: Path) -> None:
    root = tmp_path / "lab"
    _seed(root)
    records = _records(root)
    assert {p.name for p in records} == {"index.md", "execution.json", "asset.json"}
    for path in records:
        assert "schema_version" not in _canonical(path), path


@pytest.mark.parametrize("level", ["project", "experiment", "run"])
def test_a_record_an_older_molab_stamped_is_refused_naming_the_key(
    tmp_path: Path, level: str
) -> None:
    root = tmp_path / "lab"
    ws = _seed(root)
    project = root / "projects" / "p"
    record = {
        "project": project / "index.md",
        "experiment": project / "experiments" / "e" / "index.md",
        "run": next((project / "experiments" / "e" / "runs").iterdir()) / "index.md",
    }[level]
    _add_key(record, "schema_version", 6)
    with pytest.raises(WorkspaceFormatError, match="schema_version") as caught:
        reopened = Workspace.load(root)
        experiment = reopened.get_project("p").get_experiment("e")
        experiment.list_runs()
    assert str(record.parent) in str(caught.value) or record.parent.name in str(caught.value)
    del ws


def test_the_workspace_record_with_an_unknown_key_is_refused(tmp_path: Path) -> None:
    root = tmp_path / "lab"
    _seed(root)
    _add_key(root / "index.md", "schema_version", 6)
    with pytest.raises(WorkspaceFormatError, match="schema_version"):
        Workspace.load(root)


def test_an_asset_record_with_an_unknown_key_is_refused(tmp_path: Path) -> None:
    root = tmp_path / "lab"
    _seed(root)
    (asset,) = root.rglob("asset.json")
    _add_key(asset, "schema_version", 6)
    experiment = Workspace.load(root).get_project("p").get_experiment("e")
    with pytest.raises(WorkspaceFormatError, match="schema_version"):
        experiment.assets.list()
