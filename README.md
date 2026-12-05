<div align="center">

<h1>
  <img src=".github/assets/moko.svg" alt="" height="48" align="absmiddle">
  &nbsp;molab
</h1>

<p><strong>A git-native experiment workspace for computational simulation</strong></p>

<p>
  <a href="https://img.shields.io/github/actions/workflow/status/MolCrafts/molab/test.yml?style=flat-square&logo=githubactions&logoColor=white&label=test"><img src="https://img.shields.io/github/actions/workflow/status/MolCrafts/molab/test.yml?style=flat-square&logo=githubactions&logoColor=white&label=test" alt="test"></a>
  <img src="https://img.shields.io/badge/python-3.12%2B-blue?style=flat-square&logo=python&logoColor=white" alt="Python 3.12+">
  <img src="https://img.shields.io/badge/license-BSD--3--Clause-18432B?style=flat-square" alt="License">
  <a href="https://github.com/astral-sh/ruff"><img src="https://img.shields.io/endpoint?url=https://raw.githubusercontent.com/astral-sh/ruff/main/assets/badge/v2.json&style=flat-square" alt="Ruff"></a>
</p>

<p>
  <a href="docs/en/index.md"><b>Documentation</b></a> &nbsp;&middot;&nbsp;
  <a href="#quick-start"><b>Quick start</b></a> &nbsp;&middot;&nbsp;
  <a href="#molcrafts-ecosystem"><b>Ecosystem</b></a>
</p>

</div>

molab is a **git-native experiment workspace for computational simulation**. Every
calculation you run, every attempt at it, and every conclusion you draw from it live
in one directory tree that people, coding agents and the web UI can all read — and
that reproduces.

> **Pre-1.0.** Every release before 1.0 may change the API and the on-disk format
> without a migration path.

## Why molab

Research computation is the same idea run many times — different parameters, different
machines — until something works. The script, its outputs, the parameters and "which
run was the good one" usually end up in four different places. molab keeps them in one.

- **The files are the database.** No database server. The directory tree is the index,
  each level's `index.md` is its record, and the workspace's git history is the
  provenance log. `ls` tells you what was run; `git push` is the backup.
- **A run is the intent; an execution is one attempt.** A run is its parameters and
  workflow. Each attempt (`e01`, `e02`, …) keeps its own status, log, traceback and
  outputs, so a failed attempt can be resumed from the last finished task, rerun, or
  reproduced — never overwritten.
