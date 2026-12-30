---
name: molab-api
description: Changes a molab HTTP route or wire schema and regenerates the web UI's API client from the server's OpenAPI. Use when adding or changing a route under src/molab/server/routes/ or a model under src/molab/server/schemas/, or when the web client is out of date.
---

# molab-api

The UI is downstream of the server's OpenAPI. AGENTS.md
`### Hard invariants` owns the rules: the OpenAPI surface is under
`src/molab/server/routes/`, `apps/web/src/api/generated/` is never edited by
hand, and a server plugin keeps its wire models in its own package.

## Steps

1. **Change the server side.** Edit the route in `src/molab/server/routes/`
   and its models in `src/molab/server/schemas/`; routes call
   `molab.services` or the domain layers, never the CLI.
2. **Test the route.** Add or update a test under `tests/test_server/` and
   run it with `pytest {path} -v` (see the `molab-test` skill).
3. **Dump the schema.** `uv run python scripts/dump_openapi.py` writes
   `openapi.json` at the repo root (gitignored).
4. **Regenerate the client.** `npm run generate:api` from the repo root.
   For the sharing contract, run `npm run generate:sharing`, which also
   rewrites `sharing.openapi.json`.
5. **Update the hand-written wrappers.** Adapt the callers in
   `apps/web/src/api/` and the query keys and invalidations AGENTS.md
   `### UI` names.
6. **Check the web side.** `npm run typecheck && npm run test:web`.

## Done when

- Generated files under `apps/web/src/api/generated/` come only from
  `npm run generate:api`.
- `pytest tests/test_server -q` passes.
- `npm run typecheck` and `npm run test:web` pass.
