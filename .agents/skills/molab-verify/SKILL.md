---
name: molab-verify
description: Runs the molab Python, web, partner and docs gates that CI and the pre-push hook run, and fixes each failure at its cause. Use when a change is ready to push, before opening a pull request, or when CI reports a failure.
---

# molab-verify

See AGENTS.md and .github/workflows/test.yml. Install both hook stages
with `pre-commit install --install-hooks` or `prek install`. Commit hooks
check file hygiene, Python formatting and lint, and UI tokens. Push hooks run
the web gates for frontend changes. Never use `--no-verify`.

## Steps

1. **Install.** `uv sync --extra dev` and, for the web gates, `npm install`
   at the repo root.
2. **Check the partners.** `python3 scripts/partners.py check` (every
   partner in `.github/partners.env` resolves).
3. **Format, lint and type-check Python.**

   ```bash
   ruff format --check src/ tests/ && ruff check src/ tests/ && ty check src/
   ```

4. **Run the Python suite.** `pytest tests/ -q` (see the `molab-test`
   skill for running it against the pinned partners).
5. **Run the web gates.** `npm run lint && npm run typecheck && npm run
   test:web`.
6. **Build both manuals.** `uv run --only-group docs zensical build --strict
   -f zensical.toml` and the same with `-f zensical.zh.toml`.
7. **Verify browser behavior.** Install Chromium with
   `npx playwright install --only-shell chromium` and run `npm run test:browser`.
   `prek run --all-files --hook-stage pre-push` runs the web and browser checks.
   Partner, Python and docs gates run separately. Verify GitHub Actions for
   the exact pushed commit before reporting CI success.
8. **Fix causes, not gates.** Never skip a hook, weaken a guard test or
   add an ignore to get green; a guard failure means an arrow of the Layer
   DAG (AGENTS.md `## Design preferences`) is wrong.

## Done when

- Ruff, ty and `pytest tests/ -q` pass.
- `npm run lint`, `npm run typecheck` and `npm run test:web` pass.
- `python3 scripts/partners.py check` passes.
- Both strict docs builds pass.
