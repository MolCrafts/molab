# Track a Run

The workflow layer describes computation. The workspace layer preserves the record. As soon as you care about reruns, parameter sweeps, or artifacts, you need both.

## The Persistent Hierarchy

Molab stores state as four nested levels:

| Level | Role | Example |
|---|---|---|
| **Workspace** | Root directory | `./lab` |
| **Project** | Groups related work | `qm9` |
| **Experiment** | One repeatable definition | `baseline` |
| **Run** | One concrete execution | `lr=0.001` |

An experiment says *what should be repeatable*. A run records *what actually happened*. That separation is the heart of the model.

```python
import molab as me
from molab.workflow import Workflow

wf = Workflow(name="baseline")


@wf.task
def train(lr: float) -> dict:
    return {"loss": lr * 100}


@wf.task(depends_on=["train"])
def report(loss: float) -> float:
    return loss


# Create the hierarchy (add_* is idempotent create-or-get)
ws = me.Workspace("./lab", name="lab")
exp = ws.add_project("qm9").add_experiment("baseline")
```

## Execute One Tracked Run

`run.execute(wf)` is the entire driver — lifecycle, execution, and persistence in one call:

```python
run = exp.add_run(params={"lr": 1e-3})
result = run.execute(wf)
print(run.executions[-1].status.value, result.outputs["report"])  # succeeded 0.1
```

The run's directory now holds `run.json` (logical definition only) and `executions/e01/` (the attempt: `execution.json`, `alive` heartbeat, per-task outputs under `out/` and `artifacts/`). Read it back in a later session:

```python
same_run = exp.get_run(run.id)
print(
    same_run.executions[-1].status.value,
    same_run.get_result("report", execution_id=same_run.executions[-1].id),
)  # succeeded 0.1
```

## Failure, Resume, Rerun

A failing task raises `RunFailedError` and the run is persisted as `failed`. Molab **never falls back silently** — each state either executes, resumes, or raises with instructions:

| Run status | `run.execute(wf)` behavior |
|---|---|
| `pending` | Execute from the top |
| `failed` / `cancelled` | Refuses — retrying is explicit: pass `resume=True` or `rerun=True` |
| `failed` / `cancelled` + `resume=True` | **Resume** — seed completed tasks, recompute the rest |
| `failed` / `cancelled` + `rerun=True` | **Rerun** — fresh attempt from the top |
| `succeeded` | Refuses — read results instead |
| `running` | Refuses — cancel first (`run.cancel()`) |

```python
# docs: skip — resume/rerun only applies to failed/cancelled runs; the run above succeeded
# Resume a failed run (reuse completed task outputs)
run.execute(wf, resume=True)

# Rerun from scratch in a new attempt
run.execute(wf, rerun=True)

# Rerun and also bypass the content-addressed cache
run.execute(wf, rerun=True, fresh=True)
```

## Sweeps

One workflow on many parameter cells. `exp.sweep()` materializes one run per cell; `RunSet.execute()` drives every pending run:

```python
scan = ws.add_project("qm9").add_experiment("lr-scan").sweep(wf, {"lr": [1e-3, 1e-4, 1e-5]})
summary = scan.execute()

# Each row: params + status + per-task outputs
for row in summary.to_records():
    print(row["lr"], row["status"], row["report"])

# Find the best
best = summary.min_by("report")
print(best["lr"], best["run_id"])
```

`to_records()` yields plain dicts — use any analysis stack you want. `min_by()` / `max_by()` find the run with the smallest or largest value for a given output key.

## CLI Registration

Bind the compiled workflow to the experiment so `molab run` can discover it:

```python
exp.define(wf, params={"lr": [1e-3, 5e-4]})
```

Now `molab run` owns run selection, profiles, resume flags, and scheduler-backed execution over the exact same runs. See [CLI and Profiles](cli-and-profiles.md).

## Add a Run with a Fixed ID

For reproducible references, pin a run id explicitly:

```python
pinned = exp.add_run(params={"lr": 5e-4}, id="baseline-default")
```

Sweep-derived runs get content-addressed ids from their parameters, so re-declaring the same sweep is idempotent.

## Runnable Example

`examples/getting_started/03_tracked_run.py` executes one tracked run and prints the on-disk layout.

## The golden path

`examples/getting_started/04_golden_path.py` walks the whole loop in under a second, with no external solver: a 1D Ising chain sampled by Metropolis Monte Carlo at three temperatures, one tracked run each. `simulate` registers its energy trace; `compare` measures the error against the chain's exact energy, -tanh(1/T), and registers that comparison. The run with the largest error is harvested into a `Finding`, whose number must be a point in an asset the run registered — the document cites `molab:asset/<id>#/abs_error`, not a copied value. Last, `molab check tree`'s rules confirm the workspace is still legal. Two binding rules show up on the way: a run parameter reaches only the root task, and a dict output binds by key, which is how `compare` receives both `energy` and `temperature`.

`examples/getting_started/05_golden_path_lammps.py` is the same loop with a real solver: a Lennard-Jones liquid in LAMMPS at three temperatures. The task writes its input into `out/simulate/`, runs `lmp`, and registers `log.lammps` and the `result.json` that LAMMPS writes itself with `print … file`, so the example parses no solver format. The Finding cites the hottest run's potential energy as `molab:asset/<id>#/pe`. It needs a LAMMPS binary (`$MOLAB_LMP`, or `lmp` / `lmp_serial` / `lmp_mpi` on `PATH`) and runs in a few seconds.
