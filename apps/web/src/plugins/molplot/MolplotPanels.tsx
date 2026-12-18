/** Run figure panels show named series, units, the latest value and an enlarged plot. */

import {
  Button,
  Dialog,
  DialogBody,
  DialogContent,
  DialogSurface,
  DialogTitle,
  makeStyles,
  Tooltip,
  tokens,
} from "@fluentui/react-components";
import { FullScreenMaximizeRegular } from "@fluentui/react-icons";
import { useAttemptText } from "@molcrafts/molab-plugin";
import { ErrorBar } from "@molcrafts/ui/react-error";
import { type JSX, type ReactNode, useContext, useMemo, useState } from "react";
import { OverviewChart } from "@/app/components/entity/gauges/vega/OverviewChart";
import { CompactRun } from "@/components/run/RunOutputView";
import { dataColorFor } from "@/lib/chart-tokens";
import { formatMetricTitle } from "@/lib/format";
import { useUiTheme } from "@/lib/ui-theme";
import { yRange } from "./axis-range";
import { ChartLegend } from "./ChartLegend";
import { decimateRows } from "./decimate";
import { molplotDisplayName } from "./display-name";
import type { PanelModel } from "./figure-model";
import {
  axisLabelExpr,
  logAxis,
  type MolplotStyle,
  panelLegend,
  panelNote,
  panelRows,
  panelValue,
  showsRaw,
} from "./panel-data";
import {
  figureSpec,
  figureTitle,
  PANEL_HEIGHT,
  PANEL_HEIGHT_WIDE,
  parseFigure,
  seriesSpec,
} from "./panel-spec";

const useLayoutStyles = makeStyles({
  /** The plot's own box: the legend overlays its top-right corner. */
  plot: { position: "relative" },
  composition: {
    "& svg.marks": { width: "100%", height: "auto", display: "block" },
  },
  dialogSurface: {
    display: "flex",
    width: "min(90vw, 64rem)",
    maxWidth: "none",
    flexDirection: "column",
    gap: tokens.spacingHorizontalM,
    padding: tokens.spacingHorizontalL,
    "@media (width >= 40rem)": {
      maxWidth: "none",
    },
  },
  dialogTitle: {
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
    fontSize: tokens.fontSizeBase400,
    lineHeight: tokens.lineHeightBase400,
  },
  caption: {
    paddingBlock: tokens.spacingVerticalXXL,
    textAlign: "center",
    fontSize: tokens.fontSizeBase200,
    lineHeight: tokens.lineHeightBase200,
    color: tokens.colorNeutralForeground2,
  },
});

const NO_DATA = {};

/** A panel's chart again, larger, in a dialog. */
const Enlarged = ({
  title,
  open,
  onOpenChange,
  children,
}: {
  title: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  children: ReactNode;
}): JSX.Element => {
  const layoutStyles = useLayoutStyles();
  return (
    <Dialog open={open} onOpenChange={(_, data) => onOpenChange(data.open)}>
      <DialogSurface className={layoutStyles.dialogSurface}>
        <DialogBody>
          <DialogTitle className={layoutStyles.dialogTitle}>{title}</DialogTitle>
          <DialogContent>{open ? children : null}</DialogContent>
        </DialogBody>
      </DialogSurface>
    </Dialog>
  );
};

export const SeriesChart = ({
  panel,
  style,
  height,
}: {
  panel: PanelModel;
  style: MolplotStyle;
  height: number;
}): JSX.Element => {
  const styles = useLayoutStyles();
  const mode = useUiTheme();
  // Palette colours arrive in their light form; the theme picks each job's counterpart.
  const rows = useMemo(
    () =>
      decimateRows(panelRows(panel, style)).map((row) => ({
        ...row,
        color: dataColorFor(row.color, mode),
      })),
    [panel, style, mode],
  );
  const data = useMemo(() => ({ rows }), [rows]);
  const legend = useMemo(
    () =>
      panelLegend(panel, rows).map((entry) => ({
        ...entry,
        color: dataColorFor(entry.color, mode),
      })),
    [panel, rows, mode],
  );
  const log = logAxis(style, panel);
  // The range follows lines and dots; bands and a warm-up spike clip at the edge.
  const range = useMemo(() => yRange(rows, log), [rows, log]);
  const options = {
    height,
    time: style.x === "time",
    log,
    yLabels: axisLabelExpr(style),
    raw: showsRaw(style),
    ...(range ? { yDomain: range.domain } : {}),
    ...(range?.ticks ? { yValues: range.ticks } : {}),
  };
  return (
    <div className={styles.plot}>
      <OverviewChart
        label={panelTitleOf(panel)}
        spec={(palette) => seriesSpec(palette, options)}
        specKey={JSON.stringify(options)}
        data={data}
        height={height}
      />
      {/* Inside the plot, top-right; one entry is kept when it names a mark (± sd). */}
      <ChartLegend
        series={legend}
        minEntries={legend.some((entry) => entry.mark !== "line") ? 1 : 2}
      />
    </div>
  );
};

