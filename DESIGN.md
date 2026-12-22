---
name: molab
description: Compact scientific workbench built with Fluent UI v9
colors:
  light-colorBrandBackground: "#0d7377"
  light-colorBrandBackgroundHover: "#0b696d"
  light-colorBrandForeground1: "#0d7377"
  light-colorBrandBackground2: "#e0f5f4"
  light-colorNeutralBackground1: "#ffffff"
  light-colorNeutralBackground2: "#fafafa"
  light-colorNeutralForeground1: "#242424"
  light-colorNeutralForeground2: "#424242"
  light-colorNeutralForeground3: "#616161"
  light-colorNeutralStroke1: "#d1d1d1"
  light-colorNeutralStroke2: "#e0e0e0"
  light-colorStrokeFocus2: "#000000"
  light-colorStatusSuccessForeground1: "#0e700e"
  light-colorStatusDangerForeground1: "#b10e1c"
  light-colorStatusWarningForeground1: "#bc4b09"
  dark-colorBrandBackground: "#0b696d"
  dark-colorBrandBackgroundHover: "#0d7377"
  dark-colorBrandForeground1: "#5cbab9"
  dark-colorBrandBackground2: "#042124"
  dark-colorNeutralBackground1: "#292929"
  dark-colorNeutralBackground2: "#1f1f1f"
  dark-colorNeutralForeground1: "#ffffff"
  dark-colorNeutralForeground2: "#d6d6d6"
  dark-colorNeutralForeground3: "#adadad"
  dark-colorNeutralStroke1: "#666666"
  dark-colorNeutralStroke2: "#525252"
  dark-colorStrokeFocus2: "#ffffff"
  dark-colorStatusSuccessForeground1: "#54b054"
  dark-colorStatusDangerForeground1: "#dc626d"
  dark-colorStatusWarningForeground1: "#faa06b"
  light-status-running: "#0d7377"
  light-status-queued: "#616161"
  light-status-interrupted: "#bc4b09"
  light-status-failed: "#b10e1c"
  light-status-stopped: "#424242"
  light-status-cancelled: "#616161"
  light-status-succeeded: "#0e700e"
  light-status-none: "#707070"
  dark-status-running: "#5cbab9"
  dark-status-queued: "#adadad"
  dark-status-interrupted: "#faa06b"
  dark-status-failed: "#dc626d"
  dark-status-stopped: "#d6d6d6"
  dark-status-cancelled: "#adadad"
  dark-status-succeeded: "#54b054"
  dark-status-none: "#999999"
  light-chart-ink: "#0c5da5"
  light-chart-system-1: "#0c5da5"
  light-chart-system-2: "#a67c00"
  light-chart-system-3: "#b5348e"
  light-chart-temperature-250K: "#9a80bd"
  light-chart-temperature-298K: "#8064aa"
  light-chart-temperature-333K: "#6b4c9a"
  light-chart-temperature-363K: "#553a82"
  light-chart-temperature-473K: "#3b2462"
  dark-chart-ink: "#4f9be0"
  dark-chart-system-1: "#4f9be0"
  dark-chart-system-2: "#d9a92e"
  dark-chart-system-3: "#e36fbf"
  dark-chart-temperature-250K: "#8569b8"
  dark-chart-temperature-298K: "#9f86cc"
  dark-chart-temperature-333K: "#b9a6dd"
  dark-chart-temperature-363K: "#d3c6ec"
  dark-chart-temperature-473K: "#e9e1f6"
typography:
  label:
    fontFamily: "fontFamilyBase (Segoe UI)"
    fontSize: "12px"
    lineHeight: "16px"
  body:
    fontFamily: "fontFamilyBase (Segoe UI)"
    fontSize: "14px"
    lineHeight: "20px"
  subtitle:
    fontFamily: "fontFamilyBase (Segoe UI)"
    fontSize: "16px"
    lineHeight: "22px"
  heading:
    fontFamily: "fontFamilyBase (Segoe UI)"
    fontSize: "20px"
    lineHeight: "28px"
  board:
    fontFamily: "fontFamilyBase (Segoe UI)"
    fontSize: "24px / 28px"
  mono:
    fontFamily: "fontFamilyMonospace (Consolas)"
spacing:
  spacingHorizontalXXS: "2px"
  spacingHorizontalXS: "4px"
  spacingHorizontalSNudge: "6px"
  spacingHorizontalS: "8px"
  spacingHorizontalMNudge: "10px"
  spacingHorizontalM: "12px"
  spacingHorizontalL: "16px"
  spacingHorizontalXL: "20px"
  spacingHorizontalXXL: "24px"
  spacingHorizontalXXXL: "32px"
