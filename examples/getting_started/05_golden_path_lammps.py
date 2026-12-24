"""Golden path with a real solver — a LAMMPS Lennard-Jones liquid swept over temperature.

The same loop as ``04_golden_path.py``, with LAMMPS doing the science:

1. A workspace, a project and an experiment.
2. One task, ``simulate``: writes a LAMMPS input into its working directory
   (``out/simulate/``), runs ``lmp``, and registers two files as evidence —
   ``log.lammps`` and ``result.json``, which LAMMPS itself writes with
   ``print … file``, so no solver format is parsed here.
3. A sweep over temperature, one tracked run per value.
4. The records, then a ``Finding`` pinned to the hottest run's potential
   energy (``molab:asset/<id>#/pe``).
5. ``molab check tree``'s rules: the workspace is still legal.

500 atoms, 1000 steps of equilibration and 2000 averaged, NVT, reduced units:
a few seconds per run. Needs a LAMMPS binary: ``$MOLAB_LMP``, else the first of
``lmp`` / ``lmp_serial`` / ``lmp_mpi`` on ``PATH``; without one the example
says so and exits.

Run directly::

    python examples/getting_started/05_golden_path_lammps.py
"""

from __future__ import annotations

import json
import os
import shutil
import subprocess
import sys
import tempfile
from pathlib import Path

import molab
from molab.knowledge import Finding
from molab.workflow import TaskContext, Workflow

TEMPERATURES: tuple[float, ...] = (0.8, 1.2, 1.6)
BINARIES = ("lmp", "lmp_serial", "lmp_mpi")

#: LJ liquid at the triple-point density; ``${T}`` comes from ``-var T``.
INPUT = """\
units lj
atom_style atomic
lattice fcc 0.8442
region box block 0 5 0 5 0 5
create_box 1 box
create_atoms 1 box
mass 1 1.0
velocity all create ${T} 87287 loop geom
pair_style lj/cut 2.5
pair_coeff 1 1 1.0 1.0 2.5
neighbor 0.3 bin
fix nvt all nvt temp ${T} ${T} 0.5
thermo 500
run 1000
reset_timestep 0
variable pe equal pe
variable press equal press
fix avg all ave/time 10 200 2000 v_pe v_press
run 2000
print \"\"\"{"temperature": ${T}, "pe": $(f_avg[1]), "press": $(f_avg[2])}\"\"\" file result.json
"""


def find_lammps() -> str | None:
    """The LAMMPS binary to run, or ``None`` when there is none."""
    chosen = os.environ.get("MOLAB_LMP")
    if chosen:
        return chosen
    return next((path for name in BINARIES if (path := shutil.which(name))), None)


def build_workflow(lmp: str) -> Workflow:
    wf = Workflow(name="lj-liquid")

    @wf.task
    def simulate(ctx: TaskContext, temperature: float) -> dict[str, float]:
        """Run LAMMPS at *temperature*; register its log and its result."""
        workdir = Path(ctx.workdir)
        workdir.mkdir(parents=True, exist_ok=True)
        (workdir / "in.lj").write_text(INPUT)
        subprocess.run(
            [lmp, "-in", "in.lj", "-var", "T", str(temperature), "-screen", "none"],
            cwd=workdir,
            check=True,
        )
        ctx.register(workdir / "log.lammps", title="lammps-log")
        ctx.register(workdir / "result.json", title="lj-result")
        return json.loads((workdir / "result.json").read_text())

    return wf


def run_golden_path(root: Path, lmp: str) -> dict[str, object]:
    """Walk the whole path under *root* with *lmp*; return what a test checks."""
    ws = molab.Workspace(root, name="golden-path-lammps")
    ws.materialize()
    exp = ws.add_project("lj").add_experiment("liquid-temperature")

    summary = exp.sweep(build_workflow(lmp), params={"temperature": list(TEMPERATURES)}).execute()
    records = sorted(summary.to_records(), key=lambda row: row["temperature"])
    for row in records:
        result = row["simulate"]
        print(f"T*={row['temperature']}: <PE>/N={result['pe']:+.3f}  <P>={result['press']:+.3f}")

    cold, hot = records[0], records[-1]
    run = exp.get_run(str(hot["run_id"]))
    finding = Finding.harvest(
        run,
        created_by="golden-path-lammps",
        narrative=(
            f"Heating the LJ liquid from T* = {cold['temperature']} to {hot['temperature']} "
            f"raises the potential energy per atom from {cold['simulate']['pe']:+.3f} "
            f"to {hot['simulate']['pe']:+.3f} (500 atoms, rho* = 0.8442, rc = 2.5)."
        ),
        results={"pe": hot["simulate"]["pe"]},
    )

    from molab.services.workspace_check import check_tree

    verdict = check_tree(root)
    print(f"finding: {finding.path}")
    print(f"check tree: {verdict.reason}")
    return {"records": records, "finding": finding, "allowed": verdict.allowed}


if __name__ == "__main__":
    binary = find_lammps()
    if binary is None:
        print(f"no LAMMPS binary: set MOLAB_LMP or put one of {BINARIES} on PATH")
        sys.exit(0)
    run_golden_path(Path(tempfile.mkdtemp(prefix="molab-golden-lammps-")), binary)
