# Workspace Architecture

Molab organizes experiments in a four-tier hierarchy:

```
Workspace
└── Project
    └── Experiment      (parameter-space container + replica config)
        └── Run          (one execution attempt; re-runs append ExecutionRecords)
```

A registered file is an Asset: one `asset.json` plus its payload under `assets/<slug>/` at workspace, project, or experiment scope. There is no derived asset index. Logs, checkpoints, and metrics stay with the attempt. Every metadata write is atomic (temp-file + `os.rename`), so a crash never leaves a half-written JSON file.

Workspace is the bottom of the molab dependency DAG. It owns filesystem layout, atomic JSON, content-addressed assets, and generic per-kind subsystem storage — and **does not know about workflows or knowledge**. Upstream layers (workflow, knowledge, services, cli, server) reach *down* into workspace's public surface; the inverse is forbidden by the import-guard test.

## Remote destinations

molq's registry owns destination definitions, including SSH aliases, authentication,
transport and scheduler configuration. A molab compute target stores only its name,
registry ID, cluster ID and scratch root. Register a destination in molq first,
then reference it from molab:

```bash
molab target add hpc --cluster registered-hpc --scratch /scratch/service/lab -ws ./lab
```

Remote addresses use `registered-hpc:/path/to/workspace`; the prefix must name a
registered molq destination. The Web service owns a local molq stdio client, and
all browser access goes through molab's workspace authorization. Shared deployments
use a preconfigured service account. The connection dialog accepts one verification
code through molq's authentication API.

molq supplies generic scoped file operations and bounded transfers. molab selects
workspace, project, experiment, run and execution metadata through those APIs.
Stage-in, submission, reconciliation, cancellation and stage-out use the execution's
recorded destination identity. An uncertain write outcome is retained for inspection;
it does not trigger an automatic resend.

Remote caches are separated by registry, cluster and workspace root. `pinned` keeps
fetched content until explicit refresh. `strict` fetches content on each read, even
when size and modification time are unchanged. Uploads stage on disk with an 8 GiB
HTTP limit; attachment downloads read bounded chunks. Real SSH/HPC and OTP acceptance
is still pending, and fixture tests do not establish live-host behavior.

## Hierarchy Levels

| Level | Directory | Record | Purpose |
|-------|-----------|--------|---------|
| `Workspace` | `<root>/` | `index.md` (`type: workspace.root`) | Top-level container. Materialized explicitly or when the first child is created. |
| `Project` | `<root>/projects/<project-slug>/` | `index.md` (`type: workspace.project`) | Research-area container (MD, ML training, data pipeline, …). |
| `Experiment` | `<project>/experiments/<experiment-slug>/` | `index.md` (`type: workspace.experiment`) | Concrete parameter set + replica count, and the workflow it binds. |
| `Run` | `<exp>/runs/<params>/` | `index.md` (`type: workspace.run`) | One logical run; each attempt is `executions/eNN/execution.json`. |

Children are **not** stored as lists in the parent record. A parent discovers its children by scanning the filesystem, which keeps writes local and avoids lock contention. Each level's `.molab/` keeps a catalog of its children as a cache (`molab workspace ls`). The full specification is [Workspace format](../reference/workspace-format.md).

## Why This Design

Scientific workflows tend to run the same pipeline many times with different parameters, then compare outcomes. The `Experiment → Run` split reflects that:

- **Experiment** is the *definition* — parameters, replica count, seeds, optional advisory `workflow_kind` / `workflow_kind` strings used by the UI for grouping.
- **Run** is a *realization* — one execution, one set of concrete parameter values, one outcome.

Each `Run` captures reproducibility metadata: an opaque `workflow_hash` payload (the canonical typed shape lives in `molab.workflow.workflow_hash`; workspace stores it as a JSON `dict`), the resolved molcfg profile, a `config_hash`, execution history, error info, and produced artifacts.

## Creating a Hierarchy

The hierarchy is created from the top down, but not every step has identical identity rules. `ws.add_project(...)` and `project.add_experiment(...)` are create-or-get operations keyed by slug or explicit id, so repeated calls can load existing objects from disk (the bare-noun spellings `ws.project(...)` / `project.experiment(...)` are strict getters that raise when the node is absent). `exp.add_run(...)` is different: it creates a fresh run unless you provide an explicit `id`, in which case it becomes a get-or-load operation for that concrete run directory. Runs seeded by `exp.define(workflow, params=...)` derive their ids from their parameters, so the sweep declaration is idempotent.

```python
import molab as me

ws = me.Workspace("./lab", name="lab")  # lightweight object; no files yet
project = ws.add_project("MD Simulations")  # writes the workspace and project index.md records
exp = project.add_experiment(
    "temperature-300K",
    params={"T": 300, "pressure": 1.0},
    n_replicas=3,
    seeds=[42, 43, 44],
)
run = exp.add_run(
    {"T": 300, "pressure": 1.0, "seed": 42},
    id="temperature-300K-seed-42",
)  # writes the run's index.md record
```

Re-calling `add_project` / `add_experiment` with the same name or id returns the same in-memory object within the current process and loads from disk when needed. Runs only behave that way when the run id is stable.

## Pairing an Experiment with a Workflow

Workspace itself stores no workflow-shaped types. The association is declared through `Experiment.define(workflow, params=...)`, which records the workflow's graph IR on the experiment and binds the live `CompiledWorkflow` in the workflow layer's `default_binding_registry`:

