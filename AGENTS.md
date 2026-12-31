# AGENTS.md — molab

The single instruction file for every coding agent in this repository (Claude
Code reads it natively; Codex and others read it by name). The repository
carries no `.claude/` tree: stable decisions live here, and step-by-step
procedures live as standard Agent Skills in `.agents/skills/`.

## What this is

molab is a git-native experiment workspace for computational simulation —
Python (FastAPI + a self-owned workflow engine) + TypeScript/React 19 UI,
shipped as one wheel. The repository is mixed-language and the project is at
the experimental stage; the architecture is layered (see `## Architecture`).

| Path | What |
|---|---|
| `src/molab/` | Python source |
| `apps/web/src/` | TypeScript source (the web UI) |
| `apps/vsc-ext/` | VS Code extension |
| `apps/dsh/` | DSH (WiSE) sidebar bundle `@molcrafts/molab-dsh`; standalone npm package, not a root workspace member |
| `tests/` | Python tests, mirroring `src/molab/` |
| `docs/` | public docs |

This file carries the invariants; the module-level detail is in `##
Architecture`.

## Design preferences

### Hard invariants (do not change casually)

- **Before 1.0, no backward compatibility.** Every refactor may break the API
  and the on-disk format. Write no migration, no legacy read path and no shim;
  delete compatibility code you meet. A tree an older molab wrote is refused
  with a clear error, never upgraded.
- **One home per fact.** Each persisted fact has one canonical file. Everything
  else is rebuilt on read, or is molab's intermediate state under a level's own
  `.molab/`, which can be deleted whole without changing any experiment fact.
- **References are ids, not paths.** A cross-subsystem reference is a `molab:`
  ref built by `molab.workspace.refs` (`MolabRef` / `parse_ref` / `REF_SCHEME`
  / `is_ref` / `ref_of`). No path is parsed back into an identity. A knowledge
  document's path is its identity, and that is the only exception.
- **A registered file is the handoff.** `ctx.register` mints one Asset and
  records `molab:asset/<id>`. The next `add_run(inputs=…)` names those ids. At
  execute time they resolve to paths and bind into the root task the way
  params do. Harvest cites that ref. Workflow does not import knowledge; the
  ref is the link.
- **The owner writes; everyone else asks.** Workspace writes each Folder's
  `index.md` (its record and its narrative, both through
  `workspace.entity_record`, D88; there is no derived block) and
  `execution.json`, and asset bytes. Workflow writes the journal and the
  node-cache contents. Knowledge writes knowledge documents
  (`<host>/knowledges/<slug>.md` or `.html`).
- **Only a public contract crosses a subsystem.** Workflow and knowledge do
  not import a workspace name that starts with `_`, and they do not assemble a
  workspace path. Workspace never imports workflow or knowledge, and it
  carries no knowledge vocabulary. Workspace does own `bind_workflow`, the
  `workflow_kind` association, and the `set_run_executor` seam; those are not
  a leak.
- **Executions are append-only.** A record starts from QUEUED once, inside
  `ExecutionRepository.start`. After seal the record is immutable. The only
  post-seal field set is `pruned_at` / `pruned_dirs`, written only by
  `mark_pruned`. Prune keeps the record, and an `eNN` id is never reused.
  Resume always creates a new derived Execution.
- **Provenance before work; history after the write.** Creation-time facts
  land in the record before the job is submitted, and start-time facts land
  before the first task. The git commit follows the files it describes and
  never blocks the science.
- **Only the owner mints an id.** Workspace allocates entity ids, `eNN`, and
  asset ids. A new workspace's id (in the root `index.md` record) is a UUIDv7
  minted only for a new workspace, persisted create-if-absent at `materialize`
  (a handle that finds the root record already written adopts the id on disk)
  and never rewritten afterwards. Workflow computes `workflow_hash`.
- **A cache is keyed by identity and covers every input.** The node cache lives
  at `run.machine_dir() / "cache"`, which is `<run>/.molab/cache/` and moves
  with the run's directory. The key covers the snapshot, the inputs, and the
  effective config.
