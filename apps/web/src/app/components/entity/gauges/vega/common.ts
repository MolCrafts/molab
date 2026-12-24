import { webLightTheme } from "@fluentui/react-components";
import { plot } from "@/lib/chart-tokens";
// ─────────────────────────────────────────────────────────────────────────────
// One interaction grammar for every overview chart, so a reader learns it once:
//  · hover — the mark (or the row it belongs to) stays full, the rest recede,
//    and a one-sentence tooltip names it;
//  · click — reports the mark's `key`; the page decides what it opens.
// Every row a chart reads carries `key` (identity) and `tip` (the sentence).
// Colours arrive resolved: Vega cannot paint `var(--status-*)`.
// ─────────────────────────────────────────────────────────────────────────────

import type { ChartGroupId } from "@/app/status/vocabulary";
import type { VegaLiteSpec } from "@/plugins/molplot";
import type { ChartTheme } from "@/plugins/molplot/MolplotSpecChart";

/** Fluent's `fontFamilyMonospace`, resolved: a canvas cannot read the CSS variable. */
const INSTRUMENT_MONO = webLightTheme.fontFamilyMonospace;

export interface OverviewPalette {
  status: Record<ChartGroupId, string>;
  accent: string;
  ink: string;
  muted: string;
  rule: string;
  ground: string;
  font: string;
}

export const paletteOf = (
  theme: ChartTheme,
  status: Record<ChartGroupId, string>,
): OverviewPalette => ({
  status,
  accent: theme.primary,
  ink: theme.foreground,
  muted: theme.mutedForeground,
  rule: theme.border,
  ground: theme.background,
  font: theme.font,
});

export const MONO = INSTRUMENT_MONO;

export const hoverParam = {
  name: "hover",
  select: { type: "point", on: "pointerover", clear: "pointerout", fields: ["key"] },
} as const;

/** The hovered mark stays full; with nothing hovered every mark rests at full ink. */
export const emphasis = {
  condition: { param: "hover", value: 1 },
  value: plot.emphasis.receded,
} as const;

export const tooltip = { field: "tip", type: "nominal", title: "tooltip" } as const;

export const baseConfig = (p: OverviewPalette) => ({
  font: p.font,
  background: "transparent",
  view: { stroke: "transparent" },
  axis: {
    labelFont: p.font,
    labelColor: p.muted,
    domainColor: p.rule,
    tickColor: p.rule,
    gridColor: p.rule,
    title: null,
  },
  mark: { cursor: "pointer" },
});

/** A clicked scenegraph item → the key of the row it draws, if it draws one. */
export const clickedKey = (item: unknown): string | null => {
  const datum = (item as { datum?: { key?: unknown } } | null | undefined)?.datum;
  return datum?.key == null ? null : String(datum.key);
};

/** Typed escape hatch: specs are authored as plain objects and checked by compiling them in tests. */
export const asSpec = (spec: object): VegaLiteSpec => spec as VegaLiteSpec;
