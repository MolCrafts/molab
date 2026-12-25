# Serve and rebuild the UI

Python install and UI compile are separate jobs. Default `pip` / `uv pip` /
`python -m build` **never** invoke npm. Pick one of the three paths below —
do not mix them.

## Daily development (checkout)

HMR against a real API. Rebuild neither the wheel nor `dist/`.

```bash
npm install                         # repo root, once
uv pip install -e ".[dev]"          # Python, once (reinstall only when Python deps change)

molab serve ./lab --dev --port 8000
```

Open the printed **Dev UI** URL (default <http://localhost:5173>), not the
API port. `--dev` starts `npm run dev:api` and proxies `/api` to this
process.

`npm run dev:web` is the MSW mock showcase — it does not talk to a molab
server. Override the UI port with `--ui-port`, or the web tree with
`MOLAB_WEB_DIR`.

## Preview the bundled SPA

What a wheel user sees: one process, no Node at runtime.

```bash
npm run build:web                   # writes src/molab/dist/
molab serve ./lab --port 8000  # open http://localhost:8000
```

An editable install reads the in-tree `src/molab/dist/`. After
`npm run build:web`, **do not** `uv pip install` again.

Empty `dist/` → API-only (`/api/docs`, `/api/health`). `create_app()` finds
the bundle via `importlib.resources.files("molab") / "dist"`.

## Embed a run

Prefix the canonical object path with `/embed` to show the page without
the workbench. The first supported object is a run.

```text
/embed/projects/{project}/experiments/{experiment}/runs/{run}?tab=molplot&attempt={execution}
```

The same `tab` and `attempt` values apply in both entries. Below 640 px of
editor width the run page switches to compact mode. Figures uses
`tab=molplot` and Logs uses `tab=logs`. Workbench links open in a new tab.

The build emits `index.html` at the root and `mounted.html` with a
`/molab/` base. Both load the same application. A same-origin host serves
`mounted.html` for `/molab/embed/*`, strips `/molab` when proxying static
files and API reads, and sends workbench links to the full app. Keep bearer
credentials on the server and preserve `frame-ancestors 'self'`. A side
frame named `molab-side` sends `molab.expand` with the current query or
`molab.close` to its same-origin parent. A pane frame named `molab-tab`
reports its title with `molab.title`. Verify message origin and source.

## Ship a wheel

The only path that should pass `-C`:

```bash
uv pip install . -C build-web=true
```

That runs `npm run build:web` before setuptools packages `src/molab/dist/`.
`src/molab/dist/` is
gitignored (except `.gitkeep`).

```
apps/web/src/  →  npm run build:web  →  src/molab/dist/  →  setuptools  →  wheel
```

A wheel built with the web bundle serves the UI directly after installation.

## Related

- [Start from the UI](../getting-started/start-from-ui.md) — browser workflow for end users
- [Server Lifecycle](../guide/server-lifecycle.md) — auth, `--tunnel`, several workspaces, `ServerManager`
- `apps/web/README.md` — frontend scripts