- **MolRec layering:** molrec is a **protocol**, not a library — follow it by
  convention; **never `import molrec` in production** (a conformance suite, if
  added, is a test-only extra). A molab **Run is a host**, not a MolRec record
  (its `index.md` record + per-attempt `execution.json` ≠ molrec `meta` /
  `status`). Scientific packages follow the external spec (Zarr root). **Nobody
  owns a format except the package that can parse it.** molrs owns the solver
  formats; molplot displays and **registers no reader**, molab ships none
  either. **The frontend never asks Python about a format.** The server is a
  filesystem to it: list an attempt's files, hand back bytes. Everything else —
  which file is plottable, what the numbers mean — is decided in the browser by
  a `MetricReaderContribution` (`format` / `patterns` / `claims(text)` /
  `read(source, request)`) contributed by `plugins/molrs` (in `apps/web/src/`),
  which parses via **`@molcrafts/molwasm`**, built from the pinned molpy. A chart therefore comes straight from
  `log.lammps` with no server-side parsing, and adding a format needs no server
  change. There is no `/molplot` read route and no format endpoint;
  `molplot/ingest` (persist to the WAL) is the only server-side format path
  that remains. `@molcrafts/molwasm` is imported **only** through `lib/molrs.ts`
  (one WASM instance; no plugin depends on another). Nothing is privileged — molab's own `*.mlp.jsonl` is
  contributed like any other format. **The viewer sets the resolution, in
  simulation steps**: molplot passes `MetricReadRequest.stepInterval` ("a point
  every 10 000 steps") and each reader thins **per series** on the step axis.
  Never per row — a solver's thermo frequency changes between restart blocks (a
  real run here writes every 576-1000 steps), so every Nth row samples one
  stretch of a run denser than another, and the viewer would have to know a row
  count it cannot know. A record with no step is a one-off scalar and is always
  kept. Readers cache parsed tables by `path@revision` so a re-read re-slices
  instead of re-parsing. Server-side, the same formats reach `ingest_run`
  through the `molcrafts.metric_readers` entry-point group (molpy's
  Python binding) — one Rust parser, two bindings, never two implementations.
  **A project's own readers run at ingest, never at view time** (owner
  decision 5, redesign v2): a format nobody packages (a training script's
  text log) gets a Python class following the same `MetricReader` protocol in
  a file under the project (`work/readers/`), registered in the project
  record's `config.metric_readers` (`[{name, source: "work/readers/x.py:Cls",
  patterns: [...]}]`, the registration's one home;
  `plugins/metrics_ingest/project_readers.py`). `ingest_attempt` (what `molab
  runs ingest-metrics` and `molplot/ingest` call) loads them with
  `source_loader`, asks each first — only about a file whose attempt-relative
  path matches its gitignore-style patterns and that its `sniff` accepts —
  and writes their records into the attempt's `metrics.mlp.jsonl`. A reader
  that does not load is a per-reader error (a skip at ingest, an `error` in
  the list), never a crash. The browser still reads only `*.mlp.jsonl` and
  molwasm formats and never asks Python about a format when it draws.
  `molab project readers add|ls|test|remove` and `GET|POST
  /projects/{p}/readers`, `POST …/readers/{name}/test`, `POST
  …/readers/test` (a dry run of a spec not registered yet), `DELETE
  …/readers/{name}` are the surface; a config change is one
  `ProjectConfigured` commit. The project Metrics tab's saved views live
  beside them in `config.metrics_views` (`molab.plugins.metrics.views`,
  `GET|PUT /projects/{p}/metrics-views`), also one `ProjectConfigured`
  commit per change.
  `molab.plugins.metrics` still owns the *writing* surface
  (`executions/eNN/<stem>.mlp.jsonl` WAL, default `metrics.mlp.jsonl` beside
  `run.log`) through the `workspace.metrics_seam` inversion seam; ingest
  persists reader output there and is always **optional**, and must exclude its
  own destination or it reads the file it is appending to. Conventions live in
  molab / molvis / molplot products, not UI-plugin patches. **Charts: molplot
  only** — molvis opens structures (PDB / XYZ / dumps / `*.mrec` Zarr) and
  claims no solver log, so no file is offered behind two tabs one of which
  cannot draw it. There is no server-side log parser either: the `lammps-log`
  route and its `LammpsLogResponse` schema are gone, because a regex in a
  FastAPI handler is a second implementation of a format molrs already owns.
- **Extension points.** Third-party packages attach through entry points —
  `molab.cli_plugins` / `molab.server_plugins` / `molab.ui_plugins` — and molab
  ships none: - **CLI** — a `molab.cli_plugins` entry point names a CLI plugin
  object. A plugin attaches to the app it is handed and **never reaches into
  another package's command tree**. - **Server** — a `molab.server_plugins`
  entry point names a server plugin (`register` / `startup` / `signal_shutdown`
  / `shutdown`). Same process, same port, same session cookie; `create_app`
  never names a route module it does not own. **A plugin owns its wire**: its
  request/response models live in its own package, not in molab's
  `server/schemas/`. - **UI** — a `molab.ui_plugins` entry point names a UI
  bundle (served from `/api/plugins/{id}`). - **Inversion seams** — a lower
  layer exposes a registration function and a higher layer (or the layer
  itself, lazily) installs the implementation, so no arrow of the Layer DAG is
  reversed: `molab.workspace.scaffold.set_level_scaffold` (each new level's
  `AGENTS.md` and a project's starting documents; `molab/__init__` registers
  `services.agent_guide.sync_level_files`),
  `molab.workspace.run.set_run_executor` (`Run.execute` / `RunSet.execute` /
  `Run.get_result`; `molab/__init__` registers a lazy proxy that loads
  `molab.workflow` on first call), `molab.workspace.metrics_seam`
  (`set_metrics_writer_factory` / `set_metrics_log`; `molab.plugins.metrics`
  registers the metrics WAL writer and its windowed reader at `import molab`;
  the node cache reads a task's records back from the WAL by `tags.task` — the
  body's, a process worker's and a child's alike — and replays them on a hit),
  `molab.workspace.experiment.set_workflow_executor` (`Experiment.run`; wired
  at `molab/entry.py` to `_execute_experiment`). Knowledge registers no
  concept-created hook; that module was removed. - **Named exception (D-1,
  drop-harness):** molab registers nothing in `molab.cli_plugins` /
  `molab.server_plugins` after D86; the channels are kept by user decision as
  public extension points (exercised by
  `tests/test_plugins/test_cli_discovery.py` / `test_server_discovery.py`), an
  explicit exception to "No speculative code in `src/`".
- **Layer DAG** (enforced by `tests/test_<layer>/test_import_guard.py`):
  `services → workflow + workspace`, `workflow → workspace`, and `knowledge →
  workspace` — the last **one-way and function-body only**. `molab.services`
  (`operator_config` / `auth`) sits below CLI/server — CLI and server import
  services, never each other. Any other arrow is an architectural defect.
  - Cancel and prune each have one core. `cancel_execution` calls
    `molab.workspace.lifecycle_ops.cancel_run` (the CLI's `molab runs cancel`
    calls it too). `POST …/runs/{id}/prune` calls `plan_execution_prune` /
    `apply_execution_prune`, the same pair `molab runs prune` calls. `molab
    runs delete` calls `molab.services.run_delete.delete_run` (the citation
    check), which calls `lifecycle_ops.delete_run`: refused while an attempt
    is active or the run has products and no `--with-assets`; it removes the
    run directory and its products, refreshes the catalogs that list it, and
    is one `RunDeleted` commit.
- **Workflow public API**: decorator and OOP styles on `Workflow`.
  `wf.compile()` freezes a `CompiledWorkflow` (`compile_registrations` is the
  only lowering). `wf.run()` / `await wf.arun()` run that graph in memory and
  call `WorkflowRuntime.execute`. A tracked run is `run.execute(wf)` /
  `exp.define(wf)`, which compile internally. Task bodies may be plain `def`
  **or** `async def` (sync bodies run via `asyncio.to_thread`, never blocking
  same-level parallelism). `Workflow` / `TaskContext` / `WorkflowRuntime` are
  re-exported lazily at the top level — `import molab` must stay light (no
  `pydantic_graph` in `sys.modules`; the dependency itself was removed).
- **CLI shape.** Fourteen top-level names: the verbs `init` / `run` / `serve`
  and the groups `project` / `experiment` / `runs` / `asset` / `knowledge` /
  `history` / `workspace` / `target` / `check` / `config` / `auth`. A command
  lives in the group of the noun it acts on (`molab target exec`, `molab
  workspace record write`, `molab experiment scratch clean`); a new top-level
  name needs a reason no group gives. `molab run --dry-run` writes nothing.
  **One spelling for every command** (`cli/_address.py`, `cli/_out.py`;
  `docs/en/reference/cli.md`, pinned to the command tree by
  `tests/test_cli/test_agent_access.py`): the workspace is `-ws` (never
  `--path`); a project is `-p`; an experiment is `-e` (with `-p`, or unique
  across projects); a run is one positional `RUN` (id, `molab:` ref or
  directory, `run_of`), never `PROJECT EXPERIMENT RUN`; an attempt is `-x eNN`.
  Every read command takes `--json` and prints one JSON document on stdout with
  workspace-relative paths; every error goes to stderr (`err_console` / `fail`,
  `Error:` plus the names that do exist), exit 1, and 2 for usage. `molab runs
  logs RUN [--stream run|stdout|stderr|traceback]` reads an attempt's text logs
  (`execution_fields.ATTEMPT_LOGS`).
- **Interface naming contracts (frozen — reject new spellings).** `params` is
  the one kwarg spelling across the hierarchy (`add_experiment(params=…)` /
  `add_run(params=…)` / `run(wf, params=…)`). `cancel` is the stop verb (see
  verb law); the operator config file is `~/.molcrafts/.molab/config.json`
  (`services/operator_config.py`: load / save / set — CLI, server and
  `services.auth` share one loader, the CLI (`molab config set`) is its only
  writer, and nothing is copied into `molab.config`). Knowledge documents use
  `write` / `read` (not `set_body` / `body` / `write_head`). Run working paths:
  `run.path` (alias `run.run_dir`) is the run root as `pathlib.Path`; `workdir`
  is the current context's scratch (`RunContext.workdir` /
  `TaskContext.workdir`) — never `work_dir`. The disk is `workspace.fs`
  (`FileSystem`: local / remote / cached) — Folders do not own a filesystem.
  User byte writes go through `folder.files` (`FileStore` rooted at that
  folder). Run identity (the run's `index.md` record) holds only the logical
  definition (params / `inputs` / `definition_hash` / revision links); hot
  state lives in the per-attempt `executions/eNN/execution.json` (`Execution`),
  and the owner heartbeat is the mtime of the attempt directory
  `executions/eNN/` itself (no heartbeat file; only a claimed attempt is
  judged). Framework byte writes under an attempt go through one `FileStore`:
  `ctx.files.put` / `append` (atomic via `molab.atomicio`) writes into
  `executions/eNN/work/`, the framework's scratch tier
  (`ExecutionContext.files`, `execution_dirs.WORK`); task files land in
  `executions/eNN/out/<task>/` through `TaskContext.workdir`; every `index.md`
  record and `executions/eNN/workflow.json` / `execution.json` are written
  atomically via `molab.atomicio`. A file worth citing is an Asset:
  `ctx.register(data, *, title, ...)` copies the bytes into the experiment's
  `assets/<slug>/` and returns the asset (`asset.ref` is `molab:asset/<id>`).
  The working file stays where the task wrote it. The same bytes registered
  again return the existing ref. Import external data with
  `{scope}.import_asset`. Query with `{scope}.assets` and `assets_produced_by`.
  The node cache stores that ref string under `<run>/.molab/cache/` and does
  not restore bytes. Do not add `emit_artifact`, `register_artifact`,
  `data_assets`, `promote`, or `ctx.find_asset`.
- **`Workspace → Project → Experiment → Run` is a `Folder` family.** Generic
  CRUD (`add_folder / get_folder / has_folder / list_folders / remove_folder`)
  plus typed semantic sugar per subclass (`add_project / add_experiment /
  add_run / …`). **There are no children-index files** — the directory tree
  *is* the index, so `list_folders` scans the container and nothing can drift
  from disk; a record holds no list of its children. `get_folder` /
  `has_folder` / `remove_folder` accept a directory name, a display name, or
  the entity's id. `add_project` / `add_experiment` are idempotent on display
  name; `add_run` is idempotent only on an explicit `id=` — every other call
  allocates a fresh run.
- **OpenAPI surface** under `src/molab/server/routes/`; the web UI regenerates
  against it (repo root: `npm run generate:api`). Don't hand-edit
  `apps/web/src/api/generated/`.
- **Private subpackages** — never import from outside their owning layer:
  `workflow/_engine/` (the self-owned execution engine).
- **The self-owned engine and molq are evaluated decisions, not defaults.**
  Temporal / Ray / AiiDA / PSI/J were each assessed against source and release
  data and rejected as replacements: they lose on the one-source-of-truth law
  and on one-wheel distribution. The standing verdict stays inline here; the
  evidence file for that assessment is missing.

### Data type ownership

Each conceptual data category lives in exactly **one** layer. Cross-layer
references flow downward through the public surface of the lower layer —
`workflow` imports `workspace.Run` is fine; `workspace` importing
`workflow.Workflow` is forbidden.

**Pydantic vs plain class.** Pure data types (events, configs, results,
lineage records, IR nodes) are `pydantic.BaseModel(frozen=True)`. Runtime
containers carrying live instances (callables, asyncio objects, services) are
plain Python classes with explicit `__init__`.

### UI

- **UI components.** Compose Fluent UI v9 controls in the feature that owns
  them. Import controls, Griffel and tokens from `@fluentui/react-components`
  and icons from `@fluentui/react-icons`. Workbench plugins inherit the web
  root's provider through host-resolved imports. DSH and the VS Code webview
  each provide the theme of their host. Run `npm run check:ui` at the root to
  check all four surfaces.
- **UI server state.** **TanStack Query v5 is the only server-state cache.**
  The client factory is `apps/web/src/lib/query-client.ts`
  (`createAppQueryClient`). Query keys live with their domain:
  `apps/web/src/app/state/entityQueries.ts` (`projectKeys` / `assetKeys` /
  `runKeys`), and `apps/web/src/plugins/knowledge/queries.ts`. A mutation
  calls `queryClient.invalidateQueries` for the keys it changed. A component
  does not fetch in a `useEffect` and does not keep server data in `useState`.
  Polling is a fallback for when the SSE change stream is down, gated on data
  (a terminal run stops its own interval) and never runs on a hidden tab.
  `zustand` is installed but unused — do not reach for it for server state.

## Testing

Tests mirror source: `tests/` ↔ `src/molab/`, and `apps/web/src/` for the web
UI. These tests lock the architectural rules described below:

- **Import guards.** The Layer DAG is enforced by
  `tests/test_<layer>/test_import_guard.py`; the knowledge and services guards
  are AST source scans (see `## Architecture` for why a `sys.modules` probe
  cannot work for knowledge).
