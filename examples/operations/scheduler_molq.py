"""How ``--scheduler slurm --cluster hpc`` composes a ``SubmitHandler``.

Matches ``docs/en/guide/molq.md``.

This example is explanatory rather than executable on its own: actual
submission requires a live scheduler. The code here builds the same
``SubmitHandler`` object that ``molab run --scheduler slurm --cluster hpc``
would build for the registered molq destination ``hpc``, prints the worker command it would submit for a given run's
QUEUED attempt, and prints the normalised executor metadata that is
recorded on that attempt's Execution record
(``executions/e01/execution.json``).

Run directly::

    python examples/operations/scheduler_molq.py

For a real cluster submission, use the CLI::

    molab run train.py --scheduler slurm --cluster hpc \\
        --partition gpu --gpus 1 --cpus 8 --time 4h
"""

from __future__ import annotations

import sys
import tempfile
from pathlib import Path

import molab as me
from molab.plugins.submit_molq.metadata import (
    build_executor_info,
    supported_schedulers,
)
from molab.plugins.submit_molq.submit import SubmitHandler


def main() -> None:
    print(f"installed molq backends: {supported_schedulers()}\n")

    root = Path(tempfile.mkdtemp(prefix="molab-molq-"))
    ws = me.Workspace(root, name="molq-demo")
    project = ws.add_project("demo")
    exp = project.add_experiment("train")
    run = exp.add_run(params={"seed": 0})

    # The CLI composes this same object from --scheduler/--cluster/--cpus/--gpus/… .
    # ``cluster`` names a registered molq destination; a handler without one is refused.
    # Demonstration only; the CLI builds and uses this handler at submit time.
    _handler = SubmitHandler(
        scheduler="slurm",
        cluster="hpc",
        resources={"cpus": 8, "gpus": 1, "mem": "32G", "time": "4h"},
        scheduling={"queue": "gpu", "account": "myacct"},
    )

    # The worker command the plugin would submit for this run.
    cmd = [sys.executable, "-m", "molab.cli", "execute", str(run.run_dir), "--execution-id", "e01"]
    print("the plugin would submit:")
    print(f"  argv = {cmd}")

    # Normalised executor metadata, recorded as the Execution's ``executor``.
    executor_info = build_executor_info(
        scheduler="slurm",
        cluster_name="hpc",
        job_id="fake-0001",
        scheduler_job_id="slurm-123456",
    )
    print(f'\nrun.execution("e01").executor = {executor_info}')


if __name__ == "__main__":
    main()
