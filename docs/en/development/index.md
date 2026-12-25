# Development

Contributor-facing docs for working on `molab` internals.

## UI

- [Serve and rebuild the UI](ui-serve.md) — daily `molab serve --dev`; bundled preview with `npm run build:web`; wheel only with `-C build-web=true`

## Internals

- [Compiler](compiler.md) — DSL → `CompiledWorkflow` → `ExecutionPlan` lowering + structural engine, identity, caching
- [Task Protocols](task-protocols.md) — `Runnable` / `Streamable` structural contracts

## CI and release

Install the hooks once per clone, and `molci` once per machine:

```bash
uv tool install "molcrafts-ci @ git+https://github.com/MolCrafts/molcrafts-ci@v1"
uvx pre-commit install
```

A commit checks its own files. A push runs the checks of `.github/ci.toml` that
it affects: `python` (ty and the unit tests) and `web` (Biome, UI conformance, tsc
and the unit tests). `master` runs every check on Linux, with the integration and
browser tests and the strict build of both manuals, then the Python checks on
macOS. Windows is not a target (termios, process groups). A pull request from a
fork gets the push checks on Linux. The scheme is described in
[molcrafts-ci](https://github.com/MolCrafts/molcrafts-ci/blob/dev/docs/ci.md).

`[partners]` in `.github/ci.toml` pins molpy, mollog, molcfg, molvis and molq at
full commits. CI checks them out as siblings, the layout the `[tool.uv.sources]`
path dependencies expect. Locally `molci partners` clones the missing ones; an
existing checkout is used as it is. `scripts/ci-setup.sh python` and
`scripts/ci-setup.sh web` build them and install the environment of the checks.
See `tests/README.md` for test ownership.

To release, bump `version` in `pyproject.toml`, merge to master and push a `v*`
tag: `release.yml` builds and publishes to PyPI, and `workflow_dispatch` is its
dry run. The PyPI trusted publisher must name `release.yml` and the `pypi`
environment.