- **Contract tests.** `tests/test_fs/test_import_weight.py` (`import molab.fs`
  stays stdlib-only), `tests/test_workflow/test_engine_boundary.py` (no
  `pydantic_graph` anywhere in `src/`, full-src AST scan),
  `tests/test_workflow/test_cache_contract.py` (cache key and location),
  `tests/test_workspace/test_run_identity.py` (one `definition_hash`), and
  `tests/test_plugins/test_cli_discovery.py` / `test_server_discovery.py` (the
  kept plugin channels).

## Build and gates

```bash
uv sync --extra dev                                    # install
ruff format --check src/ tests/ && ruff check src/ tests/ && ty check src/   # check
pytest tests/ -q                                       # test (as the pre-push hook and CI)
pytest {path} -v                                       # one test file
pytest tests/ --cov=src/molab --cov-report=term-missing   # coverage
npm run generate:api                                   # regenerate the web API client (repo root)
npm run dev:web                                        # dev server, http://localhost:5173 (MSW mock)
```

The checks are listed in `.github/ci.toml`: a push runs all that it can break, and
GitHub repeats them (`docs/en/development/index.md`, "CI and release"). `molci check`
runs them by hand.

## Architecture

```
  third-party plugins     molab.cli_plugins / molab.server_plugins / molab.ui_plugins
    │                      entry points (molab ships none — D-1)
    ↓
  molab                   the scientific-workflow platform
    ├─ cli, server         application shells
    ├─ services            operator_config / auth
    ├─ workflow ─→ workspace
    └─ knowledge ─→ workspace
```

molab's Server + CLI sit on top of **`molab.services`** (the
application-service layer: `operator_config` / `auth` — one backend code path
for "Python operation = UI operation" ("Python 操作 = UI 操作")). UI is downstream
of the server's OpenAPI. Cross-layer primitives (`molab.path`,
`molab.profile`, `molab.entry`, `molab.atomicio`, `molab.ids`, …) sit above
workspace and may be cited from any layer. **`molab.knowledge`** sits just
above `workspace`: it owns the OKF storage substrate (a document is a
directory, or a `knowledges/<slug>.md` file, whose path is its identity);
documents are `<host>/knowledges/<slug>.md` or `<slug>.html` files.
**`molab.knowledge` depends on `molab.workspace` (function-body imports only);
`molab.workspace` must not import `molab.knowledge` at all.** `molab.config`
is the process-global in-code config — a live `molcfg.Config` instance defined
in `molab/__init__.py`, never read from env. **Named exception (D-2,
drop-harness):** it is kept by user decision although no molab module reads it
after D86, an explicit exception to "No speculative code in `src/`".
`molab.profile` is the separate file-based, per-run profile config
(`ProfileConfig` / `MolCfg` / `load_molcfg`).

### Layer charters

**`molab.fs`** — layer-0 primitive; the filesystem seam, shared by `workspace`
and `knowledge`.

- Owns the `FileSystem` Protocol + `PathArg` / `StatResult` / `DirEntry`
  (`base.py`), the single `LocalFS` (`local.py`), and `memo.py` (`StatMemo`) /
  `profile.py` (`FsProfile` / `detect_fs_profile`) / `window.py`
  (`read_text_window`). `fs_remote` / `fs_cached` stay in `workspace` — they
  bind `molq`, and keeping them there is what makes `import molab.fs`
  stdlib-only (locked by `tests/test_fs/test_import_weight.py`); every module
  added here stays stdlib-only too.
- **One** `LocalFS` class, re-exported by
  `workspace/{fs,fs_local,gitignore}.py` as the *same object*. This is
  load-bearing: `Folder.move_to` gates on `isinstance(self._fs, LocalFS)`, so
  a second parallel class would make that check silently False on a perfectly
  local tree.
- **`ls` and `read_range` are required Protocol members**, not optional
  accelerators. `ls()` is plain `ls`: sorted names, and a name starting with
  `.` stays hidden. `a=True` / `A=True` / `l=True` are `ls -a` / `ls -A` / `ls
  -l`. `l=True` returns `DirEntry` (type, size, mtime) in one pass. A walker
  that needs every real child, including dotfiles, calls `ls(A=True)` or
  `ls(A=True, l=True)` instead of listing and then probing each child with
  `is_dir`. `read_range(path, offset, length)` reads a window. Every
  implementer implements both. A reader that slurps a whole file to show its
  tail is the bug pattern this exists to prevent.

**`molab.knowledge`** — just above `workspace`: file documents under each
host; it reaches `workspace` only through function-body imports.

- **A knowledge document is `<host>/knowledges/<slug>.md` (YAML frontmatter +
  markdown) or `<slug>.html` (the frontmatter as JSON in `<script
  id="molab-record">`, body of `<molab-markdown>` blocks and `<molab-…>`
  elements), or `<slug>.tex` (a `Manuscript`, the only class stored so: the
  record as JSON in a leading `%%` comment block, `molab.texdoc`; links as
  whole-line `%` comments; each `\cite` key names a `Literature` in its host
  or above, which is its `cites` edge and the source of `molab knowledge
  bib`).** One slug, one format; a class declares the formats it takes
  (`Concept.FORMATS`). Path is identity. The frontmatter carries `class:` (and
  `created_at`, stamped at create), the keys every document has (`name`,
  `created_by`, `tags`), and only the fields its class declares. A file whose
  `class:` is absent or names no class is not a document (`concepts.class_of`
  is the one resolver; nothing is guessed). Typed links are `[@role
  label](target)`. A host is the workspace root, a project, an experiment, or
  a run. Construct the concrete class: `Note(host, name)` or `Note(path)` (a
  sourced class reopens an existing file with `Finding(path)`). The base class
  does not construct a subclass. User verbs: `write` / `read` / `rename` /
  `move_to` / `delete` / `backlinks` / `export`. `write_knowledge` is the only
  create path. **Each verb that changes a document owns its lock and its
  history** (`knowledge/mutation.py`): it runs under the workspace's
  per-record lock (`workspace.entity_record.record_lock`) and ends in one
  `GitHistory.record` commit (`knowledge.edited` / `meta_changed` / `moved` /
  `deleted` / `linked` / `relation_changed` / `fields_replaced` / `created` /
  `rewritten`); a verb called inside another joins it. The CLI and the server
  call the verbs and hold no lock or history code of their own. A history
  failure is logged as a warning and never fails the verb. The single layout
  literal is `KNOWLEDGE_CONTAINER`. Knowledge never spells the `molab:`
  scheme.
- **Thirteen classes of `Knowledge`** (`concepts._PRODUCTS` is the registry):
  `Note`, `Literature`, `Report`, `Finding`, `Plan`, `Observation`,
  `Hypothesis`, `Decision`, `Goal`, `Roadmap`, `Milestone`, `Todo`,
  `Manuscript`. `Plan` is the one planning document (question, scope,
  constraints); its work items live in its body. **The class is the only type
  system.** Each class declares its own frontmatter fields as `FIELDS` (a
  pydantic model with `extra="forbid"`, or `None` for no fields): `Note` →
  `NoteFields` (`status`), `Literature` → `LiteratureFields` (the
  bibliography), `Hypothesis` → `HypothesisFields` (`verdict`), and `Decision`
  / `Roadmap` / `Milestone` / `Todo` → their own `*Fields`; `Report` /
  `Finding` / `Plan` / `Observation` / `Goal` / `Manuscript` declare none.
  `--fields` / `fields` on `POST /api/knowledge/doc` / `PATCH
  /api/knowledge/doc/fields` (its CLI twin: `molab knowledge fields DOC --set
  JSON`) are checked against it; an undeclared key is refused. A subclass
  composes its parent's model. Adding a class is one class in `concepts.py`
  plus its UI icon and template. Failure analysis is a `Report`; harvest of a
  scientific outcome is a `Finding`. A `Report` or `Finding` must link a
  `molab:` asset, run or execution (`content_rules.unanchored`; `Concept.write`
  refuses otherwise). Harvest targets are the subset Finding / Observation /
  Report.
