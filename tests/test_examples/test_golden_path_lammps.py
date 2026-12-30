"""The LAMMPS golden path runs end to end (G7, optional variant).

``examples/getting_started/05_golden_path_lammps.py``: a temperature sweep of
an LJ liquid in LAMMPS, its log and result registered, a Finding pinned to the
hottest run's potential energy, and a tree that still conforms. A real solver
subprocess, so ``integration``; skipped where no LAMMPS binary is found.
"""

from __future__ import annotations

import importlib.util
from pathlib import Path
from types import ModuleType

import pytest

from molab import frontmatter

EXAMPLE = (
    Path(__file__).resolve().parents[2]
    / "examples"
    / "getting_started"
    / "05_golden_path_lammps.py"
)


def _load() -> ModuleType:
    spec = importlib.util.spec_from_file_location("golden_path_lammps", EXAMPLE)
    assert spec is not None and spec.loader is not None
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


GOLDEN = _load()
LMP = GOLDEN.find_lammps()


@pytest.mark.integration
@pytest.mark.skipif(LMP is None, reason="no LAMMPS binary (MOLAB_LMP, lmp, lmp_serial, lmp_mpi)")
def test_the_lammps_golden_path_ends_in_an_anchored_finding(tmp_path: Path) -> None:
    from molab.workspace import Workspace
    from molab.workspace.asset_repository import assets_produced_by

    out = GOLDEN.run_golden_path(tmp_path / "lab", LMP)

    records = out["records"]
    assert [row["status"] for row in records] == ["succeeded"] * len(GOLDEN.TEMPERATURES)
    energies = [row["simulate"]["pe"] for row in records]
    assert energies == sorted(energies)  # a hotter liquid sits higher on the potential
    assert all(-7.0 < pe < -4.0 for pe in energies)

    ws = Workspace.load(tmp_path / "lab")
    for row in records:
        run = ws.get_project("lj").get_experiment("liquid-temperature").get_run(row["run_id"])
        titles = sorted(
            a.title for a in assets_produced_by(ws, run.executions[-1].id, run_id=run.id)
        )
        assert titles == ["lammps-log", "lj-result"]

    meta, body = frontmatter.split(Path(out["finding"].path).read_text(encoding="utf-8"))
    assert meta["class"] == "Finding"
    assert "#/pe)" in body
    assert out["allowed"] is True
