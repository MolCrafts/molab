"""Golden path — from a parameter sweep to a checked, evidence-anchored finding.

A 1D Ising chain (J = 1, periodic) sampled by Metropolis Monte Carlo at three
temperatures. The infinite chain has an exact energy per spin, -tanh(1/T), so
the result can be checked, not just plotted. Pure Python, about a second.

1. A workspace, a project and an experiment.
2. A two-task workflow: ``simulate`` samples the chain and registers its
   energy trace; ``compare`` measures the error against the exact value and
   registers that comparison. Both files become assets of the experiment.
3. A sweep over temperature: one tracked run per value, executed locally.
4. The records, the registered traces, and the worst run.
5. A ``Finding`` harvested from that run. Its number must be a point in an
   asset the run registered (here ``abs_error`` in ``comparison``), so the
   claim cites its evidence rather than restating a value.
6. ``molab check tree``'s rules: the workspace is still legal.

Run directly::

    python examples/getting_started/04_golden_path.py
"""

from __future__ import annotations

import math
import random
import tempfile
from pathlib import Path

import molab
from molab.knowledge import Finding
from molab.workflow import TaskContext, Workflow
from molab.workspace.asset_repository import assets_produced_by

TEMPERATURES: tuple[float, ...] = (0.5, 1.0, 2.0)
SPINS = 64
SWEEPS = 400
BURN_IN = 100


def exact_energy(temperature: float) -> float:
    """Energy per spin of the infinite 1D Ising chain (J = 1)."""
    return -math.tanh(1.0 / temperature)


def build_workflow() -> Workflow:
    wf = Workflow(name="ising-1d")

    @wf.task
    def simulate(ctx: TaskContext, temperature: float, seed: int = 7) -> dict[str, float]:
        """Metropolis sampling; registers the energy trace, returns its mean."""
        rng = random.Random(seed)
        spins = [rng.choice((-1, 1)) for _ in range(SPINS)]
        trace: list[float] = []
        for _ in range(SWEEPS):
            for _ in range(SPINS):
                i = rng.randrange(SPINS)
                cost = 2 * spins[i] * (spins[i - 1] + spins[(i + 1) % SPINS])
                if cost <= 0 or rng.random() < math.exp(-cost / temperature):
                    spins[i] = -spins[i]
            energy = -sum(spins[i] * spins[(i + 1) % SPINS] for i in range(SPINS))
            trace.append(energy / SPINS)
        ctx.register({"temperature": temperature, "energy": trace}, title="energy-trace")
        sampled = trace[BURN_IN:]
        # A dict output binds by key: ``compare`` receives ``energy`` and
        # ``temperature`` (a run parameter reaches only the root task).
        return {"energy": sum(sampled) / len(sampled), "temperature": temperature}

    @wf.task(depends_on=["simulate"])
    def compare(ctx: TaskContext, energy: float, temperature: float) -> float:
        """Absolute error against the exact chain, registered as evidence."""
        error = abs(energy - exact_energy(temperature))
        comparison = {"energy": energy, "exact": exact_energy(temperature), "abs_error": error}
        ctx.register(comparison, title="comparison")
        return error

    return wf


def run_golden_path(root: Path) -> dict[str, object]:
    """Walk the whole path under *root*; return what a test or a reader checks."""
    ws = molab.Workspace(root, name="golden-path")
    ws.materialize()
    exp = ws.add_project("ising").add_experiment("chain-temperature")

    summary = exp.sweep(build_workflow(), params={"temperature": list(TEMPERATURES)}).execute()
    records = summary.to_records()
    for row in records:
        energy = row["simulate"]["energy"]
        print(f"T={row['temperature']}: <E>/N={energy:+.3f}  |error|={row['compare']:.3f}")

    worst = summary.max_by("compare")
    sampled = worst["simulate"]["energy"]
    run = exp.get_run(str(worst["run_id"]))
    traces = assets_produced_by(ws, run.executions[-1].id, run_id=run.id)
    finding = Finding.harvest(
        run,
        created_by="golden-path",
        narrative=(
            f"At T = {worst['temperature']} the sampled energy per spin is "
            f"{sampled:+.3f}, {worst['compare']:.3f} from the exact "
            f"{exact_energy(float(worst['temperature'])):+.3f}: the largest error of the sweep. "
            f"{SPINS} spins and {SWEEPS - BURN_IN} sweeps after burn-in."
        ),
        results={"abs_error": worst["compare"]},
    )

    from molab.services.workspace_check import check_tree

    verdict = check_tree(root)
    print(f"finding: {finding.path}")
    print(f"check tree: {verdict.reason}")
    return {
        "records": records,
        "traces": traces,
        "finding": finding,
        "allowed": verdict.allowed,
    }


if __name__ == "__main__":
    run_golden_path(Path(tempfile.mkdtemp(prefix="molab-golden-")))