- Owns: `concept.py`, `concepts.py` (the document classes), `mutation.py`
  (verb lock + history commit), `fields.py` (the common keys, `check_fields`,
  `replace_fields`), `write.py` (`write_knowledge` / `mount_note`),
  `acceptance.py` (`evaluate_milestone` / `evidence_problems`: a Milestone
  that declares `checks` takes its status from measurements of a run's own
  registered assets), `search.py` (BM25F), `sources.py`, `edges.py`,
  `retrieval.py`, `zotero.py`, `location.py`. Does not own workspace storage,
  workflow execution, or asset bytes.
- **Knowledge is not a Folder.** Workspace `Folder` subclasses compose a path
  from a parent chain; `Knowledge` *is* its path. Knowledge writes itself as
  `<host>/knowledges/<slug>.md` or `.html`.
- **Retrieval is keyword ranking, not RAG.** BM25F over title/tags/path/body;
  CJK runs emit unigrams **and** adjacent bigrams so IDF self-balances — no
  segmenter, no dictionary, no embeddings.
- **A read never writes.** `search()` and the scans build the index in memory
  and return it.
- **Allowed imports**: stdlib, pydantic, pathspec and the layer-0 primitives
  `molab.fs` / `molab.gitignore` / `molab.ids` / `molab.path` / `molab.paths`
  (the user directory) / `molab.atomicio` / `molab._typing` /
  `molab.frontmatter` (the one YAML-frontmatter implementation, shared with
  workspace's `index.md` record) / `molab.htmldoc` (the one HTML-document
  codec) / `molab.texdoc` (the one TeX-document codec);
  `knowledge/frontmatter.py` is a thin wrapper over the three that dispatches
  on the path suffix. **`molab.workspace` may be imported only inside a
  function body** (or a `TYPE_CHECKING` block); importing `workflow` /
  `services` / `server` / `cli` / `plugins` is banned at **any** scope —
  enforced by `tests/test_knowledge/test_import_guard.py`, an **AST source
  scan** (not a `sys.modules` probe: `molab/__init__.py` eagerly loads
  `workspace`, so a runtime probe is unsatisfiable).

**`molab.workspace`** — bottom; pure storage.

- Owns: `Folder` base + the `Workspace/Project/Experiment/Run` subclasses,
  typed exceptions (`*NotFoundError` / `*ExistsError`), atomic JSON I/O
  (`atomic_write_json`), the `Asset` family (one `asset.json`
  under `assets/<slug>/` at workspace, project, or experiment scope;
  `AssetRepository`; an `ExecutionOrigin` product or `ImportOrigin` import has its
  payload beside the record. An `ExternalOrigin` asset has no payload there
  and names its absolute location in the origin), `Params` /
  `ParamSpace` / `GridSpace` / `UniformSpace`, the **unified Target family**
  (`ComputeTarget` is the persisted base; `LocalTarget` / `RemoteTarget` are
  its address-view subclasses; `resolve_compute_target` is the single
  named-target resolution path for CLI and server; `SSHSession` for transport
  caching), `RunContext`, `RunSet` / `RunSetResult` (sweep container:
  `experiment.sweep(...)` → `runset.execute()` → `to_records()` / `min_by()`;
  execution delegates through the `set_run_executor` inversion seam so
  workspace never imports workflow), zombie reaping
  (`run_reaper.reap_zombie_run`, called by every CLI **and** server verb
  entry), run-lifecycle verb cores (`lifecycle_ops.cancel_run`; two-phase
  `prune.plan_execution_prune` / `apply_execution_prune`), Execution auto-cache
  writes `<run>/.molab/cache/`; each level's locks live in its own `.molab/`
  (`workspace.machine`: `machine_dir` / `level_lock`, the record lock is
  `lock`). `tracking_state` holds the current execution (a contextvar bound by
  `ExecutionContext`, with the running task layered on by the engine),
  `tracked_metrics` its metrics, `tracking_staging` a child's or offline
  script's writes (`molab.track`, D94), and `tracking` holds `molab.track` and
  `molab.print`, the builtin that also appends to that execution's `stdout.log`
  / `stderr.log` (D92; opt in with `from molab import print`; no fd capture).
  **There is no derived asset index** — asset reads go through
  `AssetRepository`. What an attempt registered is
  `assets_produced_by(workspace, execution_id, run_id=…)` (the run is required:
  `eNN` is run-local). An `asset.json` that does not validate, and a directory
  that holds a `<kind>.json` / `meta.json` record file and no `index.md`
  record, raise `WorkspaceFormatError` (HTTP 409 `WORKSPACE_FORMAT`). Nothing
  rewrites either: before 1.0 every refactor is breaking and there is no
  migration path (`molab init` adopts a directory, it does not upgrade one).
- **The Concept family and the mounting verbs belong to `molab.knowledge`**
  (the thirteen classes above, `write_knowledge` / `mount_note` /
  `Finding.harvest`); workspace supplies the tree and the bytes and does not
  name knowledge. `Folder` and `Knowledge` stay **independent base classes** —
  a `Folder` composes its path from a parent chain, a `Knowledge` *is* its
  path. The legacy per-scope library was removed; greenfield, no migration.
- MUST NOT: **import, name or reference `molab.knowledge` in any form — no
  import (module body or function body), no identifier, no docstring or
  comment mention, no knowledge-named source file.** MUST NOT import any other
  upstream `molab` layer (`workflow` / `plugins` / `services` / `server` /
  `cli`). Allowed `molab.*` imports are only `_typing` / `profile` / `path`
  and cross-layer primitives (`mollog`, `molcfg`) — **`molab.knowledge` is not
  in that list and must not be added to it**. MUST NOT define workflow- or
  agent-shaped types. MUST NOT write to disk in `__init__` — all I/O is lazy.
  `Workspace.__init__` does not write the root `index.md`; `materialize`
  persists a new id create-if-absent.
- `import molab.workspace` must never pull `molab.workflow`,
  `molab.knowledge`, or `pydantic_graph` into `sys.modules`.

*Identity & persistence law (workspace).*

- **A Run's `definition_hash` has one implementation and does not name a
  path.**
  `molab.workspace.run.compute_run_definition_hash(experiment_revision_id,
  parameters, input_asset_ids)` is the only place a run's definition is hashed
  — `Experiment.add_run`, `_seed_missing_runs` and `Run.__init__` all call it
  (they used to hand-roll two different digest shapes, and the two doors used
  to fold different fields into the digest). The record field and the wire
  field are `inputs` (a tuple of asset ids). The digest key string stays
  `"input_asset_ids"` so existing run identities do not all change. **The
  workflow is the experiment's property, not the run's**:
  `Experiment.bind_workflow` is the only writer of `workflow_kind` (`code` or
  `document`) and of `workflow.ir.json` (written only by
  `_write_workflow_doc`). `compute_run_definition_hash` keeps the frozen hash
  key `"workflow_snapshot": None` so the digest stays stable (D45). A profile
  `config_hash` is content-only: the profile name is a label, so two profiles
  with the same data share one reproduced run (D51). Locked by
  `tests/test_workspace/test_run_identity.py`.
- **Three orthogonal id layers, no fourth.** Uniqueness → `generate_uuid7()`
  (time-ordered UUIDv7 for Project / Experiment / Run / Asset; an Execution is
  identified run-locally as `e01` / `e02`, so `(run_id, execution_id)` is the
  global handle). Reproducibility & dedup → content hashes: `definition_hash`
  (`"sha256:…"`) is a run/experiment-revision's *one* reproducibility
  identity, `compute_content_hash()` addresses an asset's bytes. Location →
  `AssetScope` (workspace, project, or experiment). Who produced the bytes is
  `origin`, not a second record. A run carries exactly one identity — never
  add a second parallel run-fingerprint type alongside `definition_hash`.
- **Identity is never the path.** A directory name is a *name*, for people:
  `experiments/<slug(name)>`, `runs/<key=value_…>` (its parameters, sorted; a
  digest when there are none), `executions/e01`. The UUIDv7 lives in the `id`
  of the entity's `index.md` record, which is what cross-entity references
  cite — so renaming a directory breaks nothing, and `ls` tells you what was
  run. `molab.workspace.naming` owns every derivation. **A client therefore
  never composes a workspace path.** Every entity response carries `path`
  (`ProjectResponse` / `ExperimentResponse` / `RunResponse` /
  `WorkspaceRunRow`, via `schemas.responses.workspace_relative`), and
  `RunResponse.name` is the run's parameters; the UI reads both and derives
  neither, because an id-composed path names a directory that was never
  created.
