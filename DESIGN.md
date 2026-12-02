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
  dark-colorNeutralStroke1: "#666666"
  dark-colorNeutralStroke2: "#525252"
  dark-colorStrokeFocus2: "#ffffff"
  dark-colorStatusSuccessForeground1: "#54b054"
  dark-colorStatusDangerForeground1: "#dc626d"
  dark-colorStatusWarningForeground1: "#faa06b"
typography:
  caption:
    fontFamily: "'Segoe UI', 'Segoe UI Web (West European)', -apple-system, BlinkMacSystemFont, Roboto, 'Helvetica Neue', sans-serif"
    fontSize: "10px"
    lineHeight: "14px"
  label:
    fontFamily: "'Segoe UI', 'Segoe UI Web (West European)', -apple-system, BlinkMacSystemFont, Roboto, 'Helvetica Neue', sans-serif"
    fontSize: "12px"
    lineHeight: "16px"
  body:
    fontFamily: "'Segoe UI', 'Segoe UI Web (West European)', -apple-system, BlinkMacSystemFont, Roboto, 'Helvetica Neue', sans-serif"
    fontSize: "14px"
    lineHeight: "20px"
  subtitle:
    fontFamily: "'Segoe UI', 'Segoe UI Web (West European)', -apple-system, BlinkMacSystemFont, Roboto, 'Helvetica Neue', sans-serif"
    fontSize: "16px"
    lineHeight: "22px"
  heading:
    fontFamily: "'Segoe UI', 'Segoe UI Web (West European)', -apple-system, BlinkMacSystemFont, Roboto, 'Helvetica Neue', sans-serif"
    fontSize: "20px"
    lineHeight: "28px"
  title:
    fontFamily: "'Segoe UI', 'Segoe UI Web (West European)', -apple-system, BlinkMacSystemFont, Roboto, 'Helvetica Neue', sans-serif"
    fontSize: "24px"
    lineHeight: "32px"
  mono:
    fontFamily: "Consolas, 'Courier New', Courier, monospace"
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

The frontmatter lists resolved theme values at Compact size. Components read the corresponding Fluent tokens. For example, the light brand button background and brand text are both `#0d7377`. In dark mode those roles resolve to different steps, `#0b696d` for the background and `#5cbab9` for the text. The editor uses `colorNeutralBackground1`, the status strip uses `colorNeutralBackground2`, and quiet separators use `colorNeutralStroke2`.

## Typography

The base font stack starts with Segoe UI. Identifiers, code and other fixed-width readouts use the monospace stack beginning with Consolas. At Compact size, `fontSizeBase300` and `lineHeightBase300` give 14 px body text on a 20 px line. Dense labels commonly use Base200 at 12/16 px. Readouts that need aligned digits use tabular numerals. Overview instrument axes have their own monospace stack beginning with JetBrains Mono.

Appearance offers Compact (100%), Default (112.5%), Large (125%), Larger (137.5%) and Largest (150%). The provider scales the font-size and line-height tokens across the Base and Hero ramps. Spacing, radii and strokes retain their theme values.

## Layout

On desktop the shell separates explorer and editor with resizable panels. The editor tab strip selects open destinations. The palette finds entities in the workspace catalog; breadcrumbs and entity links use the same project, experiment and run URL builders. Within an entity, a Fluent `TabList` selects views. The strip scrolls the active tab into view and offers an overflow menu for clipped views. Visited panels keep their local state through React `Activity` when switching tabs. Narrow workbench headers place the title and navigation above the page actions.

Feature styles use Griffel and Fluent horizontal and vertical spacing tokens. The spacing scale includes intermediate 6, 10 and 20 px steps. Panes that contain a scrolling table, document or graph can shrink within the shell.

Overview content starts 24 px inside the editor with 20 px of space above it. At desktop widths the content measure is at most 1120 px. At wide widths the project summary and instruments occupy up to 640 px beside a chart column up to 768 px. The knowledge reading column measures up to 720 px.

## Shapes and elevation

Neutral surfaces and hairline separators give the shell its flat appearance. The Fluent theme supplies corner radii and overlay shadows. For example, a standard rounded button uses the medium radius (4 px); the overview gauge strip uses straight horizontal dividing strokes.

