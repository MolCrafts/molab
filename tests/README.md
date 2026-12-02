# Test suite contract — orthogonal by construction

Pruned to a critical core on 2026-07-04 (owner directive). Every new test must
obey this contract; a PR that violates it gets the test deleted, not merged.

## The one rule

**A behavior is tested exactly once, in the layer that owns it.**

The layer DAG (`CLAUDE.md`) decides ownership: run semantics → `test_workspace`,
graph execution → `test_workflow`, shared application verbs → `test_services`.
`test_server` and `test_cli` test **shells only**: route registration, status-code
domains, request validation/aliases, wire shapes, flag parsing, exit codes —
never domain outcomes (those are already owned below; CLI and server share one
services code path by law, so re-asserting the outcome twice tests nothing).

## Running the two suites

```sh
uv run --extra dev pytest tests/ -q
uv run --extra dev pytest tests/ -q -m integration
```

Unit tests exercise the smallest boundary that owns the behavior. Use tiny
inputs, in-process fakes for external services, and assertions on results
or state transitions. End-to-end flows, real RPC services, native worker
processes and privileged sharing checks belong to the integration suite.
Mark the integration test or its module with `pytest.mark.integration`.
Tests using the shared real-service fixtures are marked at collection.
Run both together locally with `-m ""`. Both suites are required in CI.
The real-UID sharing test runs separately
on Linux with the privileges it needs.

**molab stands alone.** The Python agent layer was deleted (D86), and molab
registers no plugin of its own. `test_import_direction.py` pins that the
package stays gone and that molab boots, serves and runs science with every
`molab.*` plugin entry-point group empty.

## Always keep

- Architectural invariant locks: import-guard AST scans, public-surface locks,
  engine-boundary scan, on-disk layout naming law.
- One test per verb/state transition of a core contract (run/resume/rerun
  domains, gate grant/reject/suspend, cache identity, seed validation).
- One regression test per real production bug, docstring citing the bug.

## Never add

- Trivial assertions: field defaults, `__repr__`, `X in __all__` (the surface
  lock owns that), "constructor stores its args", copy/docstring text.
- Cosmetic input permutations of one code path — keep the strongest case plus
  the boundary; parametrize only when the table is the point.
- Re-tests of dependencies (pydantic validation mechanics, stdlib behavior) or of lower layers from upper suites.
- Timing/threshold tests (flaky by construction; performance belongs in a
  dedicated bench repo, not this suite).
- More than one test per deprecation alias.
- UI source-contract tests that assert component source as text — test pure
  logic modules instead; extract logic out of components to make it testable.

## Environment rules

- CLI output assertions go through `click.utils.strip_ansi` — assert the text,
  never the styling (rich styles help output on CI terminals).
- No test may depend on ambient env (color vars, terminal width, wall clock
  thresholds) or on a running server.