- **Run vs Execution.** `Run` = immutable logical intent (params + workflow +
  revision/definition links, persisted as the run's `index.md` record =
  definition only); `Execution` = one physical attempt, `e01` / `e02` / …,
  N-per-run. **One attempt is one file**: `executions/eNN/execution.json`
  (`Execution`: mode, status, ownership, started/finished, executor,
  environment, evidence, error, seal) is the whole of it — there is no second
  sealed record elsewhere and no sidecar beside `execution.json`. What the
  attempt registered is not a field of this file; it is `assets_produced_by`.
  Failure evidence is that attempt's `run.log` plus `traceback.txt`, named only
  by `execution_context.py`. `stdout.log` / `stderr.log` are written by
  `molab.print` and `ctx.log` through the current execution
  (`molab.workspace.tracking`, D92). Sealing sets `sealed_at` and freezes the
  terminal fields. **Nothing writes into a sealed attempt**: the seal's
  evidence digests cover each file's first `size` bytes, the owner's stdio,
  `run.log`, metrics, checkpoints and registrations
  (`ExecutionContext.is_open`) and an attached child each watch the seal
  (`tracking_staging.SealWatch`), an exit after an external seal (cancel,
  reaper) writes nothing more, a child on another host than the owner is
  refused (no multi-host appends over NFS), and `Run.check_evidence` reports
  `intact` / `late_output` / `changed` / `missing` per file. Cross-attempt
  reproducibility identity stays at run level (`definition_hash`). An Execution
  persists completed-task outputs at **workflow-node granularity**, so a failed
  attempt can be resumed by creating a new Execution that seeds completed
  nodes.
- **Execution modes (four creation modes, all on the same `run_id`; there is NO
  new-Run operation).** `ExecutionMode` is `INITIAL` / `RERUN` / `RESUME` /
  `REPRODUCE`. A non-INITIAL mode defaults to the latest attempt, which must
  already be terminal. RESUME requires a terminal, unsuccessful predecessor.
  RERUN may follow any terminal status. REPRODUCE requires a succeeded
  predecessor and forces `bypass_cache`. `Run.status_label` is the latest
  attempt's status (`"pending"` when there is no attempt; QUEUED reads as
  `"queued"`). `Run.has_failures` is true when any attempt is failed,
  cancelled, or interrupted. `Run.is_retryable` is true when nothing is active
  and an attempt is in `RETRYABLE_STATUSES` (a failed outcome, or `stopped`).
  So a run that fails and then resumes to success has `status_label ==
  "succeeded"` and `has_failures is True`. **`stopped` is the eighth word**:
  terminal, *not* in `FAILED_EXECUTION_STATUSES`, and resumable — the attempt
  ran to an end of its own (a step limit, a training job that ended) before
  its goal or stop rule was met. Only a claimed attempt stops (running /
  finalizing → stopped, through `seal`); `Execution.outcome_reason` (one
  sentence, set only with `stopped`; a failure's reason stays `error`) says
  why. A task body calls `ctx.mark_stopped(reason)` (`TaskContext`, which
  forwards to the owning `ExecutionContext.mark_stopped`); an exception or
  `mark_failed` still seals `failed`. `molab runs adopt --status stopped
  [--reason TEXT]` records one that ran outside molab. Cloning params
  into a fresh `run_id` is NOT a molab operation. **Success requires
  evidence**: an attempt that runs nothing flips nothing — the sealed
  `Execution`'s terminal status is the engine's signal (`succeeded` /
  `stopped` / `failed` / `cancelled` / `interrupted`); a task failure is recorded on
  `Execution.error` and its traceback lands in that attempt's `run.log` and
  `traceback.txt`. `Run.create_execution` and `Run.start` (with no
  `execution_id`, via `ExecutionContext`) both reach
  `ExecutionRepository.create`, which is the only creation point for a new
  attempt. `Workspace.machine_dir(root)` is a staticmethod: it does not
  construct a `Workspace`, it ignores the CLI root override, and it does no
  I/O. `Workspace.find` resolves a `molab:` ref. `qualify_run_id` turns a bare
  run id a person types into its `molab:` ref (D18). `Workspace.enclosing_root`
  and `Workspace.list_hosts` locate hosts. Container constants live in
  `workspace/naming.py`. When the context exits, `work/results.json` is
  registered as an asset titled `results`. `ctx.checkpoint` writes a file under
  `checkpoints/` and returns a path. Resume of task outputs is
  `read_attempt_seeds`. A captured source snapshot lives at
  `executions/eNN/source/`.
- **Run status is derived, not scalar.** A `Run` has no scalar `status`;
  callers read `run.status_summary` (a `RunStatusSummary`:
  total/active/not_started/by_status) or `run.executions` (ordered
  `Execution`s). `Run.is_retryable` is true when any Execution is terminal
  `failed`/`cancelled`/`interrupted`. `cancel` targets one active Execution id
  (`run.cancel(execution_id)`) — a Run itself is not scalar-cancellable. A
  stale `running` Execution is reaped to `failed` *before* any verb decides —
  same-host with a dead owner PID, or on any host **a claimed (`running` /
  `finalizing`) attempt whose directory mtime is older than 600 s** (the owner
  touches `executions/eNN/` every 30 s; a `queued` attempt is never stale — a
  live HPC job that has not claimed yet; `workspace.run_heartbeat`). CLI /
  server / the Python one-step API (`execution.execute(wf)` / `run.execute(wf)`
  / `RunSet.execute`) share the same Execution-mode path via
  `ExecutionRepository`; the CLI noun group stays plural (`molab runs …`)
  deliberately (typer's flat per-level namespace means a `run` group would
  shadow the top-level `molab run` verb).
- **Attention, resolution and supersession are derived on read
  (`workspace.run_attention`).** Every run status reader (`GET …/runs`, `GET
  …/runs/{id}`, `GET /workspace/runs`, `molab runs list|info --json`) adds
  three fields: `displayStatus` (the latest attempt's status, except that a
  `failed` attempt the reaper sealed with `error.type == "ZombieRun"` reads
  `interrupted`, so no client inspects error types; attempts carry their own),
  `attention` (`open` while that word is `failed` or `interrupted`,
  `resolved` once a person resolved that exact attempt, `null` otherwise) and
  `supersededBy` (`{runId, jobLabel, status}`: the other run of the same
  experiment whose parameters equal its own once `IDENTIFIER_PARAMETER_KEYS`
  (`job` / `jobs`) are dropped, and whose latest attempt `succeeded` or
  `stopped` and was created after the failed one — attempts are compared, not
  run records, so a run recorded earlier and retried after the failure counts;
  the newest such attempt wins). Supersession is never stored and never
  resolves a run. **A resolution's one home is the experiment record**
  (`ExperimentMetadata.resolved_runs`: run id → `{execution_id, resolved_at,
  resolved_by}`; not hashed, no revision) — the run record stays immutable
  intent. `lifecycle_ops.resolve_run` is the one core (`molab runs resolve RUN
  [--undo]`, `POST|DELETE …/runs/{id}/resolve`), written under the
  experiment's record lock by `Experiment.set_run_resolution` and committed as
  one `RunResolved` / `RunReopened` fact. A newer failed or interrupted
  attempt reopens without anyone undoing anything.
- **One source of truth — and it is the files.** The canonical zone of each
  Folder's `index.md` (D88) and each asset's `asset.json` are authoritative.
  There is **no** second store to reconcile, and a record holds nothing derived
  from the tree (G13). A query is a walk of the tree (`list_folders`,
  `AssetRepository`, `assets_produced_by`, `scan_asset_repositories`). Never
  add a file whose only content is a copy of something already on disk —
  outside a `.molab/`. The one summary that exists is a cache there: each
  level's catalog `<level>/.molab/<container>.jsonl` (`projects` /
  `experiments` / `runs` / `executions`; `workspace.catalog.refresh_catalog`,
  `molab workspace ls`), a header line and one row per direct child stamped
  with the child's canonical file `[mtime, size]`; a level row's counts come
  from the child's own catalog, a refresh re-reads only what moved, writes only
  on change, and a missing or malformed catalog is rebuilt, never an error.
  **An attempt row carries its metric summary (G15)**: per scalar key of its
  `metrics.mlp.jsonl`, `{last, step, min, max, count}`
  (`workspace.metric_summary`), folded incrementally from `metrics_end` through
  the `MetricsLog.scan` seam (the WAL is append-only); a run row's `metrics`
  are its latest attempt's. `workspace.run_query` (`query_runs` /
  `compare_runs`, MLflow's filter grammar: `params.K` /
  `metrics.K[:min|max|count]` / `status` / `attempts` / `dir`) is the one query
  over them, and `molab runs compare` is its CLI. A missing field fails a
  clause and is never an error.
