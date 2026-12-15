# Assets

An Asset is one registered file: one id, one content, one ref `molab:asset/<id>`. Each asset owns one slot: its title for an import or link, its run and title for an attempt's product. The same bytes registered again return the existing ref. New bytes in an occupied slot replace the old ones and keep the id, so `molab:asset/<id>` always names the run's current product; git keeps the old record. Logs are refused: they are evidence, not products.

For imports and run products the record and the payload live together under the workspace, a project, or an experiment: `assets/<slot>/asset.json` plus the payload file beside it. An import's slot is its title (`assets/brief/`); an attempt's product is slotted by run (`assets/model-pbix-br--network-data/`). A slot never grows a `-2` suffix. Sealing an attempt commits its run's slots, so the tree is clean afterwards. A run does not store a second product record. "What did this attempt register?" is `run.produced_assets(execution_id=None)`: the latest attempt when no id is given, none for a run that has not run.

Files a task writes under `out/<task>/` or `work/` are not assets until something registers them. Logs, `traceback.txt` and `metrics.mlp.jsonl` are evidence of the attempt. `ctx.checkpoint` writes a file under `checkpoints/` and returns a path.

## Register

A task registers a file it wants the next run to be able to open:

```python
@wf.task
def simulate(ctx):
    path = ctx.workdir / "final.xyz"
    path.write_text("...")
    return ctx.register(path, title="structure")
```

Inside a task, `ctx.register` returns a marker. The engine copies the bytes next to the asset record and records `molab:asset/<id>` as the output. The working file stays where the task wrote it, so `out/` and `work/` can be pruned later. The task opens paths; it does not look up the library. A driver that already holds `run.start()` calls the same name and gets the `Asset` back directly.

Import bytes that did not come from a run with `{scope}.import_asset` (or `{scope}.assets.import_asset`). Import is an origin, not a second type.

## Link existing data

For a large file or directory already on a shared filesystem, use an absolute path.
The execution host needs read access at that same path.

```bash
molab asset link trajectory /shared/run_01 -p demo
molab asset info ID
molab asset verify ID
```

```python
asset = project.link_asset("trajectory", "/shared/run_01")
run = experiment.add_run(inputs=(asset.id,))
```

The Python method `scope.assets.link_asset` works at workspace, project and experiment
scope. HTTP clients can post `{"name":"trajectory","path":"/shared/run_01"}` to
`/api/projects/{project_id}/assets/link` on a writable server. The server reads the path
under its own account. Only grant write access to trusted users.

Registration streams the bytes once. Only `asset.json` lives in the slot.
Its external origin records the absolute location and each file's size and nanosecond
modification time. Data sync leaves these bytes alone. Deleting the asset removes
only the record. A run receives the original path, so treat inputs as read-only.

Links and imports share a title slot and a workspace-wide content identity.
Identical content returns the existing id and keeps its storage mode, even across
titles. Linking the same title again refreshes a link's location and file stats.
New content in that slot keeps the id unless another asset already owns that digest,
in which case the existing asset wins and the old slot is removed.

`info` checks metadata without hashing. It reports `missing` for an unavailable
path or lost member, `changed` for a new member or different size or modification
time, and `ok` otherwise. A run refuses drifted inputs before starting and names
the first difference. Use `verify` to detect edits that preserve size and time.
Verification leaves the record untouched, even on failure. Review the data and
repeat `link` with the same title to accept a change.

## The next run

Name the ids on the run. At execute time they bind into the root task the way parameters do: `inputs` is `tuple[Path, ...]` in `run.inputs` order, and a title that is a unique Python identifier also binds as a parameter of that name. A title that matches a parameter, including a parameter named `inputs`, is an error.

```python
produced = run.produced_assets()
structure = next(asset for asset in produced if asset.title == "structure")
nxt = exp.add_run(params={"temp": 300}, inputs=(structure.id,))


@wf.task
def analyze(ctx, inputs: tuple[Path, ...], structure: Path):
    text = structure.read_text()
```

Inside one graph, a downstream task receives the path resolved from the ref. The journal stores the ref string. Without an execution, the string is left as it is.

## Query

```python
produced = run.produced_assets()
payload = produced[0].content  # digest and size; the file is asset.file
```

`{scope}.assets` is that scope's repository. An `asset.json` that does not validate (an older molab wrote it) raises `WorkspaceFormatError`. Nothing rewrites it: before 1.0 the on-disk format changes without a migration path, so re-register the bytes.

## Knowledge

Harvest cites `molab:asset/<id>` for each asset the latest attempt registered, together with the run and the experiment. Workflow does not import knowledge. The ref is the link.
