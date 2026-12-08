# molab examples

This directory holds the example scripts of molab, one or more for each page
of the guide under [`docs/en`](../docs/en). Each script names the page it
belongs to in its docstring. Installation, the capabilities of molab and the
rest of the documentation are described in the [root README](../README.md).

## Running an example

A Python example is run directly. It executes its workflow in the calling
process and writes into a new directory under the system temporary location,
whose path it prints:

```bash
python examples/getting_started/01_quick_start.py
```

The three profile examples are a `train.py` with a `molcfg.yaml` beside it.
They are run with `molab run` from their own directory, where the
configuration file is found, and write a workspace named `_workspace` next to
the script:

```bash
cd examples/getting_started/04_cli_and_profiles
molab run train.py --profile smoke
```

`getting_started/04_golden_path.py` is executed by the test suite
(`tests/test_examples`). `getting_started/05_golden_path_lammps.py` needs a
LAMMPS executable and is tested as an integration test where one is found.

## Directory organization

- [`getting_started`](getting_started): The path of
  [Getting started](../docs/en/getting-started/index.md)
  - `01_quick_start.py`: a workspace, an experiment and one tracked run
  - `02_first_workflow.py`: a `Workflow` executed in memory, with no workspace
  - `03_tracked_run.py`: the files a tracked run leaves on disk
  - `04_golden_path.py`: a sweep, registered files, and a `Finding` that cites
    them, ending in a tree that passes `molab check tree`
  - `05_golden_path_lammps.py`: the same sequence with LAMMPS as the solver
  - `04_cli_and_profiles/`: `molab run` with `molcfg.yaml` and `--profile`
- [`workflow`](workflow): Workflow authoring
  - `task_and_actor.py`: `@wf.task`, `Task` subclasses and a streaming actor
    ([Task and actor](../docs/en/guide/task-and-actor.md))
  - `task_context.py`: binding of task parameters by name and `ctx.workdir`
    ([TaskContext](../docs/en/guide/task-context.md))
  - `workflow_runtime.py`: `WorkflowRuntime.execute` and `WorkflowRuntime.start`
    ([Workflow runtime](../docs/en/guide/workflow-runtime.md))
  - `control_flow.py`: diamond dependencies, conditionals and `wf.parallel`
    ([Control flow](../docs/en/guide/control-flow.md))
  - `branch_and_loop.py`: `wf.branch` and `wf.loop` with `Next`
  - `subworkflows.py`: `SubWorkflow`
    ([Sub-workflows](../docs/en/guide/subworkflows.md))
  - `ir_export.py`: `to_mermaid`, `to_graph_mermaid`, `to_ir` and
    `to_graph_ir` ([IR export](../docs/en/guide/ir-export.md))
- [`workspace`](workspace): Records and assets
  - `workspace_api.py`: the Workspace, Project, Experiment, Run hierarchy and
    `exp.define` ([Workspace API](../docs/en/guide/workspace-api.md))
  - `workspace_architecture.py`: the on-disk tree of one tracked run
    ([Workspace architecture](../docs/en/guide/workspace-architecture.md))
  - `workflow_persistence.py`: a run executed twice, failing and then
    succeeding, and its attempt history
    ([Workflow persistence](../docs/en/guide/workflow-persistence.md))
  - `assets.py`: `import_asset`, `ctx.register`, `ctx.checkpoint`,
    `run.produced_assets` and `Finding.harvest`
    ([Assets](../docs/en/guide/assets.md))
  - `assets_extended.py`: imports of the same bytes, checkpoints,
    `asset_by_digest` and `scan_asset_repositories`
- [`sweeps`](sweeps): Parameter sweeps
  - `grid_and_space.py`: `GridSpace`, `UniformSpace`, `RunSet.execute`,
    `to_records` and `min_by` ([Sweeps](../docs/en/guide/sweeps.md))
- [`knowledge`](knowledge): Knowledge documents
  - `notes_and_references.py`: `Note`, `Literature`, citation links,
    backlinks and search ([Knowledge](../docs/en/guide/knowledge.md))
- [`operations`](operations): Profiles, targets, the server and schedulers
  - `run_profiles/`: named profiles and `--override`
    ([Run profiles](../docs/en/guide/run-profiles.md))
  - `run_profiles_advanced/`: profile inheritance with `extends` and
    dotted `--override` keys
  - `remote_targets.py`: `LocalTarget`, `RemoteTarget` and
    `resolve_compute_target`
  - `server_lifecycle.py`: `create_app` and `ServerManager`
    ([Server lifecycle](../docs/en/guide/server-lifecycle.md))
  - `scheduler_molq.py`: the `SubmitHandler` that
    `molab run --scheduler slurm --cluster hpc` builds
    ([molq](../docs/en/guide/molq.md))
- [`plugins`](plugins): Extension points
  - `custom_submit_handler.py`: a `CliPlugin` that registers a submit handler
    ([Plugins](../docs/en/concept/plugins.md))
- [`cli`](cli): The command line
  - `commands.sh`: a tour of `molab init`, `workspace info`, `project`,
    `experiment`, `runs` and `asset` on a temporary workspace
- [`agent`](agent): A script written against the public interface only
  - `code_loop_golden_path.py`: a workspace, a one-task workflow swept over a
    grid, the results read back with `to_records`, and a figure when MolPlot
    is installed