/** A panel's title: quantity and unit, "eval F RMSE (meV/Å)". */
export const panelTitleOf = (panel: PanelModel): string =>
  formatMetricTitle(panel.title, panel.unit);

export const SeriesPanel = ({
  panel,
  style,
  wide,
}: {
  panel: PanelModel;
  style: MolplotStyle;
  /** Alone in the figure: full width and taller. */
  wide: boolean;
}): JSX.Element => {
  const [enlarged, setEnlarged] = useState(false);
  return (
    <FigurePanelFrame
      title={panelTitleOf(panel)}
      note={panelNote(style, panel)}
      value={panelValue(panel, style)}
      onEnlarge={() => setEnlarged(true)}
    >
      <SeriesChart panel={panel} style={style} height={wide ? PANEL_HEIGHT_WIDE : PANEL_HEIGHT} />
      <Enlarged title={panelTitleOf(panel)} open={enlarged} onOpenChange={setEnlarged}>
        <SeriesChart panel={panel} style={style} height={PANEL_HEIGHT_WIDE + PANEL_HEIGHT} />
      </Enlarged>
    </FigurePanelFrame>
  );
};

const FigureChart = ({
  label,
  authored,
  color,
  height,
}: {
  label: string;
  authored: Record<string, unknown>;
  color: string;
  height: number;
}): JSX.Element => {
  const styles = useLayoutStyles();
  const stacked = useContext(CompactRun);
  const composed = Boolean(authored.hconcat || authored.vconcat || authored.concat);
  return (
    <OverviewChart
      className={composed ? styles.composition : undefined}
      label={label}
      spec={(palette) => figureSpec(palette, authored, color, height, stacked)}
      specKey={JSON.stringify([authored, color, height, stacked])}
      data={NO_DATA}
      height={height}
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

/** A run's own Vega-Lite figure, as a panel in its file's colour. */
export const FigurePanel = ({
  path,
  color,
  wide,
}: {
  path: string;
  color: string;
  wide: boolean;
}): JSX.Element => {
  const layoutStyles = useLayoutStyles();

  const [enlarged, setEnlarged] = useState(false);
  const read = useAttemptText(path);
  const { authored, error } = useMemo(() => readFigure(read.data), [read.data]);
  const title = (authored && figureTitle(authored)) ?? molplotDisplayName(path);
  const height = wide ? PANEL_HEIGHT_WIDE : PANEL_HEIGHT;
  const failure = read.error ?? error;
  return (
    <FigurePanelFrame title={title} note="figure" onEnlarge={() => setEnlarged(true)}>
      {authored ? (
        <FigureChart label={title} authored={authored} color={color} height={height} />
      ) : failure ? (
        <ErrorBar sentence="Could not read the figure." detail={failure} />
      ) : (
        <p className={layoutStyles.caption}>Reading the figure…</p>
      )}
      {authored ? (
        <Enlarged title={title} open={enlarged} onOpenChange={setEnlarged}>
          <FigureChart
            label={title}
            authored={authored}
            color={color}
            height={PANEL_HEIGHT_WIDE + PANEL_HEIGHT}
          />
        </Enlarged>
      ) : null}
    </FigurePanelFrame>
  );
};

function FigurePanelFrame({
  title,
  value,
  note,
  onEnlarge,
  children,
}: {
  title: string;
  value?: string;
  note?: string;
  onEnlarge?: () => void;
  children: React.ReactNode;
}) {
  return (
    <section aria-label={title}>
      <header>
        <strong>{title}</strong> {value} {note}{" "}
        {onEnlarge && (
          <Tooltip content={`Enlarge ${title}`} relationship="label">
            <Button
              appearance="subtle"
              aria-label={`Enlarge ${title}`}
              icon={<FullScreenMaximizeRegular />}
              onClick={onEnlarge}
            />
          </Tooltip>
        )}
      </header>
      {children}
    </section>
  );
}
