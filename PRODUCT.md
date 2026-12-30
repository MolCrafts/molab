# Product

## Register

product

## Users

Computational scientists and research engineers running FAIR experiments: planning workflows, launching runs, inspecting executions, and curating results into knowledge. They work in focused sessions inside an app shell (not a marketing site), often with many projects and long-running jobs.

## Product Purpose

molab is a git-native experiment workspace for computational simulation, safe for coding agents to write into. The UI is the operator console for the workspace hierarchy **project → experiment → run → execution**: browse structure, act on lifecycle verbs (run / resume / rerun / cancel), read logs and metrics, and connect results to knowledge. Success looks like a tool that disappears into the experiment — dense when needed, calm when idle, never ornamental.

## Brand Personality

Precise · quiet · confident

Voice is operational and short. Prefer verb + object labels. No marketing cadence. Data and status speak first; chrome stays out of the way.

## Anti-references

- Cluttered lab-software UIs with nested boxes, rainbow icons, and ALL-CAPS section labels on every card
- Generic SaaS “hero metric” dashboards (giant KPI tiles, decorative gradients, identical icon cards)
- Terminal cosplay as the only aesthetic (pure monochrome density without hierarchy)
- Side-stripe accent cards and glassmorphism decoration

## Design Principles

1. **Hierarchy over decoration** — one clear primary surface per view; secondary panels support, never compete
2. **One component vocabulary** — compose Fluent controls with entity tabs, dashboard sections, and settings fields; avoid card scaffolding around every entity section
3. **Status is semantic, not colorful chrome** — pair the state word and glyph with its semantic color; use the theme’s focus stroke for keyboard focus
4. **Same shape at every level** — project, experiment, run, and execution overviews share layout, density, and typography
5. **Empty states teach the next action** — never a blank void or a shrug

## Standing Visual Preference

The compact workbench uses quiet chrome, named icon actions and short operational copy. Its theme follows the system until a reader chooses light or dark in Appearance. Dashboard, workspace and settings retain text for navigation, data choices, status and scientific meaning. [Design system](DESIGN.md)

## Accessibility & Inclusion

Target WCAG 2.1 AA for text contrast and focus rings. Preserve `prefers-reduced-motion`. Status must not rely on color alone (labels + icons). Tabular numbers for counts and durations.