## Components and keyboard focus

- Use Fluent `Button` or `ToolbarButton` for actions. A primary text button identifies the commit action in a dialog. Icon-only actions have accessible names; tooltips can explain them without consuming toolbar space.
- Put form controls inside a Fluent `Field` with their label and, when needed, help or validation. Appearance uses two labeled dropdowns. The Smoothing slider uses a continuous rail and native hundredth steps. The significant-digits slider marks its eight choices.
- Represent run states with `StatusBadge`. Its visible word, optional icon and badge color come from the domain vocabulary. The same vocabulary groups states in charts. Examples include **Running**, **Not started** and **Reused**. The charts use brand ink for running work, success ink for successful work, danger ink for failure and warning ink for interruption.
- Keyboard focus needs its own visible treatment. Selectable runs-table rows draw one bottom separator at rest and a 2 px `colorStrokeFocus2` outline on `:focus-visible`. The focus stroke resolves to black in light mode and white in dark mode. A destructive confirmation uses an alert dialog with named Cancel and confirm buttons, and the dialog returns focus to its invoker.

## Scientific overviews

The workspace overview places a verdict above its gauges. The success dial shows the share of finished runs that succeeded. Before any run finishes, its center shows the number in flight. The unit meter draws a mark per run up to its display capacity and labels the remainder with a count. Queued marks have an outline. The duration range spans fastest to slowest with a box for the middle half and a median rule.

Brushing the activity chart selects a time window. Selecting a backend narrows the page to its attempts. The outcome-by-project chart opens a project preview. A filter strip shows the scope and offers a clear action. Partial inventories are identified in the verdict.

The experiment overview can break outcomes down by task or a varying parameter. When sweep results are available it plots the metric across that parameter.

The run overview answers different questions. It shows the attempt verdict, a task clock aligned with the task list, and sections for available outputs and related work. Overview charts render through the Vega-Lite integration, which takes interface colors from the active theme and status colors from MolAb’s vocabulary. The molecular viewer and chart plugins retain their own scientific representations.

## Implementation sources

- [Web provider](apps/web/src/index.tsx), [brand ramp](apps/web/src/lib/brand.ts), [theme selection](apps/web/src/lib/ui-theme.ts), [text scaling](apps/web/src/lib/ui-scale.ts) and [Appearance](apps/web/src/app/settings/AppearancePanel.tsx).
- [Shell](apps/web/src/app/layout/AppShell.tsx), [narrow header](apps/web/src/app/shell/MobileChrome.tsx), [editor tabs](apps/web/src/app/shell/EditorTabStrip.tsx), [entity tabs](apps/web/src/app/components/entity/EntityTabs.tsx) and [status strip](apps/web/src/components/workbench/WorkbenchStatusStrip.tsx).
- [Entity URLs](apps/web/src/app/entities/paths.ts), [breadcrumbs](apps/web/src/app/entities/breadcrumbTrail.ts) and [palette catalog](apps/web/src/app/entities/catalog.ts).
- [Runs table](apps/web/src/app/runs/WorkspaceRunsTable.tsx), [confirmation](apps/web/src/components/ConfirmDialog.tsx), [status vocabulary](apps/web/src/app/status/vocabulary.ts), [status badge](apps/web/src/components/workbench/StatusBadge.tsx) and [chart controls](apps/web/src/plugins/molplot/MolplotStyle.tsx).
- [Overview layout](apps/web/src/app/components/entity/gauges/OverviewLayout.tsx), [instrument strip](apps/web/src/app/components/entity/gauges/InstrumentStrip.tsx), [chart renderer](apps/web/src/app/components/entity/gauges/vega/OverviewChart.tsx), [instrument typography](apps/web/src/app/components/entity/instruments.ts), [workspace overview](apps/web/src/app/dashboard/WorkspaceOverview.tsx), [experiment overview](apps/web/src/app/renderers/experiment/ExperimentOverview.tsx) and [run overview](apps/web/src/app/renderers/run/RunOverview.tsx).
