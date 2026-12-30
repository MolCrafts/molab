# Workspace format

This page is the specification of a molab workspace on disk. It describes what
`molab` writes and reads. A tool that restructures data into a molab workspace
must produce exactly this shape.

Before 1.0 the format changes without a migration path. A tree that an older
molab wrote is refused with an error that names the file and the key at fault.
It is never upgraded in place.

## Principles

1. **One fact, one home.** Each persisted fact has one canonical file.
   Anything else is either rebuilt from the canonical files or is a cache
   under a `.molab/` directory that can be deleted.
2. **Fully recursive.** The workspace, a project, an experiment and a run are
   all *levels*. They share one shape and one set of rules.
3. **Each level is self-contained.** You can copy or move any level's
   directory as a whole. Its facts and its machine state go with it. No
   level keeps its state in a directory above it.
4. **`.molab/` holds only molab's intermediate files.** Each one can be
   rebuilt, or belongs to molab's own running and is read by no experiment.
   It is ignored by git, and deleting it changes no experiment fact.
5. **Git is the history.** Canonical files are committed. Bulk data and
   `.molab/` are not.
6. **The shape is the format.** No file carries a version stamp. Every
   record model rejects unknown keys and requires its required keys, so a file
   of another shape fails validation (`WorkspaceFormatError`, HTTP 409
   `WORKSPACE_FORMAT`).

## Levels

```text
<level>/
├── AGENTS.md           # the level's guide for coding agents
├── index.md            # the level's record (frontmatter) + narrative
├── .molab/             # the level's machine state (locks, catalog, caches)
├── assets/<slug>/      # assets owned by this level (workspace, project, experiment)
├── knowledges/<slug>.md|.html|.tex   # knowledge documents
└── <container>/<name>/ # child levels, each of the same shape
```

| Level | `type` | Child container | Names only this level has |
|---|---|---|---|
| Workspace | `workspace.root` | `projects/` | `.git/`, `.gitignore` |
| Project | `workspace.project` | `experiments/` | `work/` |
| Experiment | `workspace.experiment` | `runs/` | `workflow.py` / `workflow.ir.json`, `lib/`, `scratch/` |
| Run | `workspace.run` | `executions/` | `values/` |

Anything else at a level is a *stray*. `molab check path PATH` refuses to
create one and `molab check tree` reports it.

A directory name is for people. A project or experiment directory is a slug
of its name. A run directory is its parameters, sorted (`dp=5_seed=42`), or a
digest when it has none. The identity of a level is the `id` in its record, a
UUIDv7. A reference between levels cites that id (`molab:run/<id>`), never a
path, so renaming a directory breaks nothing.

## Canonical files

| File | Holds | Written by |
|---|---|---|
| `index.md` (each level) | Frontmatter: `type` and the level's fields. Then a markdown narrative. | workspace |
| `executions/eNN/execution.json` | Everything about one attempt. Immutable once sealed. | workspace |
| `assets/<slug>/asset.json` | One asset: content digest, origin, media type, tags. | workspace |
| `executions/eNN/workflow.json` | The workflow journal: a header and one entry per task. | workflow |
| `values/<sha256>.json` / `.pkl` | Task values, addressed by content. | workflow |
| `knowledges/<slug>.*` | Knowledge documents. | knowledge |
| `executions/eNN/metrics.mlp.jsonl` | Metrics evidence of an attempt. | metrics plugin |

### `index.md`

The frontmatter is the level's record. Its keys are exactly the fields of the
level's model, with `type` first. The body after the closing `---` is the
narrative, which people and agents write. `molab workspace record write`
changes the body and keeps the record.

The record holds nothing that can be derived from the tree. A level's
children are the directories of its child container. A level's documents are
the files of its document container. So a record changes only when a fact of
its own level changes.

## Attempts

A run is the logical definition: parameters, inputs, definition hash. Each
physical attempt at it is a leaf directory, `executions/e01/`, `e02/` and so
on. An attempt id is never reused.

```text
executions/eNN/
├── execution.json      # the attempt: mode, status, owner, environment, error, seal
├── workflow.json       # the node journal
├── run.log  traceback.txt  stdout.log  stderr.log
├── metrics.mlp.jsonl
├── source/  jobs/  checkpoints/  nodes/   # committed to git
└── out/  work/                            # bulk / scratch, ignored by git
```

`execution.json` is the whole record of one attempt. Its `status` goes from
`queued` to `running` (then `finalizing`) and ends as `succeeded`, `stopped`,
`failed`, `cancelled` or `interrupted`. Sealing sets `sealed_at` and freezes
the record. The only later change is `pruned_at` / `pruned_dirs`, written by
prune.