- **History is git.** The workspace is a git repository; every mutation ends in
  a commit whose message trailers carry the typed fact (`Molab-Event` /
  `-Subject` / `-Agent` / `-Rel` / `-At`), so `git log` is the provenance query
  and `git push` is the backup. `molab.workspace.GitHistory` owns it, `molab
  history {log,init,sync,remote,push,pull,fetch,status,diff}` is the CLI.
  History is a **soft** dependency: nothing reads it to answer an operational
  question, and a worker that cannot take the commit lock leaves its files for
  the next commit — science never blocks on git. **Bytes git leaves out travel
  through the data remote (G14, DVC-style)**: the root record's `data_remote`
  (absolute path or `cluster:/path`) names a content-addressed store
  (`workspace.data_store.DataStore`, `sha256/<2>/<62>`, a directory asset is
  per-file objects plus a `.dir` manifest written last); only registered assets
  travel. `workspace.data_sync` owns `push_workspace` (sweep → bytes → `git
  push`) / `pull_workspace` (`git pull --ff-only` → fetch) / `fetch_assets` /
  `asset_states` / `stale_runs` / `changed_evidence`, and its one safety rule
  is **never destroy bytes that exist nowhere else** (`outdated` — the remote
  holds them — is replaced, `modified` is kept without `--force`). An attempt
  pins each input asset's digest at start (`Execution.inputs`, start-time
  provenance), which is how `molab history status` names a stale run.
  `workspace.history_diff.diff_revisions` reads the records at two revisions
  and reports typed changes (`molab history diff`).
- **An attempt's directories are peers, and their meaning is data.**
  `molab.workspace.execution_dirs` declares each one (`ExecutionDir`: `name` /
  `purpose` / `versioned` / `products`) and **every** question about them is a
  query, never a string match: the workspace `.gitignore` is generated from
  `versioned`, the metrics reader searches product directories and then the
  attempt root, the layout validator's legal-name set is
  `execution_dir_names()`. Two working tiers — `work/` (framework scratch:
  `ctx.files`) and `out/` (**where a workflow task writes**:
  `ctx.task_workdir(t)` / `TaskContext.workdir` is `out/<task>/`; bulk, kept
  on disk, gitignored) — plus `jobs/`, `checkpoints/`, `nodes/`, and
  `source/`. Both working tiers are prunable. A file worth citing is
  registered; its bytes then live with the asset record, outside the attempt,
  so pruning `out/` and `work/` does not remove it. Metrics evidence is
  `metrics.mlp.jsonl` at the attempt root, beside `run.log`. It is not an
  asset and not a directory. One accessor reaches all of the declared
  directories — `ctx.get_dir(name, *parts)` / `has_dir` / `list_dirs`; there
  is **no** per-directory property (`ctx.workdir` is gone, and `PRODUCTS_DIR`
  with it), and an undeclared name raises `UnknownExecutionDirError` rather
  than creating a directory nothing validates. Registration is open, so a
  package declares the directory it writes. The server ships the declarations
  on `RunFilesResponse.dirs`, which is how the UI knows a file under
  `products` is a result and the same name under scratch is not — **the
  frontend never infers a directory's meaning from its name**.
  `TaskContext.workdir` keeps its name (frozen; the engine canonicalises it
  out of the cache key and it may be `None` off-workspace) — it is the *role*
  name for where a task works, and the directory it resolves to is
  `out/<task>/`.
- **Machine state lives in each level's own `.molab/`** (G13). The workspace, a
  project, an experiment and a run each keep molab's intermediate files beside
  their `index.md` (a run's node cache is `<run>/.molab/cache/`), so moving a
  level's directory carries them. A scientific directory contains science. **An
  entry of `.molab/` is rebuildable (locks, catalogs, the node cache) or
  operational (asset-replacement staging, `--bg` worker logs, the checker's
  snapshots and baseline), and deleting every `.molab/` changes no experiment
  fact.** `molab.workspace.machine.MACHINE_ENTRIES` is the closed list:
  `machine_path` / `lock_path` refuse any other name, `molab check tree`
  reports one (`machine.undeclared`), only the modules listed in
  `tests/test_workspace/test_machine_rule.py` may name the directory, and that
  test deletes every `.molab/` and asserts every answer is unchanged. A
  person's decision about a workspace (its knowledge sources, approved
  publications) is not machine state: it lives in the user directory under the
  workspace's id (`molab.paths.workspace_state_dir`). Every `.molab/` is
  gitignored, never staged to another host, never exported. On a disk molab
  cannot lock, a lock lives under the user directory instead
  (`molab.paths.user_dir()`, `~/.molcrafts/.molab/`, which holds every
  per-person file: operator config, auth, session write sets, the target
  registry, `workspaces/<id>/`).
- **No speculative code in `src/`.** A subsystem with zero production callers
  does not ship. "Future" capability with no live call-path belongs in docs or
  a branch, not the tree.

**`molab.workflow`** — middle; graph execution engine.

- Owns: `Workflow` (decorator + OOP, mutable) → `(workflow).compile()` →
  `CompiledWorkflow` (frozen, content-hashed). `Task` / `Actor` convenience
  bases; user-facing protocols are `Runnable` / `Streamable`; task bodies may
  be sync or async, and run under a task executor — `thread` (default) /
  `process` (fresh worker interpreters via `_engine/process_pool.py`; the
  worker imports the defining module by path and finds the task by name, values
  cross in the value store's encoding) / `inline` — chosen run > task >
  workflow (`Workflow(executor=)`, `@wf.task(executor=)`,
  `execute_run(executor=, max_workers=)`, `molab run --executor`, API
  `taskExecutor`); journal records carry `executor` / `worker_pid`.
  `TaskContext` (the single context for batch + streaming bodies),
  `TaskTypeRegistry`, `TaskSnapshot` (AST-normalized hash), `Caching` (LRU),
  `WorkflowResult` / `WorkflowExecution` (result-level status vocabulary is
  `succeeded`/`failed`), `End` (molab-owned sentinel in `workflow/types.py` —
  generic frozen dataclass, `End()` / `End(data)`; defined exactly once),
  `Next` (routing return value for `wf.branch` / `wf.loop`),
  `promote_callable()`, and `Execution.execute` / `Execution.aexecute`
  (one-step tracked execution of one attempt + the `RunFailedError` /
  `RunNotExecutableError` pair; `run.execute` / `RunSet.execute` reach that
  path through the `set_run_executor` seam). Private `_engine/` is the
  self-owned execution engine — **pydantic_graph is no longer a dependency and
  must not be imported anywhere in `src/`** (enforced by
  `tests/test_workflow/test_engine_boundary.py`, a full-src AST scan).
- Uses workspace: `Workflow.execute(run=…)` takes a `workspace.Run`; `Caching`
  is backed by `<run>/.molab/cache/` (auto from `RunContext`) or an explicit
  `CacheStore`; run-state JSON writes go through `workspace.atomic_write_json`.
- **resume is task-granular, caller-driven, and self-validating.** A failed run
  preserves completed outputs in `WorkflowResult.outputs`; the caller
  (CLI/server) re-seeds them via `runtime.execute(..., seed_outputs=…)`,
  sourced from the *existing* execution's persisted node-level state. Node
  state is persisted **incrementally** to `executions/eNN/workflow.json` (no
  version stamp; the header keys are the format: per-task status + `input_refs`
  (written at start) + `output_ref` + `snapshot_key` — not per-frame engine
  checkpoints; within-task checkpointing belongs to `ctx.workdir`). Values are
  never inlined: refs (`sha256:<hex>`) name content-addressed files in the
  run's `values/` (`Run.values_dir()` / `run_context.values_dir`, a record
  shared by every attempt; JSON or pickle), so an upstream output and the
  downstream input are stored once. Seeding has one path, `read_attempt_seeds`
  (RESUME: every completed task; partial RERUN `only=` / `--task` / API
  `tasks`: the selection executes from its recorded inputs, the rest are
  seeded, downstream is `excluded` → `skipped`). The seed gate drops (warn,
  recompute — never error) any seed whose `TaskSnapshot.key` differs (code
  changed), whose output was not recorded or does not load, or which cannot be
  verified; a partial rerun refuses (`RunNotExecutableError`) when a selected
  task's upstream is not seedable. Seeded nodes are recorded in
  `WorkflowState.seeded` and skip their body (`from_seed`); unknown seed names
  fail-fast. A full `rerun` calls `execute` with no seed (new `exec_id`). A
  journal missing a header key, or carrying an older molab's `schema_version`,
  raises `WorkspaceFormatError`. SubWorkflow inner runs execute with
  persistence off — `executions/eNN/workflow.json` always describes the
  **outer** graph only.
