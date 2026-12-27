# CLI and Profiles

Once your script can create a workspace and bind experiments, replace `asyncio.run(...)` with `molab run`. This is also where profiles become useful — one script, many execution shapes.

## Register for CLI Discovery

`molab run` discovers workspaces through the fluent declaration chain. The key line is `Experiment.run(workflow, params=...)` — it seeds the runs, binds the workflow, and registers the workspace:

```python
import molab as me
from molab.workflow import Workflow

wf = Workflow(name="sum")


@wf.task
def fetch(scale: float) -> list[float]:
    return [1.0 * scale, 2.0 * scale, 3.0 * scale]


(
    me.Workspace("./lab", name="lab")
    .add_project("demo")
    .add_experiment("sum")
    .run(wf, params={"scale": [1.0, 2.0]})
)
```

Now the CLI can drive it:

```bash
molab run train.py
```

The CLI resolves the script, scans the workspace hierarchy, finds eligible (`pending`) runs, and executes them. You no longer create runs manually in Python just to execute them.

## What not to put in the script

The experiment script is **science + declaration only**. These are platform responsibilities — do not re-implement them per experiment:

| Anti-pattern | Use instead |
|---|---|
| `argparse` / Typer for `--workspace` / `--seed` / … | `molab run`, task params, `molcfg.yaml` profiles, `--override KEY=VAL` |
| `sys.path.insert` to a package tree | Install the package (`pip install -e …`); sibling modules work because `molab run` adds the script directory |
| `exp.add_run(..., id=f"…{time.time()}")` + `execute_run` | `exp.run(wf, params=…)` then `molab run`; re-execute with `--rerun [--fresh]` |
| Second `run.start()` after execute to register products | In the task: write under `ctx.workdir`, then `ctx.register` / `ctx.register_metric` |
| Nested CLIs for optional trajectory / cutoff | Typed task parameters (or a second task), set via profile / `--override` |

External tooling may create workspace nodes and validate a workflow, but it **never** drives the runtime: write the declaration-style script, then invoke `molab run`.

## Profiles: Execution Variants in YAML

When one script needs several execution shapes, put the variation in `molcfg.yaml` — don't clone the script:

```yaml
version: 1

defaults:
  epochs: 100
  optimizer:
    lr: 0.001

profiles:
  smoke:
    epochs: 3

  dry-run:
    epochs: 1
    skip_heavy_compute: true
```

Task parameters receive profile fields by name:

```python
@wf.task(depends_on=["fetch"])
def compute(
    fetch: list[float], optimizer: dict | None = None, skip_heavy_compute: bool = False
) -> float:
    if skip_heavy_compute:
        return 0.0
    lr = (optimizer or {}).get("lr", 1.0)
    return sum(fetch) * lr
```

`fetch` binds from the upstream task (graph edge). `optimizer` and `skip_heavy_compute` bind from the resolved profile. Each falls back to its default when the active profile omits the field.

The important design choice: Molab stores the profile and injects it, but **your task code decides what the keys mean**. There is no built-in meaning for `epochs` or `skip_heavy_compute`.

## CLI Verbs

Each verb owns a **disjoint** job. Nothing overlaps, nothing falls back silently:

| Verb | Domain | What it does |
|---|---|---|
| `molab run --dry-run` | nothing written | Imports the script under a throwaway root and prints each workflow's task waves, branches, dependencies and declared run parameters (`--json` for one object per experiment) |
| `molab run` | `pending` only | Creates missing runs, executes pending ones |
| `--resume` | `failed` / `cancelled` | Creates a new Execution and seeds completed tasks |
| `--rerun` | `failed` / `cancelled` | Opens a fresh execution from the top |
| `--rerun --fresh` | `failed` / `cancelled` | Like `--rerun` but also bypasses the cache read |
| `--run ID` (repeatable) | the runs it names | Narrows any of the above to those runs (an id or a run directory name such as `seed=1`), on any backend (`--local`, `--scheduler`, `--compute-target`) |

A profile `config_hash` is content-only and the profile name is only a label. New run ids are UUIDv7. The process exit code follows the attempt that actually ran. `succeeded` and `running` runs are skipped unless you ask for another attempt. Asking again is always explicit.

```bash
molab run train.py --profile smoke
molab run train.py --profile smoke --override optimizer.lr=0.0005
molab run train.py --profile smoke --resume
molab run train.py --profile smoke --rerun --fresh
molab run train.py --profile smoke --rerun --run seed=3 --compute-target hpc
```

`--resume` and `--rerun` are mutually exclusive. Both are profile-aware: the resolved profile is part of the run's identity, so a different profile addresses a different run.

## Scheduler Jobs

```bash
molab run train.py --compute-target hpc --time 12:00:00 -p cpu -A my-account
```

What a job asks for (time limit, partition, account, QoS, CPUs, memory, GPUs, `--python`, `--preamble`) is kept on the attempt. A `--resume` or `--rerun` on the same target asks for the same again, and a flag given then replaces that one option. A target can hold defaults for all of them: *Settings › Compute targets › Edit*. Set a time limit there or on the command line: without one the partition's default applies, and it is often short.

While a job runs, `molab serve` brings its logs, metrics and task states home every 15 seconds; the run's *Molq* tab says why a job waits, when it should start, and why it ended.

## Why Content-Addressed IDs Matter

The CLI folds parameters, profile, and replica index into the run id. Running `molab run train.py` twice with the same params discovers the *same* run — the second invocation sees it's already `succeeded` and skips it. That idempotence means CI scripts can call `molab run` without guards.

## Next Steps

- For the deeper profile model, see [Run Profiles and Reproducible CLI Execution](../guide/run-profiles.md).
- For what gets written to disk, see [Workflow Persistence](../guide/workflow-persistence.md).

## Runnable Example

`examples/getting_started/04_cli_and_profiles/` ships a `train.py` + `molcfg.yaml` pair.