rounded:
  borderRadiusSmall: "2px"
  borderRadiusMedium: "4px"
  borderRadiusLarge: "6px"
  borderRadiusXLarge: "8px"
---

# MolAb workbench design

The workbench keeps the explorer, open editors and the active scientific task in view. Tables put a run’s name beside its status, charts pair marks with readouts, and editors give the document or canvas the remaining pane space. Controls and icons come from Fluent UI v9 and Fluent System Icons. Product compositions such as the entity tabs, run status badge and trajectory player live with their features.

## Colors

The web root supplies one `FluentProvider`. The web app and the VS Code webview apply their provider theme to the document body. Dialogs and menus inherit the theme through Fluent portals. The DSH panel scopes its theme, document reset and portals to its mount in the host page. The MolCrafts teal ramp feeds Fluent’s `createLightTheme` and `createDarkTheme`. The workbench follows the operating system’s color preference until the user chooses Light or Dark using **Theme** in the application bar or **Settings › Appearance**. That choice and the text-size choice are stored separately.

The frontmatter lists resolved theme values at Compact size. Components read the corresponding Fluent tokens. For example, the light brand button background and brand text are both `#0d7377`. In dark mode those roles resolve to different steps, `#0b696d` for the background and `#5cbab9` for the text. The editor uses `colorNeutralBackground1`, the status strip uses `colorNeutralBackground2`, and quiet separators use `colorNeutralStroke2`. In dark mode the chrome (title bar, explorer, tab strip, status strip) is one level, `#1f1f1f`, one step below the `#292929` content, and the workflow canvas draws its dot grid in `colorNeutralStroke2`.

## Typography

Type comes from two Fluent tokens and nothing else: `fontFamilyBase` (Segoe UI) for text and `fontFamilyMonospace` (Consolas) for ids, paths, code, logs and job ids. Arimo and Cousine are metric-compatible stand-ins in Figma only and never ship. Weights are `fontWeightRegular` (400) and `fontWeightSemibold` (600).

