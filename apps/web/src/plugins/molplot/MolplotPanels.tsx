/** MolPlot's charts: a panel of series, and a run's own Vega-Lite figure. */

import { makeStyles } from "@fluentui/react-components";
import { useAttemptText } from "@molcrafts/molab-plugin";
import { ErrorBar } from "@molcrafts/ui/react-error";
import { type JSX, useContext, useMemo } from "react";
import { OverviewChart } from "@/app/components/entity/gauges/vega/OverviewChart";
import { Muted } from "@/app/components/entity/view";
import { CompactRun } from "@/components/run/RunOutputView";
import { dataColorFor } from "@/lib/chart-tokens";
import { formatQuantity } from "@/lib/format";
import { useUiTheme } from "@/lib/ui-theme";
import { ChartCard } from "./ChartCard";
import { ChartLegend } from "./ChartLegend";
import { molplotDisplayName } from "./display-name";
import type { PanelModel } from "./figure-model";
import { type MolplotStyle, panelLegend, panelNote, panelRows, panelValue } from "./panel-data";
import { figureSpec, figureTitle, parseFigure } from "./panel-spec";
import { SeriesChart } from "./SeriesChart";

const useStyles = makeStyles({
  composition: { "& svg.marks": { width: "100%", height: "auto", display: "block" } },
});

const NO_DATA = {};

/** A panel's title: quantity and unit, "F_RMSE (meV/Å)". */
export const panelTitleOf = (panel: PanelModel): string => formatQuantity(panel.title, panel.unit);

export const SeriesPanel = ({
  panel,
  style,
}: {
  panel: PanelModel;
  style: MolplotStyle;
}): JSX.Element => {
  const mode = useUiTheme();
  const legend = useMemo(
    () =>
      panelLegend(panel, panelRows(panel, style)).map((entry) => ({
        ...entry,
        color: dataColorFor(entry.color, mode),
      })),
    [panel, style, mode],
  );
  const title = panelTitleOf(panel);
  const note = panelNote(style, panel);
  return (
    <ChartCard
      full
      title={title}
      value={panel.lines.length === 1 ? panelValue(panel, style) : undefined}
      legend={
        <>
          {note ? <Muted>{note}</Muted> : null}
          <ChartLegend placement="inline" series={legend} />
        </>
      }
      chart={(height, wide) => (
        <SeriesChart label={title} panel={panel} style={style} height={height} wide={wide} />
      )}
    />
  );
};

const readFigure = (
  text: string | undefined,
): { authored: Record<string, unknown> | null; error: string | null } => {
  if (text === undefined) return { authored: null, error: null };
  try {
    return { authored: parseFigure(text), error: null };
  } catch (error) {
    return { authored: null, error: error instanceof Error ? error.message : String(error) };
  }
};

/** A run's own Vega-Lite figure, in its file's colour. */
export const FigurePanel = ({
  path,
  color,
  full = false,
}: {
  path: string;
  color: string;
  full?: boolean;
}): JSX.Element => {
  const styles = useStyles();
  const mode = useUiTheme();
  const stacked = useContext(CompactRun);
  const read = useAttemptText(path);
  const { authored, error } = useMemo(() => readFigure(read.data), [read.data]);
  const title = (authored && figureTitle(authored)) ?? molplotDisplayName(path);
  const failure = read.error ?? error;
  const ink = dataColorFor(color, mode);
  const composed = Boolean(authored?.hconcat || authored?.vconcat || authored?.concat);
  return (
    <ChartCard
      full={full}
      title={title}
      chart={(height) =>
        authored ? (
          <OverviewChart
            className={composed ? styles.composition : undefined}
            label={title}
            spec={(palette) => figureSpec(palette, authored, ink, stacked)}
            specKey={JSON.stringify([authored, ink, stacked, height])}
            data={NO_DATA}
            height={composed ? undefined : height}
          />
        ) : failure ? (
          <ErrorBar sentence="Could not read the figure." detail={failure} />
        ) : (
          <Muted>Reading the figure…</Muted>
        )
      }
    />
  );
};