- **Laptop and cluster run the same workflow.** Smoke-test locally, then submit the same
  experiment to SLURM / PBS / LSF through [molq](https://github.com/MolCrafts/molq).
  Only where the worker starts changes.
- **Conclusions point at their evidence.** A `Finding` or `Report` must cite a run,
  execution or registered asset (`molab:` refs); one that cites nothing is refused.
- **Safe for coding agents.** `molab check` tells an agent which writes keep the
  workspace legal and which molab command to use instead.

| If you use … | molab differs by … |
|---|---|
| AiiDA | no PostgreSQL / RabbitMQ; plain files and git are the provenance |
| signac | a workflow engine with per-task resume, plus HPC submission and a knowledge layer |
| MLflow / W&B | no tracking server; results stay beside the run that produced them |
| Snakemake / Nextflow | Python tasks, and every attempt is a kept, citable record |

## Quick start

```python
import molab
from molab.workflow import Workflow

wf = Workflow(name="nve")


@wf.task
def simulate(temperature: float = 300.0) -> float:
    # Call your solver here; return what the next step needs.
    return -1.2 * temperature


@wf.task(depends_on=["simulate"])
def analyse(simulate: float) -> float:
    # A parameter named after an upstream task receives its output.
    return simulate / 1000


ws = molab.Workspace("./lab", name="lab")
experiment = ws.add_project("polymer").add_experiment("nve")
for temperature in (300.0, 350.0):
    run = experiment.add_run(params={"temperature": temperature})
    run.execute(wf)
    print(run.path.name, run.status_label)  # temperature=300 succeeded …
```

What that leaves on disk:

```
lab/projects/polymer/experiments/nve/runs/
├── temperature=300/
│   ├── index.md              # the run: parameters + definition hash
│   ├── values/               # every task input/output, content-addressed
│   └── executions/e01/       # one attempt
│       ├── execution.json    # status, executor, environment, seal
│       ├── workflow.json     # per-task journal (what resume reads)
│       ├── run.log
│       └── out/<task>/       # what each task wrote
└── temperature=350/ …
```

Run it from the CLI with profiles (`molab run`), submit it to a cluster, or open it in
the web UI (`molab serve ./lab`) — see [Getting Started](docs/en/getting-started/index.md).

## Capabilities

| Module | Capability |
|--------|------------|
| `molab.workflow`   | Task graph — decorate tasks on `Workflow`, run in memory with `wf.run()`, or tracked with `run.execute(wf)`; per-task resume and a content-addressed node cache |
| `molab.workspace`  | File-system storage — the `Workspace → Project → Experiment → Run` hierarchy, executions, registered assets, git history |
| `molab.knowledge`  | Knowledge documents beside the runs they describe (`knowledges/<slug>.md`, `.html` or `.tex`): `Note`, `Literature`, `Report`, `Finding`, `Plan`, `Observation`, `Hypothesis` |
| `molab.profile`    | File-based per-run config — `molcfg.yaml` defaults and named profiles, content-hashed |
| `molab.services`   | Shared service layer — the CLI and the server call it and never each other |
| `molab.plugins`    | Metrics WAL, metric ingest, molpy / molvis previews, and the `submit_molq` scheduler bridge (SLURM / PBS / LSF) |
| `molab.server`     | FastAPI app — REST + SSE for the workspace, and the bundled web UI |
| `molab.cli`        | The `molab` command |

## Install

Distribution name on PyPI will be **`molcrafts-molab`** (CLI / import: `molab`). Until the first publish, install from GitHub, together with the `molq` it needs (0.9, not yet on PyPI):

```bash
pip install "git+https://github.com/MolCrafts/molq" "git+https://github.com/MolCrafts/molab"
# or, with uv (--no-sources: the repo's [tool.uv.sources] point at a developer's sibling checkouts)
uv pip install --no-sources "git+https://github.com/MolCrafts/molq" "git+https://github.com/MolCrafts/molab"
```

Agents and their hooks call the `molab` command (`molab check`, `molab
knowledge write`, `molab runs adopt`), so put it on `PATH` as a tool, not only
inside a project environment:

```bash
uv tool install --no-sources --with "git+https://github.com/MolCrafts/molq" "git+https://github.com/MolCrafts/molab"   # or, from a checkout:
uv tool install --editable /path/to/molab
```

Workspace metadata uses `.molab/`; user configuration is stored under `~/.molab/`.

Requires Python >= 3.12. Core depends on `pydantic`, `pyyaml`, `typer`, `rich`, `fastapi`, `uvicorn`, `zarr`, and the MolCrafts libraries `mollog`, `molcfg`, `molq`, and `molpy` (the workflow engine is self-owned — `pydantic-graph` is no longer a dependency). Optional extras: `molcrafts-molab[molvis]` molvis snapshots, headless included; `molcrafts-molab[all]` bundles the optional extras, and `molcrafts-molab[dev]` pulls everything for development.

Default `uv pip` / `pip` **does not** compile the React UI (no Node required). A published wheel already ships `src/molab/dist/`.

## Serve the UI

Three jobs — do not mix them. Full table: [Serve and rebuild the UI](docs/en/development/ui-serve.md).

| Job | Command | Open |
|-----|---------|------|
| Daily checkout (HMR) | `uv pip install -e ".[dev]"` once, then `molab serve ./lab --dev` | printed **Dev UI** (`:5173`) |
| Bundled SPA preview | `npm run build:web` then `molab serve ./lab` | `:8000` |
| Wheel with UI | `uv pip install . -C build-web=true` | then `molab serve` on `:8000` |

`--dev` starts `npm run dev:api` (real `/api` proxy). `npm run dev:web` is the MSW mock, not that path. After `npm run build:web` on an editable install, do **not** reinstall Python.

## Documentation

- [Getting Started](docs/en/getting-started/index.md) — runnable first workflow, tracked runs, CLI and profiles
- [Concepts](docs/en/concept/index.md) — the workflow / workspace / plugin mental model
- [Guide](docs/en/guide/index.md) — task & actor authoring, runtime, assets, server, molq
- [Architecture](docs/en/architecture/index.md) — layer boundaries the code preserves
- [Development](docs/en/development/index.md) — serve/rebuild the UI, compiler internals, task protocols

## MolCrafts ecosystem

| Project | Role |
|---------|------|
| [molpy](https://github.com/MolCrafts/molpy)     | Python toolkit — the shared molecular data model & workflow layer |
| [molrs](https://github.com/MolCrafts/molrs)     | Rust core — molecular data structures & compute kernels (native + WASM) |
| [molpack](https://github.com/MolCrafts/molpack) | Packmol-grade molecular packing (Rust + Python) |
| [molvis](https://github.com/MolCrafts/molvis)   | WebGL molecular visualization & editing |
| **molab** | Git-native experiment workspace for computational simulation — this repo |
| [molnex](https://github.com/MolCrafts/molnex)   | Molecular machine-learning framework |
| [molq](https://github.com/MolCrafts/molq)       | Unified job queue — local / SLURM / PBS / LSF |
| [molcfg](https://github.com/MolCrafts/molcfg)   | Layered configuration library |
| [mollog](https://github.com/MolCrafts/mollog)   | Structured logging, stdlib-compatible |
| [molhub](https://github.com/MolCrafts/molhub)   | Molecular dataset hub |
| [molrec](https://github.com/MolCrafts/molrec)   | Atomistic record specification |

## Contributing

Contributions are welcome — see the [development docs](docs/en/development/index.md) (including [serve and rebuild the UI](docs/en/development/ui-serve.md)) to get started.

## License

BSD-3-Clause — see [LICENSE](LICENSE).

<hr>

<div align="center">
<sub>Crafted with 💚 by <a href="https://github.com/MolCrafts">MolCrafts</a></sub>
</div>
