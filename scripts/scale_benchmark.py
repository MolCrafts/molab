"""G9 scale baseline: build a workspace of executed runs, then time the read paths.

    python scripts/scale_benchmark.py build /tmp/lab --experiments 10 --runs 1000
    python scripts/scale_benchmark.py measure /tmp/lab

``build`` sweeps a trivial one-task workflow, so every run has a real sealed
attempt (``execution.json``, journal, ``run.log``). ``measure`` times the CLI
verbs and server routes a person and the UI use on a large tree. Compare the
output with the baseline in ``.claude/specs/goal.md`` (G9) after a change to
how records are read or written.
"""

from __future__ import annotations

import argparse
import subprocess
import sys
import time
from pathlib import Path

#: Server routes timed by ``measure``; ``{p}`` / ``{e}`` / ``{r}`` are filled in.
ROUTES = (
    "/api/projects",
    "/api/projects/{p}/experiments",
    "/api/projects/{p}/experiments/{e}/runs",
    "/api/projects/{p}/experiments/{e}/runs/{r}",
    "/api/workspace/runs?limit=500",
    "/api/workspace/runs?limit=2000",
    "/api/workspace/validate",
)


def build(root: Path, experiments: int, runs: int) -> None:
    import molab
    from molab.workflow import Workflow

    wf = Workflow(name="trivial")

    @wf.task
    def double(i: int) -> int:
        return 2 * i

    ws = molab.Workspace(root, name=root.name)
    ws.materialize()
    project = ws.add_project("scale")
    started = time.perf_counter()
    for e in range(experiments):
        experiment = project.add_experiment(f"e{e}")
        t = time.perf_counter()
        summary = experiment.sweep(wf, params={"i": list(range(runs))}).execute()
        failed = sum(1 for row in summary.to_records() if row["status"] != "succeeded")
        print(f"e{e}: {runs} runs in {time.perf_counter() - t:.0f} s, {failed} failed", flush=True)
    print(f"built in {time.perf_counter() - started:.0f} s", flush=True)


def _cli(root: Path, *args: str) -> None:
    molab = str(Path(sys.executable).parent / "molab")
    where = [str(root)] if args[0] == "check" else ["-ws", str(root)]
    t = time.perf_counter()
    done = subprocess.run([molab, *args, *where], capture_output=True, text=True, check=False)
    print(f"{time.perf_counter() - t:8.2f} s  molab {' '.join(args)}  (exit {done.returncode})")


def measure(root: Path) -> None:
    from fastapi.testclient import TestClient

    from molab.server.app import create_app
    from molab.server.dependencies import set_workspace_path_override
    from molab.workspace import Workspace

    first_project = sorted(Workspace.load(root).list_projects(), key=lambda p: p.name)[0]
    first_experiment = sorted(first_project.list_experiments(), key=lambda e: e.name)[0]
    _cli(root, "runs", "list", first_project.name, first_experiment.name)
    _cli(root, "workspace", "info")
    _cli(root, "check", "tree")
    _cli(root, "workspace", "index", "sync")

    runs = first_experiment.list_runs()
    ids = {"p": first_project.id, "e": first_experiment.id, "r": runs[len(runs) // 2].id}
    set_workspace_path_override(root.resolve())
    with TestClient(create_app(serve_static=False)) as client:
        for route in ROUTES:
            t = time.perf_counter()
            response = client.get(route.format(**ids))
            elapsed = time.perf_counter() - t
            print(
                f"{elapsed:8.2f} s  GET {route}  ({response.status_code}, {len(response.content) // 1024} KiB)"
            )


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    sub = parser.add_subparsers(dest="command", required=True)
    make = sub.add_parser("build", help="create the workspace")
    make.add_argument("root", type=Path)
    make.add_argument("--experiments", type=int, default=10)
    make.add_argument("--runs", type=int, default=1000, help="runs per experiment")
    time_it = sub.add_parser("measure", help="time the read paths")
    time_it.add_argument("root", type=Path)
    args = parser.parse_args()
    if args.command == "build":
        build(args.root, args.experiments, args.runs)
    else:
        measure(args.root)


if __name__ == "__main__":
    main()
