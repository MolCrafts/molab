# molab

Open **molab** in the WiSE session sidebar. Each conversation follows one molab project. The first run it submits or links binds that project; the project menu in the toolbar switches to another one. Runs from other projects stay listed under **Other projects** on the Runs tab.

**Overview** summarizes the bound project from molab's own run listing: runs in flight, the success rate of finished runs, how many need attention, each experiment's status mix, and the latest failed or cancelled runs. Selecting an experiment opens it on the Runs tab.

**Runs** lists this conversation's runs as an experiment tree. Expanding a run shows its status, task progress and live metrics. The metrics come from molab's own metrics view (`…/executions/eNN/monitor?view=metrics`), so every format molab can read is plotted the same way. Successful runs beyond the third per experiment fold away; **Hide finished** in the toolbar keeps only active and failed runs. Use **Link a run** to paste a run or monitor URL. Agents can call `molab_open_run(project, experiment, run, attempt?)` after creating, submitting, or explicitly opening a run.

The sidebar discovers executions with a matching `executor.dsh_session_id`, including CLI, Python, and scheduler submissions. Older executions can be linked manually. Links are stored per profile, session, molab service, run, and optional execution. Duplicate links to one execution are merged. A run URL follows the latest attempt. An execution URL or a URL with `?attempt=e02` tracks that specific attempt. The visible tab refreshes every five seconds.

The React 18 sidebar tab mounts a FluentProvider around the panel. It reads
the resolved color scheme from DSH’s theme service and updates on
`theme/change`. The bundle uses DSH’s React instance. The browser tests load
the built panel through its registered sidebar slot in a React 18 fixture
and exercise keyboard navigation and accessibility in both themes.

## Installation

Use a WiSE web profile with DSH 0.2.1-rc.2 and Node 22.19+ or 24+. Package the bundle from its source directory.

```sh
npm install
npm test
npm pack
```

Install the archive on the target host. Reload the bundle or restart the profile to activate it.

```sh
dsh plugin --profile web add ./molcrafts-molab-dsh-0.7.1.tgz --save-exact --ignore-scripts
```

Each bundle instance connects to one served molab workspace.

| Setting | Purpose |
| --- | --- |
| `MOLAB_API_URL` | molab service root reachable by DSH. Defaults to `http://127.0.0.1:8000`. Omit the trailing `/api`. |
| `MOLAB_DASHBOARD_URL` | Dashboard root reachable by the browser for the same workspace. Defaults to the API root. |
| `MOLAB_API_TOKEN` | Bearer token with workspace read access when the single-user profile requires molab authentication. |

Both the embedded pages and the dashboard tab use the browser’s molab login session. The dashboard must allow embedding. The metrics view needs a molab build that supports `?view=metrics`. The server checks the WiSE owner connection and session before listing associations and reads data from the configured molab service.
