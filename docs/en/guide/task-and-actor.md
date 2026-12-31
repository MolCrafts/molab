# Task and Actor

`Task` and `Actor` are the atomic units of a Molab workflow. `Task` runs once and returns a value; `Actor` runs continuously and yields a stream of values. Both have a **protocol** form (zero-import third-party integration) and a **convenience base class** form (`molab.workflow.Task` / `Actor`).

## Task Semantics

A `Task` is a single async function (or class with `async def execute(self, ctx)`) that consumes the typed output of its upstream task and returns a typed output of its own. The compiled graph runs tasks as soon as their dependencies are satisfied — tasks with no unresolved dependency between them run in parallel.

Three equivalent ways to define a task, all on the same `Workflow`:

```python
# 1. Function decorated with @wf.task
from molab.workflow import TaskContext, Workflow

wf = Workflow(name="pipeline")


@wf.task
async def fetch(ctx: TaskContext) -> dict:
    return {"n": 42}
```

```python
# 2. Subclass the convenience base class
from molab.workflow import Task, TaskContext


class Fetch(Task):
    async def execute(self, ctx: TaskContext) -> dict:
        return {"n": 42}
```

```python
# 3. Any object whose method signature matches Runnable
class ExternalFetch:
    async def execute(self, ctx) -> dict:
        return {"n": 42}
```

All three are interchangeable — the last form **requires no `molab` import**, which is what lets you drop in third-party components unchanged.

## Declaring Dependencies

Dependencies are declared **by task name** (not output name). The return value of an upstream task binds to a parameter of its downstream **named after that upstream task**:

```python
@wf.task
async def square() -> float:
    return 42.0**2


# ``square``'s output binds to the downstream parameter named after it.
@wf.task(depends_on=["square"])
async def add_bias(square: float) -> float:
    return square + 10.0
```

How a downstream parameter is filled, in order:

1. A dict output binds **by key**: `{"energy": -0.7}` fills a parameter named `energy`.
2. A required parameter still empty and named after an upstream task receives that task's **whole output**, so `analyse(simulate: dict)` gets the dict and `compare(simulate: float, exact: float = 1.0)` gets the scalar.
3. A lone remaining scalar binds to the one free parameter, whatever its name.

A run parameter (from `params=`) binds by name in every task. In a task with an upstream it sits beneath the upstream outputs: an upstream dict key of the same name wins. A `**kwargs` parameter of such a task does not absorb run parameters.

For instance registration, chain `.add(...)` calls and compile with `workflow.compile()`:

```python
class Process(Task):
    async def execute(self, ctx: TaskContext, fetch: dict) -> int:
        return fetch["n"] * 2  # upstream output binds by its task name


class Report(Task):
    async def execute(self, ctx: TaskContext, process: int) -> str:
        return f"n = {process}"


compiled = (
    Workflow(name="pipeline")
    .add(Fetch())  # auto-named "fetch"
    .add(Process(), depends_on=["fetch"])  # name inferred from class
    .add(Report(), depends_on=["process"], name="report")
).compile()
```

## Generic Parameters

`Task` is generic over `StateT, InputT, OutputT`. Fill them in only when you want full static typing:

```python
class Fetch(Task[None, str, dict]):
    async def execute(self, ctx: TaskContext[None, str], source: str) -> dict:
        # the source path arrives as a named parameter, not via ambient deps
        return read_records(source)
```

Plain `Task` (no generics) defaults to `Any` everywhere. Build-time configuration is the task instance's own `__init__` arguments — captured automatically as the task's config identity (the cache and the IR both key on it), and read inside the body as plain `self.*` attributes.

## Actor — Streaming Tasks

`Actor` is the streaming variant. Its `run()` returns an async iterator; the compiler detects it structurally via the `Streamable` protocol. Use actors for continuous sampling, stream transformation, and components that run at a different rate than their peers. If your computation is a single call returning one value, use `Task` — actors are more machinery than you need.

```python
# Decorator style
from molab.workflow import TaskContext, Workflow

wf = Workflow(name="stream")


@wf.actor
async def monitor(ctx: TaskContext):
    for item in [1, 2, 3]:
        yield {"seen": item}  # last yield becomes the task output
```

```python
# Subclass Actor
from molab.workflow import Actor, TaskContext


class Monitor(Actor):
    async def run(self, ctx: TaskContext):
        for item in [1, 2, 3]:
            yield {"seen": item}
```

Any object with `async def run(self, ctx)` returning an async iterator satisfies the `Streamable` protocol and can be added via `Workflow.add(obj)` — no molab import required.

### Context and output

A streaming body receives the same `TaskContext` as a batch task **and** binds its non-`ctx` parameters by name in exactly the same way — from `{build-time config} | {upstream outputs | run params}` — so `async def run(self, ctx, source): ...` reads an upstream output as `source` (declare `depends_on` to wire it). The only streaming-specific behaviour is that the engine drives the async generator to exhaustion and records **the last yielded value** as the task's output; a downstream task reads that value bound to a parameter named after this actor, like any other upstream. Streaming bodies are never cached (they are marked `is_actor` at compile time).

### Runtime Boundaries

Supported today:

- Structural detection of streaming tasks via `Streamable` (sets `is_actor`, which disables result caching for that task).
- Driving the async generator to completion and recording the last yielded value as the output.

Not implemented:

- Inter-task message-passing channels (`receive` / `send` / `emit`). An earlier, never-wired channel surface was removed — every path raised `NotImplementedError`. If you need streaming *between* concurrently-running tasks, open an issue; today an actor yields outputs, it does not exchange messages mid-run with peers.

Relevant code: `molab.workflow.task.Actor`, `molab.workflow.context.TaskContext`, `molab.workflow.protocols.Streamable`, and the drain loop in `molab.workflow._engine.node`.

## Task Name Resolution

| Form | Name source |
|------|-------------|
| `@wf.task def fetch(...)` | Function name (`fetch`) |
| `@wf.task(name="X")` | Explicit `name=` |
| `Workflow.add(FetchTask())` | Class name converted to snake_case, minus trailing `_task` / `_actor` → `fetch` |
| `Workflow.add(Fetch(), name="X")` | Explicit `name=` |

`depends_on` values must match one of these resolved names exactly.

## Runtime Fan-Out and Fan-In

Fan-out over a runtime-produced list is declared with `wf.parallel`:

```python
wf = Workflow(name="fan-out", entry="scatter")


@wf.task
async def scatter() -> list[int]:
    return [1, 2, 3, 4]


@wf.task
async def compute(value: int) -> int:
    return value**2  # one element binds positionally to `value`


@wf.task
async def reduce(values: list[int]) -> int:
    return sum(values)  # the collected results, one per element, in order


wf.parallel(map_over="scatter", body="compute", join="reduce", max_concurrency=2)
```

The runtime runs `compute` once per element of `scatter`'s output and delivers the collected results to `reduce`. See [Control Flow](control-flow.md) for branches and loops.

## Selection Guide

| Pattern | Use |
|---------|-----|
| One-shot computation, single value returned | `Task` |
| Streaming / continuous / event-driven | `Actor` |
| Third-party class you don't want to subclass | Structural `Runnable` / `Streamable` (just implement the method) |
| Fan-out over a list produced by an upstream | `wf.parallel(map_over=..., body=..., join=...)` |

For a broader walk-through, see the [Quick Start](../getting-started/quick-start.md). For the exact TaskContext API see [task-context.md](task-context.md).

## Runnable Example

`examples/workflow/task_and_actor.py` executes the decorator style, OOP registration, protocol form, and a streaming actor in one script.