`stopped` means the attempt finished without meeting its goal (a step limit or
a stop rule ended it). It is not a failure, and a resume continues it. Its
`outcome_reason` (left out otherwise) says why, in one sentence.

A person who has looked at a run's failed or interrupted attempt marks it
resolved (`molab runs resolve`). The resolution is a fact about the
experiment's runs, not about the run's definition, so it lives in the
experiment's record: `resolved_runs`, a map from run id to `{execution_id,
resolved_at, resolved_by}`. It names the attempt it closes; a newer failed or
interrupted attempt is open again.

When an attempt starts, it records the digest of each of its run's input
assets: `inputs`, a list of `{asset_id, digest}`, written once and left out
when the run names no inputs. An asset's bytes can be replaced under the same
id, so the pin is what says which bytes the attempt consumed. `molab history
status` compares it with the asset's current digest.

### Liveness

The owner of a running attempt touches the attempt directory itself every 30
seconds. There is no heartbeat file: the directory's modification time is the
signal.

Only a claimed attempt (`running` or `finalizing`) is judged:

- On the owner's host, an attempt whose recorded process is gone is reaped.
- On any host, an attempt whose directory has not changed for 600 seconds is
  reaped.
- A `queued` attempt is never reaped by age. A scheduler job can wait in its
  queue for hours before a worker claims it.

Reaping seals the attempt as `failed`.

## `.molab/`

Every level has its own `.molab/`. It holds molab's intermediate files, and
each one is of one of two kinds:

- **rebuildable**: deleting it loses nothing. A lock is re-created when it is
  needed, a catalog is rebuilt and a cache is recomputed.
- **operational**: it belongs to molab's own running (staging, logs of a
  detached worker, the checker's baseline). No experiment reads it.

A decision a person made is neither kind, so it never lives here (see
[User directory](#user-directory)). Deleting every `.molab/` in a workspace
changes no experiment fact.

The list of what may live there is closed. It is declared in code
(`molab.workspace.machine.MACHINE_ENTRIES`):

| Entry | Levels | Kind | Holds | If deleted |
|---|---|---|---|---|
| `lock` | every level | rebuildable | the lock on the level's record | nothing |
| `*.lock` | every level | rebuildable | creation, attempt, asset and commit locks | nothing |
| `projects.jsonl` | workspace | rebuildable | the catalog of the workspace's projects | rebuilt on the next query |
| `experiments.jsonl` | project | rebuildable | the catalog of the project's experiments | rebuilt on the next query |
| `runs.jsonl` | experiment | rebuildable | the catalog of the experiment's runs | rebuilt on the next query |
| `executions.jsonl` | run | rebuildable | the catalog of the run's attempts | rebuilt on the next query |
| `cache` | run | rebuildable | the workflow node cache | recomputed |
| `asset-replacements` | workspace, project, experiment | operational | staging while an asset's bytes are replaced | an interrupted replacement is abandoned; the asset keeps its old bytes |
| `background` | workspace | operational | logs of detached `molab run --bg` workers | those logs; each attempt keeps its own `run.log` |
| `check` | workspace | operational | `molab check tree --snapshot` snapshots | `--since` has nothing to compare against |
| `validate-baseline.json` | workspace | operational | the `molab check tree --new-only` baseline | the baseline resets |

molab cannot write any other name there: the path function refuses it.
`molab check tree` reports an entry that is not declared for its level
(`machine.undeclared`).

On a filesystem that molab cannot lock (a remote tree), a lock lives in the
user directory instead.

### Catalogs

A level's catalog is a text file, one JSON object per line, named after the
container it lists: `projects.jsonl` in the workspace, `experiments.jsonl` in a
project, `runs.jsonl` in an experiment and `executions.jsonl` in a run.

Line 1 is the header:

```json
{"kind": "molab.runs", "level": "workspace.experiment", "id": "<experiment id>"}
```

Each further line is one direct child. Every row has `dir` (the directory
name), `id` and `stamp`, plus a summary that depends on the child's kind:

| Row | Summary |
|---|---|
| project | `name`, `tags`, `experiments` (count) |
| experiment | `name`, `tags`, `runs` (count), `by_status` (runs per status) |
| run | `parameters`, `inputs`, `attempts` (count), `latest` (`id`, `status`, `started_at`, `finished_at`), `metrics` (the latest attempt's) |
| attempt | `mode`, `status`, `started_at`, `finished_at`, `sealed`, `metrics`, `metrics_end` |

An attempt's `metrics` summarizes each scalar key of its `metrics.mlp.jsonl`
as `{last, step, min, max, count}`. `last` is the value at the largest step;
among values at the same step, or with no step, the one written later wins.
`metrics_end` is how many bytes of the file the summary covers. The file is
append-only, so a refresh reads only what was appended after that offset.

A run's status is its latest attempt's status, or `pending` when it has no
attempt.

`stamp` is the `[mtime, size]` of the child's canonical file (its `index.md`,
or an attempt's `execution.json`). A refresh lists the container once and
rereads only a child whose stamp moved. A row's counts are computed from the
child's own catalog, refreshed first, never from a deeper level. So the
counts are always current, and a query over the whole workspace rereads only
what changed.

The file is rewritten only when it changes, by writing a temporary file and
renaming it. A catalog that is missing, unreadable or of another shape is
rebuilt; it is never an error.

`molab workspace ls [LEVEL] [--json]` refreshes a level's catalog and prints
it.

## `AGENTS.md`

Every level has an `AGENTS.md`. An agent that enters a level reads it, then
enters a child and reads the child's guide. An attempt is a leaf and has no
guide; the run's guide explains how to read one.

molab owns the block between `<!-- molab:begin -->` and `<!-- molab:end -->`.
It is rendered from the same declarations molab acts on, and it depends only
on the level's kind:

1. What the level is: its `type` and record fields.
2. Its legal names, from the same declaration the validator uses.
3. What to do there: the commands for that level.
4. The way down: the child container, its catalog, and "read the child's
   `AGENTS.md` first".
5. The way up: `../../AGENTS.md`. The workspace has no way up.

Everything outside the markers belongs to the user. molab never changes it.

molab writes a level's guide when it creates the level, so the creation
commit includes it. `molab workspace agents sync` rewrites the block at every
level. `molab check tree` reports `agents.missing` and `agents.stale`, and
`molab check path` refuses an edit inside the block (`agents.managed`).

## Git

The workspace is a git repository. Every change molab makes ends in a commit
whose message trailers carry the fact (`Molab-Event`, `Molab-Subject`,
`Molab-Agent`, `Molab-Rel`, `Molab-At`). molab generates the `.gitignore`. It
leaves out:

- every `.molab/`;
- imported asset payloads (`assets/*/payload*`);
- bulk file types (trajectories, model weights, restarts, archives);
- the attempt directories declared unversioned (`out/`, `work/`);
- each experiment's `scratch/`;
- any file over 1 MiB, whatever its name.

### Data remote

An asset's record names its bytes by digest, so the bytes that git leaves out
can live in a content-addressed store: the **data remote**. The root
record's `data_remote` field holds its address, either an absolute path or a
molq destination `cluster:/path`:

```text
<data remote>/sha256/<first 2 hex>/<other 62 hex>        one file's bytes
<data remote>/sha256/<first 2 hex>/<other 62 hex>.dir    a directory's manifest
```

A manifest is JSON, `{"kind": "molab.tree", "files": [{"path", "digest",
"size"}, …]}`. It is written after every file it lists, so its presence means
the directory is complete. Objects are never rewritten or deleted.
`molab history push` sends the remote every managed payload it lacks, and then
pushes git. `molab history fetch` makes each payload the bytes its record
names. It never replaces bytes that the remote does not also hold, unless
asked to with `--force`. See [History and Data](../guide/history-and-data.md).

## User directory

Files that belong to a person rather than a workspace live in
`~/.molcrafts/.molab/`. That includes a person's decisions about one
workspace. These are kept under the workspace's id, so they follow the workspace
when its directory moves:

| Path | Holds |
|---|---|
| `config.json` | operator configuration (`molab config set`) |
| `auth/` | users and sessions of `molab serve` |
| `check/` | the write set of each agent session |
| `workspace_targets.json` | the registry of served workspaces |
| `remote_cache/<target>/` | the local cache of a remote workspace |
| `knowledge.json` | the user's knowledge sources |
| `workspaces/<id>/knowledge.json` | the knowledge sources this person added for one workspace |
| `workspaces/<id>/sharing/` | the projects of one workspace this person approved for publication |
| `locks/` | locks for trees molab cannot lock in place |

## Moving a level

Moving a level's directory takes everything below it: records, guides,
attempts, assets, documents, catalogs and node caches. The catalog of the
level it lands in picks up the new child on its next refresh.

One thing does not move: an asset that a level above owns. If a run's
`inputs` cite a project or workspace asset, that reference does not resolve
after the run moves, and molab says so. To move a subtree whole, keep the
assets it cites at its own level or below.

After `git clone`, no `.molab/` exists. Each is rebuilt when needed; a missing
node cache only means work is recomputed.
