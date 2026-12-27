/**
 * MolPlot's figure as one Vega-Lite document with its data inside: what Copy
 * spec copies and Export draws. Always the light palette: it leaves the app
 * for a paper or a notebook. Pure but for `figureSvg`, which draws it.
 */

import type { VegaLiteSpec } from "@molcrafts/ui-vega-lite";
import { asSpec, type OverviewPalette } from "@/app/components/entity/gauges/vega/common";
import { CHART_NEUTRAL, plot } from "@/lib/chart-tokens";
import type { PanelModel } from "./figure-model";
import { type MolplotStyle, panelLegend, panelRows } from "./panel-data";
import { panelOptions } from "./panel-options";
import { seriesSpec } from "./panel-spec";

const PANEL = plot.figure;

const PAPER = {
  ink: CHART_NEUTRAL.light,
  muted: CHART_NEUTRAL.light,
  rule: CHART_NEUTRAL.light,
  font: "sans-serif",
} as OverviewPalette;

/** One panel, its rows in the document and its lines named by a legend. */
const panelSpec = (panel: PanelModel, style: MolplotStyle, title: string) => {
  const rows = panelRows(panel, style);
  const {
    autosize: _autosize,
    padding: _padding,
    config: _config,
    ...spec
  } = seriesSpec(PAPER, { ...panelOptions(panel, style, rows), wide: true }) as unknown as Record<
    string,
    unknown
  >;
  const legend = panelLegend(panel, rows);
  // Line ids hold separators no XML file may contain; a line's place names it as well.
  const placeOf = new Map(panel.lines.map((line, index) => [line.id, index]));
  const key = {
    data: {
      values: legend.map(({ label }) => ({ label })),
    },
    mark: { type: "point", opacity: 0 },
    encoding: {
      stroke: {
        field: "label",
        type: "nominal",
        title: null,
        scale: {
          domain: legend.map((item) => item.label),
          range: legend.map((item) => item.color),
        },
        legend: {
          symbolType: "stroke",
          symbolOpacity: 1,
          values: legend.map((item) => item.label),
        },
      },
    },
  };
  return {
    ...spec,
    ...PANEL,
    title,
    data: { values: rows.map((row) => ({ ...row, key: `line ${placeOf.get(row.key)}` })) },
    layer: [...(spec.layer as object[]), ...(legend.length > 1 ? [key] : [])],
  };
};

export const figureDocument = (
  panels: readonly { panel: PanelModel; title: string }[],
  style: MolplotStyle,
): VegaLiteSpec =>
  asSpec({
    $schema: "https://vega.github.io/schema/vega-lite/v6.json",
    vconcat: panels.map(({ panel, title }) => panelSpec(panel, style, title)),
    config: {
      font: PAPER.font,
      axis: { title: null },
      view: { stroke: null },
      title: { anchor: "start" },
    },
  });

/** The document drawn, as SVG text. Vega loads only when a figure is exported. */
export const figureSvg = async (document: VegaLiteSpec): Promise<string> => {
  const [{ compileVegaLite }, vega] = await Promise.all([
    import("@molcrafts/ui-vega-lite"),
    import("vega"),
  ]);
  const view = new vega.View(vega.parse(await compileVegaLite(document)), { renderer: "none" });
  try {
    return await view.toSVG();
  } finally {
    view.finalize();
  }
};
