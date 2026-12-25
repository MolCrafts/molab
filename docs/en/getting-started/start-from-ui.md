# Start from the UI

This guide is for the user who wants to create and manage experiments
from the browser, without writing Python first. You will bring up the
Molab server, open the bundled web UI, create a project and an
experiment through dialogs, launch a run, and then monitor and manage
that run from the same screens.

Everything described here was verified against the current UI. Where a
capability is not implemented yet, it is marked **TODO** inline, and the
[feature status table](#feature-status) at the end collects all of them
in one place.

## The model in thirty seconds

The UI presents the same hierarchy the workspace stores on disk:

| Level | What it is |
|---|---|
| **Workspace** | A directory Molab owns. One server can serve several. |
| **Project** | A container that groups related experiments. |
| **Experiment** | A workflow plus a parameter space plus an optional default compute target. |
| **Run** | One immutable execution request: concrete parameters, a status (`pending → running → succeeded / failed / cancelled`). |
| **Execution** | One physical attempt of a run (`eNN`). A run accumulates attempts when it is resumed or rerun. |

## 1. Start the server

```bash
pip install git+https://github.com/MolCrafts/molq git+https://github.com/MolCrafts/molab   # PyPI release pending
molab serve ./lab --port 8000
```

Open <http://localhost:8000>. The wheel ships the production UI build,
so this one process serves both the REST API and the interface — no
Node.js required. If `./lab` does not exist or has no workspace record (`index.md`),
`serve` initializes it automatically.

> **Checkout / live UI:** from a source tree, one command for API + HMR:
>
> ```bash
> molab serve ./lab --dev --port 8000
> ```
>
> Open the printed **Dev UI** URL (default <http://localhost:5173>), not
> the API port. `--dev` starts `npm run dev:api` (real `/api` proxy).
> `npm run dev:web` is the MSW mock, not this path. Rebuild the bundled SPA
> with `npm run build:web` (no `uv pip` reinstall on an editable install);
> `-C build-web=true` is the wheel path only. Full table:
> [Serve and rebuild the UI](../development/ui-serve.md). Auth / tunnel /
> several workspaces: [Server Lifecycle](../guide/server-lifecycle.md).

You can serve several directories at once by listing them;
the UI shows each one in the left panel and you switch by clicking into
its tree.

### Optional: require login

Loopback serves stay open by default. To protect the UI and API with
filesystem users (under `~/.molcrafts/.molab/auth/`):

```bash
molab auth login -u admin          # first user becomes admin
molab serve ./lab --auth
```

The browser shows a sign-in page (default username `admin`). Admins can
manage accounts under **Settings → Users**. Non-loopback binds
(`--host 0.0.0.0`) refuse to start without auth. Details:
[Server Lifecycle](../guide/server-lifecycle.md#http-auth-optional).

### Optional: share a public URL (`--tunnel`)

On a login node, or when a colleague needs the UI, punch a hole while
the API stays on loopback:

```bash
molab serve ./lab --tunnel
```

The public URL is printed on the start banner. Provider, token, and
binary path come from `--via` / `--tunnel-token` or `molab config`
(`tunnel.*`) — never from the environment. Details:
[Server Lifecycle](../guide/server-lifecycle.md#share-ui-with-a-colleague-tunnel).

## 2. Find your way around

The activity bar on the left switches the panel between five views:

- **Experiments** — the Project → Experiment → Run tree. This is where
  you create and manage everything; most of this guide lives here.
- **Runs** — a workspace-wide dashboard: KPI strip, status mix,
  activity and Gantt charts, and a run table with facet filters
  (status, project, and friends) that persist in the URL.
- **Workflow** — all workflow definitions as cards; opening one shows
  its task graph on an editable canvas.
- **Workspace** — the raw file tree of the workspace directory, with a
  file viewer/editor and "New file / New folder" actions.
- **Asset** — the asset inventory (artifacts, logs, checkpoints) with
  lineage back to the run and task that produced each one.

Whatever you open — a project, a run, a workflow, a file — opens as a tab
in the editor area. A single click opens an italic preview tab that the next
click replaces; double-click it, or start editing in it, to keep it. Drag a
tab to an edge of the editor area, or press **Ctrl+Shift+Arrow**, to put two
editors side by side or one above the other; every tab keeps its page while
another is in front, and the URL follows the tab you bring forward. Closing
a tab with unsaved edits asks first. The arrangement is kept per workspace.

A command palette and a **Settings** page (remote workspaces, compute
targets, and Users when auth is on) round out the shell.

## 3. Create a project

In the **Experiments** panel, click the **+** button in the header. The
*Create Project* dialog asks only for a name. The project appears in the
tree immediately, with an experiment counter on the right.

## 4. Create an experiment

Two equivalent entry points:

- right-click the project in the tree → **New experiment**, or
- open the project and click the **New Experiment** button.

The *Create Experiment* dialog takes:

| Field | Meaning |
|---|---|
| **Name** | Required. The experiment id is derived from it. |
| **Workflow** | Optional path to a workflow file. Leave blank to start with an empty canvas and draft the workflow in the UI (step 5). |
| **Parameters (JSON)** | The experiment's parameter space, e.g. `{"temperature": 300}`. Defaults inherited by every run. |
| **Default target** | Optional compute target preselected for every run. **+ Add new target…** registers one inline without leaving the dialog. |

## 5. Give the experiment a workflow

An experiment needs a workflow before a run can compute anything. Two
paths:

**Draft it on the canvas.** Open the **Workflow** panel and click **New
workflow** (pick the project, name it — this creates the backing
experiment and opens an empty canvas), or right-click an existing
experiment → **Open workflow**. The canvas is editable: add and connect
tasks, click a node to inspect it in the right panel, and save with
**⌘S / Ctrl+S**. Unsaved edits prompt before you navigate away, and
**Discard** reverts to the last saved graph.

**Author it in Python.** Define the workflow in code as shown in
[Your First Workflow](first-workflow.md) and declare it on the
experiment from a script. The UI then displays that graph read-along —
this is the usual path for non-trivial scientific workflows today.

## 6. Launch a run

From the experiment page click **Run** (or right-click the experiment →
**New run**). The *Launch Run* dialog shows the workflow (read-only),
takes the run's **Parameters (JSON)**, and lets you pick a **Target**:

- **With a compute target** — the run is created and immediately
  dispatched to the molq scheduler on that target. Status moves to
  `running` on its own.
- **Local / pending** — create the run, then use the run page **Start**
  action (pick a compute target, including the built-in `local` host)
  or the CLI:

  ```bash
  molab run
  ```

  Resume / Rerun / **Rerun fresh** (bypass cache) are also on the run
  header for retryable statuses.

## 7. Monitor a run

**Overview** is the first tab on the experiment page. In **Experiment → Runs**,
choose a parameter and a value to narrow the list. **All** clears the value
selection. The parameter choice combines with the text filter, and the URL
retains both filters.

Click any run in the tree to open the run page:

- **Overview** — run id, project, experiment, parameters, results,
  duration, backend, and execution count.
- **Executions** — one row per attempt (`eNN`) with its
  status and timing; selecting an attempt scopes the Logs tab to it.
- **Logs** — captured stdout/stderr per attempt, with a "view latest"
  shortcut.

Result-type plugins (e.g. MolPlot for LAMMPS logs, MolVis for structures) contribute extra
tabs automatically when matching files exist in the run directory.

For a fleet-level view, switch to the **Runs** panel and filter the
dashboard by status or project; the Gantt chart shows attempts over
time.

## 8. Manage runs and clean up

What the tree's context menus offer today:

| Object | Actions |
|---|---|
| Project | Open project · New experiment · Refresh · **Delete project** |
| Experiment | Open experiment · New run · **Sweep** · Open workflow · **Delete experiment** |
| Run | Open run · Start / Resume / Rerun / Rerun fresh · **Cancel run** · Export zip · Harvest · View logs · Copy run ID |

Deletes ask for confirmation and remove the object and its children
from the workspace. Runs themselves cannot be deleted — a run is the
immutable record of an execution request; you **cancel** a live
`running` run instead (`POST …/cancel`, same verb as
`molab runs cancel`).

A `failed` or `cancelled` run can be continued — two distinct verbs,
both keeping the same run id:

- **Resume** — create a new Execution, keep the completed tasks'
  outputs, recompute only what didn't finish.
- **Rerun** — open a fresh attempt (`eNN`) from the top of
  the graph; **Rerun fresh** also bypasses content-addressed cache
  reads (`?fresh=true` / CLI `--rerun --fresh`).

**Export** downloads the run directory as a zip. **Harvest** (terminal
runs only) writes a sourced knowledge document — a `Finding`, `Report`,
`Plan` or `Observation` — under the experiment from a short narrative. Experiment **Sweep** creates one pending run per value
on a single parameter axis.

Still **TODO**: rename/archive entities; rich multi-axis sweep UI;
bulk multi-select lifecycle; side-by-side run compare beyond the
existing Compare / Aggregate views.

## 9. Compute targets and settings

**Settings** has two tabs:

- **Remote workspaces** — register another Molab server's workspace so
  it appears in your tree (descriptors live in `~/.molcrafts/.molab/`).
- **Compute targets** — register molq execution targets (stored in the
  workspace's `index.md` record). Targets registered here are what the
  Create Experiment and Launch Run dialogs offer, and the **+ Add new
  target…** link in those dialogs lands in the same registry.

## Feature status

| Capability | From the UI | Notes |
|---|---|---|
| Create project / experiment / run | ✅ | Dialogs in the Experiments panel |
| Draft a workflow on the canvas | ✅ | Editable graph, ⌘S saves — true science still usually needs Python |
| Monitor runs (overview, attempts, logs) | ✅ | Plus the Runs dashboard |
| Delete project / experiment | ✅ | With confirmation |
| Cancel a running run | ✅ | `POST …/cancel` — same verb as CLI `molab runs cancel` |
| Start / Resume / Rerun (incl. Rerun fresh) | ✅ | Run header actions; `fresh` bypasses cache reads |
| Register compute targets / remote workspaces | ✅ | Settings, or inline from dialogs |
| Assets and lineage browsing | ✅ | Asset panel |
| Export run as ZIP from the run page | ✅ | Uses `archive_folder_zip_iter` (streamed) |
| Harvest run → Knowledge from UI | ✅ | Terminal runs; `POST …/harvest` → `Finding.harvest` |
| Create parameter sweep from UI | ✅ | Single-axis Sweep dialog (full DOE still Python/CLI) |
| Rename / archive objects | **TODO** | Create + delete only |
| Bulk multi-select lifecycle | **TODO** | Multi-select mainly for metrics aggregate |

## Where to go next

Once the click-through model feels natural, [Your First
Workflow](first-workflow.md) shows how real workflows are authored in
Python, and [Track a Run](tracked-runs.md) explains what all of this
looks like on disk.