- MUST NOT: import `plugins` / `server` / `cli` / `services`. MUST NOT import
  `pydantic_graph` anywhere (the dependency is removed). No second `End`
  sentinel (single definition in `types.py`), no per-task node-class codegen.
  `Next` is public (the `wf.branch` / `wf.loop` routing return value, in
  `molab.workflow.__all__`) but stays out of the frozen top-level
  `molab.__all__` / lazy re-exports.
- **Identity and resume.** `compute_workflow_hash` /
  `CompiledWorkflow.workflow_hash`. The digest has two homes:
  `Execution.workflow_hash` and the journal header of
  `executions/eNN/workflow.json` (`workflow_hash`, `workflow_name`,
  `based_on_execution_id`; no top-level status). Readers are `read_journal`,
  `read_outputs`, and `read_attempt_seeds`; the header also records
  `selected_tasks` and `seeded_from`, and `Execution.selected_tasks` records a
  partial rerun. The only resolution path is
  `molab.workflow.recovery.compiled_workflow_for_run` /
  `compiled_workflow_for_experiment`. `load_workflow_from_entrypoint` is
  exported only from `molab.workflow` (defined in `molab.workflow.loader`);
  `molab.entry` does not re-export it (D82). `execute_run(..., execution_id=)`
  is the only execution path. `workspace_run_executor()` is what the lazy
  `set_run_executor` seam installs. `Run.execute` and `RunSet.execute` do not
  pass `execution_id` or `profile_config` through (D65: no caller, a decision,
  not a debt). The authoring `remote=` kwarg on `Workflow`, the declarative
  graph, and `CompiledWorkflow` is removed, and `WorkflowRuntime.execute` /
  `start` no longer take `run_dir=` (D82). There is no `plan_execution_id` and
  no `plan_run_id`.
- **A stuck QUEUED attempt.** Submit creates the QUEUED `eNN` before submit and
  stages `executions/<id>/`. A remote attempt stays QUEUED locally until it is
  reconciled (`submit_molq.reconcile_latest`): by `molab runs list|info` and
  `molab workspace monitor` before they print, and in the server by
  `server/job_watch.py`, never by a GET. The run routes hand it each open Molq
  attempt they show; every `POLL_SECONDS` it asks for all of them in one queue
  query. While a job runs, `follow=True` mirrors the attempt's logs, metrics
  and journal (`staging.mirror`) and notes `executor.job_started_at`, which
  makes the display status `running`. Reconcile stages out an ended job (its journal,
  `values/`, and the assets it registered, adopted with their ids) and merges
  the worker's record. If the scheduler job ends and the worker did not seal
  the record, reconcile seals it: `SchedulerJobEndedBeforeStart` when the
  worker never started, `SchedulerJobEnded` when the scheduler ended the job
  under a running worker (a time limit, a cancel, a lost node); the message
  carries the scheduler's state. If no terminal state is observed, the record
  stays QUEUED, except after a cancel the scheduler accepted
  (`executor.cancel_requested_at`): a job the scheduler then no longer knows
  (molq `absent`: not listed, no accounting) is sealed CANCELLED with that
  reason. The remedy is `molab runs cancel <run-id>…` (run ids, or `--project`
  / `--experiment` with `--all` / `--status`), which cancels each run's active
  attempt, QUEUED included; a remote attempt whose job the scheduler accepted
  the cancel for is sealed CANCELLED by that reconcile, once it is home
  (`lifecycle_ops._seal_cancelled`); one `Run.cancel` sealed before it came home is
  brought home by `molab runs reconcile`
  (`reconcile_submission(cancelled_away=True)`). The Python call is
  `run.cancel("eNN")`. One process reconciles an attempt at a time (a file
  lock); a transfer that breaks off is pulled again on the next pass. The
  watch has a molq session of its own (`connection.own_client`), so its
  transfers hold up no submit or cancel.
- **A lost answer to a submit.** The request is kept in
  `jobs/submission.json` with a molq `request_key` until the job's id is
  recorded (`submit_molq/confirm.py`). When molq cannot say whether the job
  exists (`executor.submission_outcome == "unknown"`), the attempt stays QUEUED
  and reconcile sends the same request again: molq answers with the job the
  first one made, never a second. It is sealed FAILED only once molq says the
  job was refused.
