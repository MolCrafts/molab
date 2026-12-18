# CLI Reference

`molab` is one command with a short top level: the verbs `init`, `run` and
`serve`, and one group per noun it acts on. A command lives in the group of
the noun it acts on, so a run's commands are under `molab runs`, and the
workspace as a whole is `molab workspace`.

## Conventions

Every command follows the same rules, so a script or a coding agent that
learns one command can use the rest.

**Naming a thing.**

| Thing | How a command names it |
|---|---|
| the workspace | `-ws PATH` (or `cluster:path`, or `@target`); default: the current directory |
| a project | `-p NAME` — its name, directory name or id |
| an experiment | `-e NAME` — with `-p`, in that project; without, in any project, as long as only one has it |
| a run | the positional `RUN` — its id, its `molab:` reference, or its directory |
| an attempt | `-x eNN`; default: the run's newest attempt |
| an asset | the positional `SPEC` — its id, its `molab:asset/<id>` reference, or its directory |

A run id is unique in the workspace, so a run never needs its project and
experiment. `-p` always means a project; `--path` names nothing.

**Output.** A command prints its result on stdout. Every command that reads
takes `--json` and then prints exactly one JSON document there. Paths in JSON
are relative to the workspace root. Errors and warnings go to stderr, so a
pipe never carries them into a parser.

**Exit codes.** `0` is success. `1` means the command could not do what was
asked, for example because something named does not exist or a check failed. The
message starts with `Error:`; when a name is wrong, it lists the names that
exist. `2` is a usage error, such as an unknown option or a missing argument.

**Reading a run, for an agent.**

```bash
molab runs list -e tg --json                  # every run: status, parameters, attempts
molab runs info RUN --json                     # one run; each attempt's path and error
molab runs logs RUN --stream traceback         # why the newest attempt failed
molab runs logs RUN -x e02 --stream stdout -n 0
molab runs compare -e tg --where "metrics.loss < 0.1" --sort metrics.loss --json
molab workspace ls projects/md/experiments/tg  # the catalog: runs with their metric summaries
```

