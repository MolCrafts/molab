# Open questions

Debts the arch-own chain recorded and did not close. Decided items are not listed here.

## Crepe `molab:` links are unverified

After knowledge documents may contain `molab:` links, clicking one in the Milkdown Crepe editor (`NoteEditor.tsx`) and proving a Crepe save round-trips `[x](molab:…)` byte for byte has not been checked.

## `molab:asset/<id>` stays unresolved in markdown

The server side is closed: `ManagedAssetResponse` carries `ref` (`molab:asset/<id>`). What remains is UI work: the markdown renderer does not yet resolve such a link against the asset list, so it shows as plain text. Deferred with the UI (frozen for the backend polish, `.claude/specs/goal.md`).

## Missing upstream evidence file

The comparison that rejected Temporal, Ray, AiiDA, and PSI/J as workflow-engine replacements is not in the tree. The verdict (they lose on one source of truth and on one-wheel distribution) stays in CLAUDE.md. The evidence file itself is missing.

## Run lock is keyed by a bare run id

The run metadata lock (`Run._metadata_lock`) and the `ExecutionRepository` create / state / seal locks use the bare run id. Accepted legacy debt from the execution-mode work; no layer above workspace composes a lock path any more (the server's keyed attempt creation takes `entity_record.record_lock` on the run's executions directory). `qualify_run_id` remains the permanent qualifier when a bare id must be turned into a `molab:` ref.
