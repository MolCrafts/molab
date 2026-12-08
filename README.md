# molab

[![CI](https://img.shields.io/github/actions/workflow/status/MolCrafts/molab/test.yml?label=CI)](https://github.com/MolCrafts/molab/actions/workflows/test.yml)
[![License](https://img.shields.io/badge/license-BSD--3--Clause-blue)](LICENSE)

molab is an experiment workspace for computational simulation. It records a
workflow, the runs declared from it, every attempt to execute each run, the
files those attempts produce and the conclusions drawn from them in one
directory tree that is also a Git repository. molab is written in Python, with
a web interface in TypeScript and React, and is used as a Python library, as
the `molab` command, and as an HTTP server that serves the web interface. The
repository also holds a VS Code extension that previews a workflow graph and a
sidebar plugin for DeepSeek Harness that follows the runs of a session.

Research computation is the same idea run many times, with different
parameters and on different machines, until something works. The script, its
outputs, the parameters and the knowledge of which run was the good one
usually end up in four different places, and a provenance system that brings
them together usually needs a database server to do it. molab is built to keep
them in one place that needs no server: the directory tree is the index, the
`index.md` of each level is its record, and the Git history of the workspace
is the provenance log. A run is the intent, its parameters and workflow, and
an execution is one attempt at it, kept with its own status, log and outputs
and never overwritten. A conclusion is a document stored beside the runs it
describes, and a `Report` or `Finding` must cite the run, execution or
registered file it rests on. The same tree is read and written by people, by
the web interface and by coding agents, and `molab check` tells an agent which
writes keep it valid.

molab has not reached 1.0. Any release before 1.0 may change the Python
interface and the on-disk format without a migration path.

## Installing molab

molab requires Python 3.12 or later. The distribution is named
`molcrafts-molab` and is imported as `molab`; it has not yet been published to
PyPI, so it is installed from GitHub together with
[molq](https://github.com/MolCrafts/molq), which it requires at version 0.9
or later:

```bash
pip install "git+https://github.com/MolCrafts/molq" "git+https://github.com/MolCrafts/molab"
```

Coding agents and their hooks call the `molab` command, which is therefore
better installed as a tool on `PATH` than inside one project environment:

```bash
uv tool install --no-sources --with "git+https://github.com/MolCrafts/molq" "git+https://github.com/MolCrafts/molab"
```

`--no-sources` is needed with uv because `[tool.uv.sources]` in
`pyproject.toml` points at sibling checkouts. The extra
`molcrafts-molab[molvis]` adds headless molecular snapshots through
[MolVis](https://github.com/MolCrafts/molvis). An installation from source does
not compile the web interface unless it is requested with
`-C build-web=true`; without it `molab serve` serves the HTTP API only. Files
that belong to a person rather than to a workspace (operator configuration,
sessions, the compute-target registry) are kept under `~/.molcrafts/.molab/`.

## Building from source

The Python package is built with uv, and the web interface with Node.js 22 and
npm. `[tool.uv.sources]` resolves molpy, MolVis, mollog, molcfg and molq from
checkouts placed next to this repository, at the commits recorded in
`.github/partners.env`. Building molpy needs the Rust toolchain it pins, and
molq needs Go for its `molq` binary. The web interface additionally imports
the MolVis packages from the sibling checkout.

```bash
git clone https://github.com/MolCrafts/molab.git
cd molab
uv sync --extra dev
uv run --no-sync pytest tests/ -q
uv run --no-sync pytest tests/ -q -m integration
npm install
npm run build:web
npm run typecheck
npm test
```

`npm run build:web` writes the web interface to `src/molab/dist/`, from which
`molab serve` serves it; `molab serve ./lab --dev` instead starts the
interface with live reload against the running API.
`python3 scripts/partners.py run -- uv run --extra dev pytest tests/ -q -m ""`
runs the whole Python suite against the pinned partner commits, as CI does.
See [Serve and rebuild the UI](docs/en/development/ui-serve.md) and the
[development notes](docs/en/development/index.md).

## Example

A workflow is a set of Python functions registered on a `Workflow`; a
parameter named after an upstream task receives that task's output. A run is
declared on an experiment with its parameters and then executed. Here the
workspace was created with `molab init lab`:

```python
import molab
from molab.workflow import Workflow

wf = Workflow(name="nve")


@wf.task
def simulate(temperature: float = 300.0) -> float:
    return -1.2 * temperature


@wf.task(depends_on=["simulate"])
def analyse(simulate: float) -> float:
    return simulate / 1000


ws = molab.Workspace("./lab")
experiment = ws.add_project("polymer").add_experiment("nve")
for temperature in (300.0, 350.0):
    run = experiment.add_run(params={"temperature": temperature})
    run.execute(wf)
    print(run.path.name, run.status_label)
```

Each run is a directory named after its parameters, and each attempt is a
directory below it:

```text
lab/projects/polymer/experiments/nve/runs/
├── temperature=300/
│   ├── index.md              the run: parameters and definition hash
│   ├── values/               task inputs and outputs, content-addressed
│   └── executions/e01/       one attempt
│       ├── execution.json    status, executor, environment, seal
│       ├── workflow.json     per-task journal, read by resume
│       ├── run.log
│       └── out/<task>/       files each task wrote
└── temperature=350/
```

The same tree is read from the command line, and every step above is a commit
in the workspace history:

```bash
molab runs list -ws lab -e nve --json
molab history log -ws lab
molab serve lab
```

## Capabilities

- Workflows
  - Authoring: functions registered with `@wf.task`, `Task` and `Actor`
    classes, synchronous and `async` bodies, streaming actors
  - Control flow: parallel execution of independent tasks, `wf.branch`,
    `wf.loop`, `wf.parallel` fan-out, sub-workflows
  - Task executors: thread, process, inline
  - Node cache: content-addressed, keyed by task source, configuration and
    inputs
  - External commands: `CommandTask`
  - Export: JSON intermediate representation, Mermaid diagrams
  - Dry run: `molab run --dry-run`
- Workspace
  - Hierarchy: Workspace, Project, Experiment, Run, each a directory whose
    `index.md` frontmatter is its record
  - Executions: numbered attempts (`e01`, `e02`) in the modes initial, rerun,
    resume and reproduce; sealed records with evidence digests; resume from
    the last completed task; rerun of selected tasks
  - Parameter sweeps: `GridSpace`, `UniformSpace`, `RunSet`
  - Assets: registered files addressed by content hash at workspace, project
    or experiment scope; import of external data; lineage queries
  - Metrics: scalar, histogram, text, JSON and image records in an
    append-only log per attempt; run comparison with filter expressions over
    parameters and metrics
  - Run profiles: `molcfg.yaml` defaults, named profiles and overrides
  - Adoption of jobs that ran outside molab: `molab runs adopt`
  - Pruning of attempt working directories with the record kept
  - Export: RO-Crate 1.1 archive of an experiment
- History and data
  - Git history: one commit per recorded fact, with typed trailers; log,
    status, diff, push, pull and fetch through `molab history`
  - Data remote: content-addressed store for asset bytes kept out of Git
- Compute
  - Local execution in the foreground or background
  - Schedulers through molq: shell, SLURM, PBS, LSF
  - Compute targets: local and remote targets, workspaces addressed as
    `cluster:path`, reconciliation of remote attempts
- Knowledge
  - Document classes: `Note`, `Literature`, `Report`, `Finding`, `Plan`,
    `Observation`, `Hypothesis`, `Decision`, `Goal`, `Roadmap`, `Milestone`,
    `Todo`, `Manuscript`
  - Formats: Markdown, HTML, and LaTeX for a `Manuscript`
  - Typed links and backlinks; a `Report` or `Finding` is refused unless it
    cites a run, an execution or an asset
  - Search: BM25F keyword ranking over title, tags, path and body
  - Literature: import from a file or a Zotero library; BibTeX output with
    `molab knowledge bib`
  - Milestone checks measured from the registered files of a run
- Interfaces
  - Python library
  - `molab` command: `init`, `run`, `serve` and one group per noun; `--json`
    output on every read command
  - HTTP server: FastAPI REST interface with server-sent events, optional
    login, public tunnels through cloudflared or zrok
  - Web interface: projects, experiments, runs and attempts; run, resume,
    rerun and cancel; logs, metric charts, structure views and knowledge
    documents
  - VS Code extension: preview of a workflow graph
  - DeepSeek Harness sidebar plugin: the runs of a session
  - Project sharing on multi-user clusters: `molab-sharing` gateway and
    per-user worker
- Coding agents
  - A generated `AGENTS.md` guide at every level of the workspace
  - `molab check`: `path`, `command`, `session`, `hook` and `tree` checks of
    a write against the workspace layout
- Extension points
  - Entry-point groups: `molab.cli_plugins`, `molab.server_plugins`,
    `molab.ui_plugins`
  - Metric readers: entry-point group `molcrafts.metric_readers` on the
    server, `MetricReaderContribution` in the web interface

## Documentation

The manual is kept in this repository and is built with Zensical from
`zensical.toml`; a Chinese translation is under `docs/zh`.

- [Getting started](docs/en/getting-started/index.md): a first workflow,
  tracked runs, the command line and profiles, and starting from the web
  interface
- [Concepts](docs/en/concept/index.md): the workflow model, the workspace
  model, assets and reproducibility, plugins
- [Guide](docs/en/guide/index.md): task authoring, control flow, sweeps,
  assets, knowledge, history and data, the server, molq submission, project
  sharing and coding agents
- [CLI reference](docs/en/reference/cli.md): every command and its conventions
- [Workspace format](docs/en/reference/workspace-format.md): the on-disk
  layout and the records
- [Architecture](docs/en/architecture/index.md): the layers and the imports
  allowed between them
- [Examples](examples): runnable scripts for the guides
- [Issue tracker](https://github.com/MolCrafts/molab/issues)

## Directory organization

- [`src/molab`](src/molab): The Python package: `workflow`, `workspace`,
  `knowledge`, `profile`, `services`, `plugins`, `sharing`, `server` and `cli`
- [`apps/web`](apps/web): The web interface served by `molab serve`
- [`apps/plugin`](apps/plugin): `@molcrafts/molab-plugin`, the authoring
  interface for plugins of the web interface
- [`apps/vsc-ext`](apps/vsc-ext): The VS Code extension that previews a
  workflow graph
- [`apps/dsh`](apps/dsh): `@molcrafts/molab-dsh`, the DeepSeek Harness sidebar
  plugin
- [`tests`](tests): The Python test suite, one directory per layer
- [`examples`](examples): Example scripts
- [`docs`](docs): Sources of the manual, in English and Chinese
- [`regressions`](regressions): Scripts that replay the expected output of
  past refactoring steps through the public interface
- [`scripts`](scripts): OpenAPI dumps, the partner-pin resolver and a scale
  benchmark
- [`vendor`](vendor): Pinned archives of the MolCrafts user-interface packages

## Contributing

Contributions are welcome. The
[development notes](docs/en/development/index.md) describe the CI tiers, the
partner pins and the release procedure, and [`tests/README.md`](tests/README.md)
states which layer owns which test. Changes are submitted as pull requests
against the `dev` branch.

## License

molab is distributed under the [BSD 3-Clause License](LICENSE).