Four sizes carry every view, at Compact size: 20 px (`fontSizeBase500`) for a page or empty-state title, 16 px (`fontSizeBase400`) for a section title or readout value, 14 px (`fontSizeBase300`) for body text, table cells and tree rows, and 12 px (`fontSizeBase200`) for labels, captions and axis ticks, which is the floor. Boards alone use 24 px (`fontSizeBase600`) and 28 px (`fontSizeHero700`). There is no 10, 11 or 13 px text. Muted text is always `colorNeutralForeground3` (#616161 light, #adadad dark), 4.5:1 or better on white and on a selected row. Readouts that need aligned digits use tabular numerals. Chart text is 12 px in the resolved `fontFamilyMonospace`, because a canvas cannot read the CSS variable.

Appearance offers Compact (100%), Default (112.5%), Large (125%), Larger (137.5%) and Largest (150%). The provider scales the font-size and line-height tokens across the Base and Hero ramps. Spacing, radii and strokes retain their theme values.

## Layout

On desktop the shell separates explorer and editor with resizable panels. The editor tab strip selects open destinations. The palette finds entities in the workspace catalog; breadcrumbs and entity links use the same project, experiment and run URL builders. Within an entity, a Fluent `TabList` selects views. The strip scrolls the active tab into view and offers an overflow menu for clipped views. Visited panels keep their local state through React `Activity` when switching tabs. Narrow workbench headers place the title and navigation above the page actions.

Feature styles use Griffel and Fluent horizontal and vertical spacing tokens. The spacing scale includes intermediate 6, 10 and 20 px steps. Panes that contain a scrolling table, document or graph can shrink within the shell.

Overview content starts 24 px inside the editor with 20 px of space above it. At desktop widths the content measure is at most 1120 px. At wide widths the project summary and instruments occupy up to 640 px beside a chart column up to 768 px. The knowledge reading column measures up to 720 px.

## Shapes and elevation

Neutral surfaces and hairline separators give the shell its flat appearance. Containers are hairline lists, not cards; the only filled blocks are code and logs (#f5f5f5) and the interrupted banner (`colorStatusWarningBackground1`, #fff9f5). Corner radii are 2 px (checkboxes) and 4 px (buttons, inputs, menus, chips, tooltips); the Fluent theme supplies them and the overlay shadows. Hit targets are 24 px or more: a 16 px glyph sits in a 24 × 24 target. Row actions appear on hover and keyboard focus.

## Components and keyboard focus

- Use Fluent `Button` or `ToolbarButton` for actions. A primary text button identifies the commit action in a dialog. Icon-only actions have accessible names; tooltips can explain them without consuming toolbar space.
- Put form controls inside a Fluent `Field` with their label and, when needed, help or validation. Appearance uses two labeled dropdowns. The Smoothing slider uses a continuous rail and native hundredth steps. The significant-digits slider marks its eight choices.
- Represent run states with `StatusIcon` (glyph alone) or `StatusBadge` (glyph and word, 24 px tall). Both read [the vocabulary](apps/web/src/app/status/vocabulary.ts) and carry the state's meaning as their tooltip. A non-run problem uses `ProblemIcon`.
- Keyboard focus needs its own visible treatment. Selectable runs-table rows draw one bottom separator at rest and a 2 px `colorStrokeFocus2` outline on `:focus-visible`. The focus stroke resolves to black in light mode and white in dark mode. A destructive confirmation uses an alert dialog with named Cancel and confirm buttons, and the dialog returns focus to its invoker.

## Status: one glyph, one word, one meaning

The vocabulary has seven run states in one canonical order, used by facets, legends, the status bar and every list: **Running** (still ring with an arc) "Working now." · **Queued** (clock) "Waiting for the scheduler." · **Interrupted** (filled triangle) "molab lost contact (no heartbeat). The code may have been fine." · **Failed** (filled circle with a bar) "The job ended with an error or without an exit status." · **Stopped** (outline circle with a filled square) "Reached its step limit before the stop rule was met: not converged." · **Cancelled** (filled circle with a cross) "Stopped on purpose." · **Succeeded** (filled circle with a check) "Finished and met its goal." Empty containers show **No runs** (dashed circle) "Nothing has run here yet." The meaning is the glyph's tooltip, word for word.

**Problem** (outline triangle, neutral) is not a run state: a permission denied, an unreadable file, a status word molab cannot read. It never uses the Interrupted triangle. Refresh is an action, not a state.

Glyph ink is a Fluent token in both themes: running `colorBrandForeground1` (#0d7377 / #5cbab9), queued and cancelled `colorNeutralForeground3` (#616161 / #adadad), interrupted `colorStatusWarningForeground1` (#bc4b09 / #faa06b), failed `colorStatusDangerForeground1` (#b10e1c / #dc626d), stopped `colorNeutralForeground2` (#424242 / #d6d6d6), succeeded `colorStatusSuccessForeground1` (#0e700e / #54b054), no runs `colorNeutralForeground4` (#707070 / #999999). Status hues appear only in status glyphs and outcome bars.

A failed attempt whose error is `ZombieRun` (molab reaped a lost owner) shows Interrupted, unless the server sends a `displayStatus`. Needs attention, the tree badge and the status bar count one open set: runs whose latest attempt is failed or interrupted and that nobody marked resolved, even after a rerun superseded them. A collapsed tree node rolls up attention and live states only: Failed, then Interrupted, Running, Queued. The status bar prints glyph, count and word ("2 interrupted", "1 failed").

## Numbers and names

Every view prints through [one formatter](apps/web/src/lib/format/index.ts). A step in a sentence is exact with thin-space (U+2009) groups, "75 001"; in a label, tree row, breadcrumb or axis tick it is short, "500k", "2M". A measured value has three significant figures and its unit, "132 meV/Å"; a spread is mean ± sd at the mean's precision, "132 ± 10 meV/Å". Durations use s, m, h and d with at most two units and no decimals: "< 1 s", "14 s", "2 m", "1 h 21 m", "3 h", "2 d 4 h". A run's duration is the sum of its attempts' run times. Lists say how long ago, "16 h ago"; detail views say when, local and without the year, "17 Dec 14:10". A missing value is a blank cell, never "—" or "0 s". A set of job ids is one range, "6835190–95".

Run labels are built from parameters: "train-monitor · peo_dp25_n4 · 500k", "teacher-md · ecemc_320 · npt", "test-eval · peo_dp5_n4 model", "bench-infer · gh200"; sweeps and cells name the system alone, "peo_dp15_n2". The job id follows in muted monospace. A tree row drops the kind, which its group header names, and a shared system prefix: "dp25_n4 · 500k".

## Charts

Colour has three jobs that never mix: single-series ink (#0c5da5 / #4f9be0), system categories (#0c5da5, #a67c00, #b5348e / #4f9be0, #d9a92e, #e36fbf) and the absolute temperature ramp (250 K #9a80bd, 298 K #8064aa, 333 K #6b4c9a, 363 K #553a82, 473 K #3b2462; on dark it runs dim to bright, #8569b8 to #e9e1f6), with line style by rank (solid, long dash, short dash). A category chart and an ink chart never share a view. Values live in [chart tokens](apps/web/src/lib/chart-tokens.ts).

The legend sits inside the plot, top-right, and lists only what the plot draws: a line, a line on its ± sd band ("train ± sd"), or a dot with an error bar ("eval ± sd"). The panel title carries quantity and unit, "eval F RMSE (meV/Å)", and the x axis is titled, "step" or "time (ps)". RMSE-like axes are log by default, with Log and Linear offered. Bands are 20 % of the line colour and clipped to the plot area. Progress plots carry no event lines and no annotation text. Curves fill their plot; a "Shared x" toggle is offered, off by default. Metrics views have no tables: the legend names each line, and a tooltip gives the value at the pointer.

## Scientific overviews

The workspace overview places a verdict above its gauges. The success dial shows the share of finished runs that succeeded. Before any run finishes, its center shows the number in flight. The unit meter draws a mark per run up to its display capacity and labels the remainder with a count. Queued marks have an outline. The duration range spans fastest to slowest with a box for the middle half and a median rule.

Brushing the activity chart selects a time window. Selecting a backend narrows the page to its attempts. The outcome-by-project chart opens a project preview. A filter strip shows the scope and offers a clear action. Partial inventories are identified in the verdict.

The experiment overview can break outcomes down by task or a varying parameter. When sweep results are available it plots the metric across that parameter.

The run overview is operational: status line, verdict, attempts, durations, started and ended, last heard, steps per second and actions, with an "Open Metrics" link. Charts live in Metrics tabs. Overview charts render through the Vega-Lite integration, which takes interface colors from the active theme and status colors from MolAb’s vocabulary. The molecular viewer and chart plugins retain their own scientific representations.

## Implementation sources

- [Web provider](apps/web/src/index.tsx), [brand ramp](apps/web/src/lib/brand.ts), [theme selection](apps/web/src/lib/ui-theme.ts), [text scaling](apps/web/src/lib/ui-scale.ts) and [Appearance](apps/web/src/app/settings/AppearancePanel.tsx).
- [Shell](apps/web/src/app/layout/AppShell.tsx), [narrow header](apps/web/src/app/shell/MobileChrome.tsx), [editor tabs](apps/web/src/app/shell/EditorTabStrip.tsx), [entity tabs](apps/web/src/app/components/entity/EntityTabs.tsx) and [status strip](apps/web/src/components/workbench/WorkbenchStatusStrip.tsx).
- [Entity URLs](apps/web/src/app/entities/paths.ts), [breadcrumbs](apps/web/src/app/entities/breadcrumbTrail.ts) and [palette catalog](apps/web/src/app/entities/catalog.ts).
- [Runs table](apps/web/src/app/runs/WorkspaceRunsTable.tsx), [confirmation](apps/web/src/components/ConfirmDialog.tsx), [status vocabulary](apps/web/src/app/status/vocabulary.ts), [status ink](apps/web/src/lib/status-ink.ts), [status badge](apps/web/src/components/workbench/StatusBadge.tsx), [formatter](apps/web/src/lib/format/index.ts), [chart tokens](apps/web/src/lib/chart-tokens.ts), [series panel](apps/web/src/plugins/molplot/panel-spec.ts), [chart legend](apps/web/src/plugins/molplot/ChartLegend.tsx) and [chart controls](apps/web/src/plugins/molplot/MolplotStyle.tsx).
- [Overview layout](apps/web/src/app/components/entity/gauges/OverviewLayout.tsx), [instrument strip](apps/web/src/app/components/entity/gauges/InstrumentStrip.tsx), [chart renderer](apps/web/src/app/components/entity/gauges/vega/OverviewChart.tsx), [instrument typography](apps/web/src/app/components/entity/instruments.ts), [workspace overview](apps/web/src/app/dashboard/WorkspaceOverview.tsx), [experiment overview](apps/web/src/app/renderers/experiment/ExperimentOverview.tsx) and [run overview](apps/web/src/app/renderers/run/RunOverview.tsx).
