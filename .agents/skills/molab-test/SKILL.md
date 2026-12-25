---
name: molab-test
description: Writes or changes molab tests in the mirrored tests/ tree or beside the web UI source and runs them the way CI and the pre-push hook do. Use when adding or changing behavior in src/molab/ or apps/web/src/, or when a test fails.
---

# molab-test

Python tests mirror `src/molab/` under `tests/`; web UI tests live in
`apps/web/src/`. AGENTS.md `## Testing` owns the rules and the guard tests
that lock the architecture; `## Build and gates` owns the commands.

## Steps

1. **Put the test where the source is.** `src/molab/<layer>/x.py` is tested
   in `tests/test_<layer>/`; a web module is tested by a `*.test.ts` beside
   it in `apps/web/src/`, a component by a `*.dom.test.tsx` that renders it
   with `renderWorkbench` (`apps/web/src/__fixtures__/renderWorkbench.tsx`)
   and queries by role and accessible name.
2. **Respect the guard tests.** Never weaken an import guard
   (`tests/test_<layer>/test_import_guard.py`) or a contract test listed in
   AGENTS.md `## Testing` to make a change pass; change the code instead.
3. **Run one file while iterating.** In the environment from
   `uv sync --extra dev`, run `pytest {path} -v`.
4. **Run the unit suite.** `molci check python` runs ty and the unit tests
   as the push hook and CI do, in the `.venv` as it is;
   `scripts/ci-setup.sh python` makes one from the partner checkouts.
5. **Check coverage when it matters.**
   `pytest tests/ --cov=src/molab --cov-report=term-missing`.
6. **Run the web tests for UI changes.** `npm run test:web` from the repo
   root.

## Done when

- The changed behavior has a test in the mirrored location.
- `pytest tests/ -q` passes, guard and contract tests included.
- `npm run test:web` passes when `apps/web/` changed.
