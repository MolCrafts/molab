---
name: molab-release
description: Prepares and tags a molab release that .github/workflows/release.yml builds with the bundled web UI and publishes to PyPI. Use when cutting a new molab version or doing a release dry run.
---

# molab-release

AGENTS.md `## Workflow` records no release rules; the procedure lives in
`.github/workflows/release.yml`. A `v*` tag builds the sdist and the wheel
with the web UI in `src/molab/dist/` and publishes them by trusted
publishing; `workflow_dispatch` is a dry run that only keeps the build.

## Steps

1. **Bump the version.** `version` in `pyproject.toml` and `__version__` in
   `src/molab/__init__.py` carry the same value.
2. **Pass the gates.** Follow the `molab-verify` skill.
3. **Build locally the way the release job does.**

   ```bash
   npm run build:web
   test -s src/molab/dist/index.html
   uv build --out-dir dist
   ```

4. **Dry-run when unsure.** Trigger the release workflow by
   `workflow_dispatch` and inspect its `dist` artifact.
5. **Tag.** Push `v<version>` on MolCrafts; the `pypi` job publishes.

## Done when

- `pyproject.toml` and `src/molab/__init__.py` agree on the version.
- The local build contains `src/molab/dist/index.html` in the wheel.
- The `v<version>` release workflow is green.