```python
from molab.workflow import Task, TaskContext, Workflow, WorkflowRuntime


class TrainTask(Task):
    async def execute(self, ctx: TaskContext, lr: float = 1e-3) -> dict:
        return {"loss": lr * 10}


compiled = (Workflow(name="train").add(TrainTask())).compile()  # task auto-named "train"
exp = project.add_experiment("baseline").define(compiled, params={"lr": [1e-3]})

# Workspace just provides the Run the workflow executes within.
run = exp.list_runs()[0]
with run.start() as ctx:
    result = await WorkflowRuntime().execute(compiled, run_context=ctx)
```

This decoupling came out of the 2026-05-09 rectification: workspace stays a storage primitive, workflow stays a graph engine, and the cross-layer seam (`molab.entry`) wires `Experiment.define` to the binding registry without workspace ever importing the workflow layer.

## Parameter Combinations

`GridSpace` and `UniformSpace` generate parameter combinations. `Experiment.define(workflow, params=...)` accepts a space (or a plain `{axis: [values]}` grid mapping) directly and materializes one content-addressed `Run` per cell:

```python
from molab import GridSpace

grid = GridSpace({"T": [300, 310, 320], "force_field": ["amber", "charmm"]})

sweep = project.add_experiment("md-sweep").define(compiled, params=grid)
print(len(sweep.list_runs()))  # 6 — one per grid cell
```

`UniformSpace(param_values, n_samples, seed=None)` samples `n_samples` combinations uniformly at random — handy for broader search spaces.

## Executing a Run

```python
from molab.workspace.domain import ExecutionMode

with run.start(mode=ExecutionMode.RERUN) as ctx:
    result = await WorkflowRuntime().execute(compiled, run_context=ctx)
```

Entering `run.start()` opens a `RunContext` which:

1. Ensures the run directory exists (subdirectories like `work/` are created lazily by the accessors that write into them).
2. Records temporary ownership metadata for the active execution.
3. Appends a new `ExecutionState` to `run.executions`.
4. Runs the workflow, touching the attempt directory every 30 s; its modification time is the owner heartbeat.
5. On success, seals the execution as `succeeded` with the final timestamp.
6. On failure, seals it as `failed` and writes `executions/<exec_id>/traceback.txt`.

Every attempt appears in `run.executions`, newest last. An execution is opened with `ExecutionMode.INITIAL` the first time. A later attempt needs an explicit mode: `RERUN` after any terminal attempt, `RESUME` when the predecessor failed, was cancelled, or was interrupted, and `REPRODUCE` after a success.

## Assets

A task registers a file with `ctx.register`. The bytes are copied into the experiment's `assets/<slug>/`. Import outside bytes with `{scope}.import_asset` or `{scope}.assets.import_asset`. The same bytes return the existing asset. See [Assets](assets.md).

```python
from pathlib import Path

Path("qm9.csv").write_text("mol,energy\nH2O,-76.4\n")
project.import_asset("dataset", "qm9.csv")

with run.start() as ctx:
    result = await WorkflowRuntime().execute(compiled, run_context=ctx)
    ctx.log("run").append("epoch 1")
```

`ctx.checkpoint(name, data=...)` writes `checkpoints/<name>.json` and returns that path. It does not register an asset.

## CLI Surface

The same hierarchy is exposed through the CLI:

```bash
molab project    create|list|info
molab experiment create|list|export
molab runs       create|list|info|logs|compare|cancel|adopt|prune
molab asset      list|info|lineage|import|replace|delete
molab workspace  info|ls|context
```

Every read command takes `--json`. The [CLI reference](../reference/cli.md)
lists every command and the conventions they share.

`molab runs prune` walks the project → experiment → run → execution tree and deletes the chosen `executions/<exec_id>/` directory.

## Directory Layout

```
./lab/
├── index.md
├── assets/<slug>/                 # one asset: asset.json + payload
└── projects/
    └── qm9/
        ├── index.md
        ├── assets/<slug>/
        └── experiments/
            └── baseline/
                ├── index.md
                ├── assets/<slug>/   # files this experiment's runs registered
                └── runs/
                    └── <key=value_…>/
                        ├── index.md        # logical definition, including inputs
                        ├── .molab/         # the run's locks and node cache
                        └── executions/e01/ # one attempt; its mtime is the owner heartbeat
                            ├── execution.json
                            ├── workflow.json
                            ├── metrics.mlp.jsonl
                            └── out/<task>/
```

## Old layouts are not upgraded

This release reads the current layout. An asset record that does not validate, and a directory that holds a `<kind>.json` or `meta.json` record and no `index.md`, raise `WorkspaceFormatError`; the server answers 409 `WORKSPACE_FORMAT`. Before 1.0 nothing upgrades such a tree. An experiment with no `workflow_kind` stays unbound until `bind_workflow`.

Old knowledge trees are not imported. A document is `<host>/knowledges/<slug>.md`.

A registered wiki whose documents sit under `<wiki>/knowledges/` must re-register that directory as its source root: `molab knowledge sources remove <name>`, then `molab knowledge sources add <name> <wiki>/knowledges`.

A new workspace's id (in the root `index.md` record) is a UUIDv7, written create-if-absent the first time it is materialized and never rewritten. An existing slug id is kept.

### Removed API

- `WorkflowRuntime.execute` / `start` no longer take `run_dir=`. The cache and the journal live at `<run>/.molab/cache/` and `executions/eNN/workflow.json`, beside the run they belong to.
- `ErrorInfo` (removed; read `Execution.error`)
- `molab.entry.load_workflow_from_entrypoint` is gone. Import `molab.workflow.load_workflow_from_entrypoint`. `molab.entry` does not re-export it.
- The authoring `remote=` kwarg is removed. Remote execution goes through the compute target and the scheduler.

## Runnable Example

`examples/workspace/workspace_architecture.py` seeds a tracked run and then prints the full on-disk tree with file sizes so you can see each layer for yourself.
