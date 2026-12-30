---
name: molab-verify
description: Runs the molab Python, web, partner and docs gates that CI and the pre-push hook run, and fixes each failure at its cause. Use when a change is ready to push, before opening a pull request, or when CI reports a failure.
---

# molab-verify

See AGENTS.md and `.github/ci.toml`. Install both hook stages with
`uvx pre-commit install`. Commit hooks check file hygiene, Python formatting and
lint. The push hook runs the push checks the change affects; the rest runs on
`master`. Never use `--no-verify`.

## Steps

1. **Install.** `uv sync --extra dev` and, for the web gates, `npm install`
   at the repo root.
2. **Check the partners.** `molci partners` clones the missing ones; the
   commits CI uses are in `.github/ci.toml`.
3. **Format, lint and type-check Python.**

   ```bash
   ruff format --check src/ tests/ && ruff check src/ tests/ && ty check src/
   ```

4. **Run the Python suite.** `pytest tests/ -q`.
5. **Run the web gates.** `npm run lint && npm run typecheck && npm run
   test:web`.
6. **Build both manuals.** `uv run --only-group docs zensical build --strict
   -f zensical.toml` and the same with `-f zensical.zh.toml`.
7. **Verify browser behavior.** Install Chromium with
   `npx playwright install --only-shell chromium` and run `npm run test:browser`.
   `molci check NAME` runs one check of `.github/ci.toml`, `molci check` all.
8. **Fix causes, not gates.** Never skip a hook, weaken a guard test or
   add an ignore to get green; a guard failure means an arrow of the Layer
   DAG (AGENTS.md `## Design preferences`) is wrong.

## Done when

- Ruff, ty and `pytest tests/ -q` pass.
- `npm run lint`, `npm run typecheck` and `npm run test:web` pass.
- Both strict docs builds pass.