**Run status, for an agent.** `runs list --json` and `runs info --json` give
each run `status` (its latest attempt's status) and the derived fields:

- `display_status` — the word a person reads. A failed attempt whose owner
  molab lost contact with (the reaper's `ZombieRun`) reads `interrupted`.
  `stopped` means the work finished without meeting its goal (a step limit
  or stop rule ended it): not a failure, and `molab run --resume` continues
  it; its attempt's `outcome_reason` says why.
- `attention` — `open` while the latest attempt is `failed` or `interrupted`
  and nobody resolved it, `resolved` after `molab runs resolve RUN` (with
  `resolution`: `execution_id`, `resolved_at`, `resolved_by`), `null` for
  any other run. A resolution closes that exact attempt: a newer failed or
  interrupted attempt is open again.
- `superseded_by` — for a run needing attention, the run of the same
  experiment with the same parameters once the job-id keys `job` / `jobs` are
  ignored, whose latest attempt finished (`succeeded` or `stopped`) and began
  after the failed one (the newest such attempt): `{run_id, job_label,
  status}`. Derived on every read, never stored; it does
  not resolve the run.

## Commands

This table is checked against the CLI by a test, so it lists every command.
`molab COMMAND --help` gives each command's options.

### Verbs

| Command | `--json` | What it does |
|---|---|---|
| `molab init [PATH]` |  | Initialize a new workspace, or adopt an existing directory, at PATH |
| `molab run SCRIPT` | yes | Execute the workflow(s) defined by *script* |
| `molab serve [DIRECTORIES...]` |  | Start the Molab server (API + bundled web UI) |

### `asset`

| Command | `--json` | What it does |
|---|---|---|
| `molab asset delete SPEC` |  | Delete one asset that nothing cites; one history commit |
| `molab asset import NAME SRC` |  | Copy a file in as a project asset |
| `molab asset info SPEC` | yes | Show one asset: identity, content, and where the bytes came from |
| `molab asset lineage SPEC` | yes | Trace which assets an asset was made from, and which were made from it |
| `molab asset link TITLE PATH -p PROJECT` |  | Register an absolute file or directory in place |
| `molab asset list` | yes | List assets in every scope (workspace, project, experiment) |
| `molab asset replace SPEC SRC` |  | Put new bytes into an existing asset. The id stays, so citations still name it |
| `molab asset verify SPEC` | yes | Rehash the bytes and check the recorded digest |

### `auth`

| Command | `--json` | What it does |
|---|---|---|
| `molab auth login` |  | Log in to a local filesystem account (default: admin) |
| `molab auth logout` |  | Log out of the active CLI session (or revoke a user's sessions) |
| `molab auth refresh` |  | Extend the active CLI session TTL |
| `molab auth status` | yes | Show auth enable flag and the active CLI account |
| `molab auth switch` |  | Switch the active CLI account |
| `molab auth token` |  | Print the active CLI session token (for Authorization: Bearer) |
| `molab auth users create` |  | Create a user in the local store |
| `molab auth users delete` |  | Delete a local user |
| `molab auth users disable` |  | Disable a user's sign-in without deleting the user |
| `molab auth users enable` |  | Re-enable a disabled user |
| `molab auth users list` |  | List local users |
| `molab auth users passwd` |  | Set a user's password |
| `molab auth users set-role ROLE` |  | Set a user's role |
| `molab auth users set-workspaces KEYS...` |  | Set the workspaces a user may open |

### `check`

| Command | `--json` | What it does |
|---|---|---|
| `molab check command` | yes | Would the files this command writes keep the workspace legal? |
| `molab check hook` |  | Answer an agent hook: its event as JSON on stdin, the hook's answer as JSON on stdout |
| `molab check path PATH` | yes | Would this write keep the workspace legal? Refusals name the molab command to use |
| `molab check tree [DIRECTORY]` | yes | Check the enclosing workspace against the layout and knowledge laws |

### `config`

| Command | `--json` | What it does |
|---|---|---|
| `molab config set KEY VALUE` |  | Set a configuration value |
| `molab config show` | yes | Show current configuration |
| `molab config unset KEY` |  | Remove a configuration value |

### `experiment`

| Command | `--json` | What it does |
|---|---|---|
| `molab experiment create NAME` | yes | Create an experiment in a project (idempotent on its name) |
| `molab experiment export` |  | Write an experiment as an RO-Crate zip: its files, plus metadata naming runs, attempts and assets |
| `molab experiment list` | yes | List experiments: of one project, or of every project |
| `molab experiment scratch clean` |  | Delete top-level scratch entries untouched for longer than --older-than |

### `history`

| Command | `--json` | What it does |
|---|---|---|
| `molab history diff FIRST [SECOND]` | yes | What changed to projects, experiments, runs, attempts and assets between two versions |
| `molab history fetch [ASSETS...]` |  | Make every asset's bytes the bytes its record names, from the data remote |
| `molab history init` |  | Make the workspace a git repository (idempotent) |
| `molab history log` | yes | Show what happened, newest first |
| `molab history pull [REMOTE]` |  | Fast-forward the history from git, then fetch the asset bytes it names |
| `molab history push [REMOTE]` |  | Back the workspace up: asset bytes to the data remote, then the history to git |
| `molab history remote [URL]` |  | Show or set where asset bytes too big for git are kept |
| `molab history status` | yes | What is out of step: asset bytes, runs whose inputs changed, sealed evidence |
| `molab history sync` |  | Commit anything a worker left uncommitted |

### `knowledge`

| Command | `--json` | What it does |
|---|---|---|
| `molab knowledge bib REF` |  | Print a Manuscript's bibliography: one BibTeX entry per Literature it cites |
| `molab knowledge delete REF` |  | Delete one document. The same verb as ``Concept.delete`` |
| `molab knowledge evaluate REF` | yes | Measure a Milestone's checks from registered files and write its status |
| `molab knowledge fields REF` |  | Print a document's class fields and digest as JSON, or replace them whole with --set |
| `molab knowledge import literature [NAME]` |  | Import literature: one work from a file, or a Zotero library |
| `molab knowledge init DIRECTORY` |  | Create a knowledge tree directory — a group wiki needs no workspace |
| `molab knowledge list` | yes | List knowledge documents: class and workspace-relative path, one a line |
| `molab knowledge move REF` |  | Move one document onto another host. The same verb as ``Concept.move_to`` |
| `molab knowledge parts RUN_ID` |  | List image parts a run emitted. The bytes stay on the assets |
| `molab knowledge read REF` | yes | Print one knowledge document in full — its metadata, body and edges |
| `molab knowledge rename REF NAME` |  | Rename one document. The same verb as ``Concept.rename`` |
| `molab knowledge search QUERY` | yes | Search the knowledge bases — every registered wiki plus this workspace |
| `molab knowledge serve DOC` |  | Preview one knowledge document as a reader sees it, images in place |
| `molab knowledge sources add NAME ROOT` |  | Register a knowledge base so searches can reach it by name |
| `molab knowledge sources list` | yes | List every registered knowledge base and where it lives |
| `molab knowledge sources remove NAME` |  | Unregister a knowledge base. The wiki's files are never touched |
| `molab knowledge versions REF` | yes | List a document's git versions, newest first. The same read as ``GET /history/document`` |
| `molab knowledge write NAME [TEXT]` |  | Write one knowledge document. The same verb as ``write_knowledge`` |

### `project`

| Command | `--json` | What it does |
|---|---|---|
| `molab project create NAME` | yes | Create a project (idempotent on its name) |
| `molab project info PROJECT` | yes | Show one project and its experiments |
| `molab project list` | yes | List the projects |
| `molab project readers add SOURCE` | yes | Register a project metric reader (`--name N --pattern GLOB…`; SOURCE is `work/readers/x.py:Class`), once it loads |
| `molab project readers ls` | yes | List the built-in and project readers, with how many files each matches in the project and how many its sniff refused |
| `molab project readers remove NAME` |  | Drop a reader's registration from the project record (its file stays) |
| `molab project readers test NAME` | yes | Dry-run a reader on the files it matches: files read, unreadable (one example), series names |

### `runs`

| Command | `--json` | What it does |
|---|---|---|
| `molab runs adopt RUN_ID` | yes | Record a finished job that ran outside molab as a sealed attempt, moving its files in |
| `molab runs retime [RUN_IDS]` | yes | Correct adopted attempts whose end is the moment of adoption, from the newest file the job wrote (`-e E --all`, `--dry-run`); ends given with `--finished` and attempts molab ran are never changed |
| `molab runs cancel [RUN_IDS...]` |  | Cancel runs' active attempts: the runs named, or -e with --all / --status |
| `molab runs compare [RUNS...]` | yes | Compare runs by their parameters and metrics; filter and sort like MLflow |
| `molab runs create` | yes | Create a run in an experiment, without executing it (`molab run` executes) |
| `molab runs delete [RUN_IDS...]` |  | Delete runs (directory, every attempt, catalog rows; one history commit each); refused while active, cited, or with assets unless --with-assets |
| `molab runs harvest RUN NARRATIVE` |  | Harvest a terminal run into a sourced knowledge document (Finding by default) |
| `molab runs info RUN` | yes | Show one run: its definition, every attempt, and why the last one failed |
| `molab runs figure RUN NAME SOURCE` | | Keep a molplot Vega-Lite figure from JSON or stdin (`-`) |
| `molab runs ingest-metrics RUN` |  | Read solver logs of the newest attempt into its metrics.mlp.jsonl (additive), with the entry-point readers and the project's own |
| `molab runs list` | yes | List runs: of one experiment (-e), one project (-p), or the whole workspace |
| `molab runs logs RUN` |  | Print an attempt's log, stdout, stderr or traceback (default: the newest attempt) |
| `molab runs prune` |  | Interactively prune bulk directories of a run's executions; records are kept |
| `molab runs reconcile RUN` |  | Bring one of the run's remote attempts home now (default: the newest) |
| `molab runs resolve RUN [--undo]` | yes | Mark a failed or interrupted run resolved (it leaves Needs attention; its status stays), or open it again |

### `target`

| Command | `--json` | What it does |
|---|---|---|
| `molab target add NAME` |  | Register a new compute target on the workspace |
| `molab target connect` |  | Authenticate a remote target with a one-time verification code |
| `molab target exec [COMMAND...]` |  | Execute a command on the workspace target (local or remote transport) |
| `molab target list` | yes | List all registered compute targets |
| `molab target pull REMOTE [LOCAL]` |  | Download a file or directory from the remote workspace |
| `molab target push LOCAL [REMOTE]` |  | Upload a file or directory to the remote workspace |
| `molab target remove NAME` |  | Remove a compute target from the workspace registry |
| `molab target shell` |  | Open an interactive shell on the target (SSH for remote, $SHELL for local) |
| `molab target sync [SOURCE]` |  | Sync files between local and remote workspace via rsync |
| `molab target test NAME` |  | Check destination access with a file round trip under its scratch root |

### `workspace`

| Command | `--json` | What it does |
|---|---|---|
| `molab workspace agents sync` |  | Rewrite the managed block of every level's AGENTS.md; fill missing project files |
| `molab workspace context` |  | Print the workspace's canonical structural read-model (WorkspaceContext) |
| `molab workspace explore` |  | Open the full-screen workspace explorer |
| `molab workspace info` | yes | Show workspace statistics: projects, experiments, runs by status |
| `molab workspace ls [LEVEL]` | yes | List a level's children: projects, experiments, runs or attempts |
| `molab workspace monitor` |  | Open the run dashboard for every run in the workspace |
| `molab workspace record show` |  | Print one record's index.md (whole, --frontmatter, or --body) |
| `molab workspace record write` |  | Replace the body of one record's index.md; its frontmatter is kept |