- **What a job asks for.** One `workspace.job_request.JobRequest` (cpus, mem,
  gpus, gpu_type, time, partition, account, qos, python, preamble) for the
  `molab run` flags, `ComputeTarget.job` (a target's defaults), the `job` of
  `POST …/executions`, and `executor.job` on the record. The next attempt
  starts from what the attempt it is based on asked for on the same target and cluster,
  else from the target's defaults; an option given replaces it, an explicit
  null clears it (`submit_molq.submit.request_for`). `executor.job_outcome`
  keeps the scheduler's last word once the job has ended;
  `GET …/executions/{eNN}/job` answers with it, or asks the scheduler.

**`molab.services`** — application-service layer between CLI/server and the
domain layers.

- Owns: `operator_config` (the `~/.molcrafts/.molab/config.json` file loader
  and writer — load / save / set; CLI, server and `auth` read through it, only
  the CLI writes), `auth` (filesystem users + sessions for `molab serve`),
  `knowledge_context`, and the compositions workspace and knowledge cannot do
  themselves: `workspace_check` (`molab check`, D91), `agent_hook` (`molab
  check hook`: an agent's hook event in, the hook's answer out),
  `session_check` (checks scoped to a session's writes) and `agent_guide` (`molab workspace agents
  sync`). This is where "Python operation = UI operation" is enforced: CLI
  commands and server routes both call services, never each other.
- Uses: workflow, workspace. MUST NOT: import `server` / `cli` / `plugins` —
  enforced by `tests/test_services/test_import_guard.py` (AST scan); every
  lower layer's guard forbids importing `services` back.

## Key patterns

- **Topology-driven parallelism** — tasks grouped into levels by the
  dependency graph; same-level tasks run in parallel automatically.
- **Content-addressed caching** — `cache_key = f(snapshot.key, inputs_hash)`
  where `snapshot.key == f"{code_hash}:{config_hash}"` (`TaskSnapshot` —
  AST-normalized code + config; **inputs never fold into the snapshot**) and
  `inputs_hash` is owned by `Caching` (JSON-canonical over the task `inputs`
  channel: upstream outputs, sweep params, the effective config (profile data
  plus `dependent_params` overlay; the profile name is a label and stays out),
  a stable serialization of the task output directory). Execution location is
  not task identity. Two sweep runs with different params never share a
  root-task cache entry. Auto-backed by `run.machine_dir() / "cache"` =
  `<run>/.molab/cache/`, never in a scientific directory of its own and never a
  cache under the user home. Locked by
  `tests/test_workflow/test_cache_contract.py`.
- **Atomic persistence** — all JSON writes use temp-file + `os.rename`;
  workflow-layer writes go through `workspace.atomic_write_json`.
- **Values-on-edges lowering** — the workflow DAG is lowered to a frozen
  molab-owned `ExecutionPlan` (`workflow/_engine/plan.py`) executed by the
  structural engine (`engine.py` `run_plan`): each task's inputs are delivered
  from its upstreams' outputs (declared `depends_on` wins; trigger-carried
  values reach dep-less targets — the loop-back/branch-routed input channel),
  a task launches exactly when its dependencies are satisfied, and deadlock is
  detected structurally (`WorkflowDeadlockError`, zero timing constants). The
  engine is fully self-owned: the pydantic-graph dependency was removed, `End`
  is molab's own sentinel (`workflow/types.py`), and no `src/` module may
  import `pydantic_graph` (full-src AST scan in
  `tests/test_workflow/test_engine_boundary.py`). A parallel-join and a
  loop-`until` cannot be fused onto the same task — use separate tasks.

## On-disk layout

This layout is the **authoritative experiment-directory spec** — the shape any
tool restructuring data into a molab workspace must produce. The directory
tree is the only child index. Working files of one attempt live under
`executions/<exec_id>/`. A registered asset lives once, under the workspace,
project, or experiment that owns it: `assets/<slug>/asset.json`. An import or run
product has its payload beside the record. An external asset has only
`asset.json` and names its absolute location in `origin.location`. A run
does not store a second product record.
Cross-attempt task values stay at the run level, in `values/`.

```
workspace_root/
├── .git/                         # the history: one commit per fact (molab history log)
├── .gitignore                    # bulk payload is reproduced, not versioned
├── .molab/                      # machine-only; deletable; never opened by a person
│   ├── lock, history.lock        #   the root record's lock; the git commit lock
│   ├── projects.jsonl            #   catalog of the children (cache; `molab workspace ls`)
│   └── validate-baseline.json    #   `check tree --update-baseline`
├── index.md                      # workspace RECORD (frontmatter: type workspace.root, id, …)
│                                 #   + OKF narrative body
├── AGENTS.md                     # agent guide; molab owns the `<!-- molab:begin/end -->` block (D91)
└── projects/<project-slug>/      # container "projects/", dir name = slug(project name)
    ├── index.md                  # project RECORD (holds the UUIDv7 `id`) + narrative
    ├── AGENTS.md                 # project guide (+ its Goal link)
    ├── assets/<slug>/            # asset.json only for external, plus payload for import or product
    ├── knowledges/tg-cooling.md  # knowledge document (frontmatter class + markdown; or .html); figs/ holds its figures
    └── experiments/<experiment-slug>/     # dir name = slug(experiment name)
        ├── index.md              # experiment RECORD + narrative
        ├── AGENTS.md             # every level has its guide; it leads to the next one down
        ├── assets/<slug>/        # assets this experiment's runs registered, and its imports
        ├── workflow.py           # the experiment's own script, beside the runs it produced
        ├── scratch/              # quick tests only: disposable, gitignored, never a child (D90)
        ├── knowledges/tg-cooling.md  # same file shape as the project-level document
        └── runs/<dp=5_seed=42>/  # dir name = the run's parameters, sorted (digest when there are none)
            ├── AGENTS.md         # the run's guide: how to read an attempt
            ├── index.md          # run RECORD: logical definition only (params / inputs /
            │                     #   definition_hash / revision links) + narrative
            ├── values/           # <sha256>.json|.pkl: every task input/output once; journals cite by ref
            ├── .molab/           # the run's locks, node cache (`cache/`), `executions.jsonl`; every level has one
            └── executions/e01/   # one attempt; `e01` IS its id, never reused; its mtime is the owner heartbeat
                ├── execution.json  # THE attempt: status/ownership/executor/environment/
                │                   #   evidence/error/seal — registered files are a query
                ├── workflow.json   # per-node journal (header holds workflow_hash)
                ├── run.log         # the attempt's log
                ├── traceback.txt   # failure traceback, beside run.log
                ├── metrics.mlp.jsonl  # metrics evidence, beside run.log; not an asset
                ├── source/         # captured entrypoint + first-party imports
                ├── out/<task>/     # what each task wrote: trajectories, restarts, logs
                ├── jobs/<job>.{sh,out,err}   # scheduler evidence, flat — no dir per job
                ├── checkpoints/    # ctx.checkpoint payloads (a path, not an asset)
                └── work/           # framework scratch: ctx.files; disposable
```

**Layout naming law (frozen).** Each `Folder` level obeys these derivations,
all driven off the class hierarchy `Workspace → Project → Experiment → Run`:

- **Container subdir** holding a level's children is the child kind
  pluralized: `projects/`, `experiments/`, `runs/`, `knowledges/` (Knowledge
  family at project and experiment).
- **Directory name** within that container is a *name a person reads*, derived
  in `molab.workspace.naming`: `entity_slug(name)` for Project/Experiment,
  `run_slug(params)` for a Run (`dp=5_seed=42`; a digest of `definition_hash`
  when there are no params), `execution_slug(seq)` for an attempt (`e01`). No
  prefixes. Collisions get a `-2` suffix. The UUIDv7 identity lives in the
  entity JSON's `id` and never appears in a path.
- **The record is the frontmatter of the level's own `index.md` (D88).** One
  file per level: its YAML frontmatter holds the **canonical zone** — exactly
  the fields the level's `*Metadata` model writes, `type` first
  (`workspace.root` / `workspace.project` / `workspace.experiment` /
  `workspace.run`), no version stamp: every record model forbids an unknown
  key, so the shape is the format — and the markdown after it is the narrative.
  `molab.workspace.entity_record` is the single read/write path (atomic, under
  the level's own `.molab/lock`); discovery is "the child's `index.md` head
  carries the `type` of that kind". There is no `<kind>.json` and no
  `meta.json`; a directory that holds one and no record raises
  `WorkspaceFormatError`, and the file is a `layout.stray` to the validator.
  Nothing upgrades it: before 1.0 the format changes without a migration path.
  Knowledge is a `knowledges/<slug>.md` or `<slug>.html` file, not a Folder
  record.
- **A record holds nothing derived.** There is no derived block (G13): a
  parent's children are its entity subdirectories (`ls` is `list_folders`), a
  level's knowledge documents are the files of its knowledge container, and a
  frontmatter key a model does not declare (the derived block an older molab
  wrote included) makes the record fail validation. So an `index.md` changes
  only when a fact of its own level changes.

The canonical zones of the `index.md` records are the whole truth. History is
the workspace's git log (`molab.workspace.GitHistory`), which records each fact
in commit-message trailers and is never read to answer an operational question.
A Run is immutable scientific intent (its `index.md` record = logical
definition only, including `inputs`); everything about one attempt — status,
ownership, executor, environment, evidence, error, seal — is in that attempt's
single `executions/eNN/execution.json`, and the owner heartbeat is the mtime of
the attempt directory. What the attempt registered is `assets_produced_by`.

Readers refuse a `<kind>.json` / `meta.json` tree and an asset record that does
not validate (`WorkspaceFormatError`); nothing upgrades either — before 1.0
every refactor is breaking and there is no migration path. A sealed
`execution.json` is never rewritten, and one that does not validate raises
`WorkspaceFormatError`.

## Agents in a workspace

Coding agents write into a workspace directly, so molab gives them legal paths
and one checker (D90, D91). Every level (the workspace, each project,
experiment and run) has an `AGENTS.md`, and its block between `<!-- molab:begin
-->` / `<!-- molab:end -->` is **generated** from code: what the level is, its
legal names (`layout_names.legal_names`, the validator's own declaration), what
to do there, the way down (children, their `.molab/<container>.jsonl` catalog,
"read the child's `AGENTS.md` first") and up (`../../AGENTS.md`); an attempt is
a leaf the run's guide explains (`services/agent_guide.py`,
`services/level_guide.py`). The block depends only on the level's kind, so it
never changes when a child is added. The workspace writes it when it creates a
level, before the creation commit, through the `molab.workspace.scaffold` seam
(`set_level_scaffold`, wired in `molab/__init__`); `molab workspace agents
sync` (run last by `molab init`) rewrites every level's block, `check tree`
reports `agents.missing` / `agents.stale`, and `check path` refuses an edit
inside the block (`agents.managed`). Everything outside the markers is the
user's. Every host forwards only the stop event to
`molab check hook` on PATH. At each stop molab reads the session's own record
and checks only the files it wrote. For shell commands it includes files in
the workspaces named or used by the command whose modification time is at
or after its start. Violations block the stop with instructions to the agent
until fixed. The harness holds no rules or session state.
`services/workspace_check.py` composes the workspace validator
(`layout_names.classify_entry` — a closed set of legal names per level,
`knowledges/` declared through `extra`) and `knowledge/validate.py`;
`services/path_check.py` (`check_path` / `check_command`) refuses a write molab
owns (a record's frontmatter, an attempt's record and evidence, machine state)
or a new stray, and names the molab command to use instead. `check tree` (`--snapshot` / `--since` /
`--new-only` / `--update-baseline` against `.molab/validate-baseline.json`,
`--strict`) is a person's and CI's tool — it exits 1 when the tree is refused —
and no hook calls it; there is no separate `validate` command. The legal paths:
an experiment's `scratch/` for quick tests, `molab runs adopt` for a job that
ran outside molab, `molab workspace record show|write` for a record's body,
`molab knowledge write --created-by [--format md|html]` for documents
(`knowledges/<slug>.md` or `.html`; figures under `knowledges/figs/`). The
agent skill for working in a workspace lives in the harness; `.agents/skills/`
in this repository is for developing molab itself.

## Packaging

Python install and UI compile are **separate jobs**. Default `pip` / `uv pip`
/ `python -m build` **never** invoke npm.

- **Daily (checkout):** `molab serve ./lab --dev` — open the printed **Dev
  UI** (`:5173`), not the API port. That starts `npm run dev:api` (real `/api`
  proxy). `npm run dev:web` is the MSW mock, not this path.
- **Bundled preview:** `npm run build:web` then `molab serve ./lab` — open
  `:8000`. Editable installs read in-tree `src/molab/dist/`; **do not
  reinstall Python**.
- **Wheel:** `uv pip install . -C build-web=true`. Empty `dist/` → API-only.

```
apps/web/src/  →  npm run build:web  →  src/molab/dist/  →  setuptools  →  wheel
```

`src/molab/dist/` is gitignored (except `.gitkeep`); `create_app()` locates it
via `importlib.resources.files("molab") / "dist"`. The public command table is
`docs/en/development/ui-serve.md`.

## Documentation

Public docs live in `docs/` (the UI serve/build commands are in
`docs/en/development/ui-serve.md`). Public Python API uses Google-style
docstrings.

## Workflow

No git, branch or release workflow rules are recorded for this repository yet.
