# Development

Contributor-facing docs for working on `molab` internals.

## UI

- [Serve and rebuild the UI](ui-serve.md) — daily `molab serve --dev`; bundled preview with `npm run build:web`; wheel only with `-C build-web=true`

## Internals

- [Compiler](compiler.md) — DSL → `CompiledWorkflow` → `ExecutionPlan` lowering + structural engine, identity, caching
- [Task Protocols](task-protocols.md) — `Runnable` / `Streamable` structural contracts

## CI and release

Each workflow's first job, `<file> / context`, runs
[`MolCrafts/molcrafts-ci/actions/ci-context`](https://github.com/MolCrafts/molcrafts-ci/tree/master/actions/ci-context);
every other job gates on its outputs (tier, upstream, pull request dedup).

| workflow | fast tier (a feature-branch push to MolCrafts) | full tier (every fork push; dev / master on MolCrafts; PRs, tags, dispatches) | upstream only |
|---|---|---|---|
| `test.yml` | Linux Python checks (partner pins, Ruff, ty, pytest, real-UID sharing), web checks (Biome, tsc, rstest), workflow validation and docs | + Python suite on macOS | — |
| `docs.yml` | `docs / build` (strict Zensical, en + zh) | same | — |
| `release.yml` | — | — | `v*` tag: `release / build`, `release / pypi` (PyPI, environment `pypi`); `workflow_dispatch` is a dry run anywhere |

CI builds molab against the commits pinned in `.github/partners.env`
(molpy, molrs, mollog, molcfg, molq, and `CI_REF` for molcrafts-ci), never
against published releases or a developer's own sibling checkouts.
`scripts/partners.py` bootstraps `molcrafts_ci.partners` at that `CI_REF` and
uses each ref exactly as written. CI checks them out as siblings, the layout
the `[tool.uv.sources]` path dependencies expect, and builds molrs from source.
The commit hook checks staged files. The required `test / result` check
aggregates the full CI jobs. Linux builds the pinned Python dependencies once
for lint, type checking and tests. The web job shares one install for lint,
type checking and tests. To reproduce the full Python suite locally with
those pins, run `python3 scripts/partners.py run -- uv run --extra dev pytest tests/ -q -m ""`.
See `tests/README.md` for test ownership. A pull request inside a fork skips the jobs its push
already ran. Shared setup is `MolCrafts/molcrafts-ci/actions/<name>@<CI_REF>`,
the same commit as `CI_REF`. Windows is not a target
(termios, process groups). To release, bump `version` in `pyproject.toml`,
merge to master and push a `v*` tag; the PyPI trusted publisher must name
`release.yml` and the `pypi` environment.
