"""``molab experiment export --format ro-crate`` (G8).

Built on the golden path, so the crate has what a real experiment has: runs
with parameters, attempts that registered assets, and a Finding.
"""

from __future__ import annotations

import importlib.util
import json
import zipfile
from pathlib import Path
from typing import Any

import pytest
from typer.testing import CliRunner

from molab.cli import app
from molab.services.ro_crate import METADATA_FILENAME, RO_CRATE_PROFILE, export_ro_crate

EXAMPLE = Path(__file__).resolve().parents[2] / "examples" / "getting_started" / "04_golden_path.py"


@pytest.fixture(scope="module")
def lab(tmp_path_factory: pytest.TempPathFactory) -> Path:
    spec = importlib.util.spec_from_file_location("golden_path_for_crate", EXAMPLE)
    assert spec is not None and spec.loader is not None
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    root = tmp_path_factory.mktemp("crate") / "lab"
    module.run_golden_path(root)
    return root


def _experiment(lab: Path):
    from molab.workspace import Workspace

    return Workspace.load(lab).get_project("ising").get_experiment("chain-temperature")


def _graph(crate: Path) -> tuple[dict[str, dict[str, Any]], list[str]]:
    with zipfile.ZipFile(crate) as archive:
        names = archive.namelist()
        metadata = json.loads(archive.read(METADATA_FILENAME))
    assert metadata["@context"] == f"{RO_CRATE_PROFILE}/context"
    return {entity["@id"]: entity for entity in metadata["@graph"]}, names


def test_the_crate_holds_the_experiment_and_describes_it(lab: Path, tmp_path: Path) -> None:
    experiment = _experiment(lab)
    graph, names = _graph(export_ro_crate(experiment, tmp_path / "x.zip"))

    assert graph[METADATA_FILENAME]["conformsTo"] == {"@id": RO_CRATE_PROFILE}
    root = graph["./"]
    assert root["@type"] == "Dataset" and root["identifier"] == f"molab:experiment/{experiment.id}"
    parts = {part["@id"] for part in root["hasPart"]}
    files = {name for name in names if name != METADATA_FILENAME}
    assert files <= parts  # every packed file is described

    actions = [e for e in graph.values() if e["@type"] == "CreateAction"]
    assert len(actions) == 3
    for action in actions:
        assert action["actionStatus"] == "http://schema.org/CompletedActionStatus"
        assert action["identifier"].startswith(f"molab:experiment/{experiment.id}/run/")
        produced = [graph[r["@id"]] for r in action["result"]]
        assert sorted(a["name"] for a in produced) == ["comparison", "energy-trace"]
        assert all(a["identifier"].startswith("molab:asset/") and a["sha256"] for a in produced)
        (param,) = [graph[o["@id"]] for o in action["object"] if "/param/" in o["@id"]]
        assert param["name"] == "temperature"

    findings = [e for e in graph.values() if e.get("additionalType") == "Finding"]
    assert len(findings) == 1 and findings[0]["@id"] in files


def test_the_cli_writes_the_crate(lab: Path, tmp_path: Path) -> None:
    dest = tmp_path / "out.zip"
    result = CliRunner().invoke(
        app,
        [
            "experiment",
            "export",
            "-p",
            "ising",
            "-e",
            "chain-temperature",
            "-o",
            str(dest),
            "-ws",
            str(lab),
        ],
    )
    assert result.exit_code == 0, result.output
    assert zipfile.is_zipfile(dest)


def test_scratch_stays_out_of_the_crate(lab: Path, tmp_path: Path) -> None:
    experiment = _experiment(lab)
    scratch = Path(str(experiment.resolve())) / "scratch"
    scratch.mkdir(exist_ok=True)
    (scratch / "try.py").write_text("print('quick test')\n")
    _unused, names = _graph(export_ro_crate(experiment, tmp_path / "x.zip"))
    assert not [name for name in names if name.startswith("scratch/")]


def test_a_destination_inside_the_experiment_is_refused(lab: Path) -> None:
    experiment = _experiment(lab)
    with pytest.raises(ValueError, match="inside the experiment"):
        export_ro_crate(experiment, Path(str(experiment.resolve())) / "self.zip")


def test_a_destination_spelled_through_a_symlink_is_still_refused(
    lab: Path, tmp_path: Path
) -> None:
    experiment = _experiment(lab)
    alias = tmp_path / "alias"
    alias.symlink_to(Path(str(experiment.resolve())), target_is_directory=True)
    with pytest.raises(ValueError, match="inside the experiment"):
        export_ro_crate(experiment, alias / "inside.zip")
    assert not (Path(str(experiment.resolve())) / "inside.zip").exists()


def test_an_unwritable_destination_is_an_error_message_and_leaves_nothing(
    lab: Path, tmp_path: Path
) -> None:
    dest = tmp_path / "missing-dir" / "x.zip"
    result = CliRunner().invoke(
        app,
        [
            "experiment",
            "export",
            "-p",
            "ising",
            "-e",
            "chain-temperature",
            "-o",
            str(dest),
            "-ws",
            str(lab),
        ],
    )
    assert result.exit_code == 1
    assert "cannot write" in result.output
    assert result.exception is None or isinstance(result.exception, SystemExit)
    assert not dest.parent.exists()


def test_a_symlink_at_the_destination_is_written_through_not_replaced(
    lab: Path, tmp_path: Path
) -> None:
    """A link inside the experiment that points outside: the zip goes to the
    target, nothing lands in the experiment, and the link stays a link."""
    experiment = _experiment(lab)
    root = Path(str(experiment.resolve()))
    outside = tmp_path / "real.zip"
    link = root / "link.zip"
    link.symlink_to(outside)
    try:
        written = export_ro_crate(experiment, link)
        assert written == outside.resolve()
        assert zipfile.is_zipfile(outside)
        assert link.is_symlink()
        assert not [p for p in root.iterdir() if p.name.endswith(".partial")]
    finally:
        link.unlink()
