// ─────────────────────────────────────────────────────────────────────────────
// The one viewer every overview chart renders through. It owns the palette
// (resolved once from the theme), the dataset hand-off, and translating the
// chart's `pick` / `brush` signals into plain callbacks.
// ─────────────────────────────────────────────────────────────────────────────

import { VegaLiteView } from "@molcrafts/ui-vega-lite";
import { type JSX, useCallback, useMemo, useRef } from "react";
import { METRIC_ASPECT_RATIO } from "@/lib/chart-tokens";
import type { VegaLiteSpec } from "@/plugins/molplot";
import { CANVAS_ROWS } from "@/plugins/molplot/decimate";
import type { ChartData, ChartTheme } from "@/plugins/molplot/MolplotSpecChart";

import { useStatusColors } from "../../InstrumentChart";
import { brushedWindow, clickedKey, type OverviewPalette, paletteOf } from "./common";

interface OverviewChartProps {
  label: string;
  /** Builds the spec from the resolved palette. Keep it stable: a new spec re-mounts the view. */
  spec: (palette: OverviewPalette) => VegaLiteSpec;
  /** Structural inputs of `spec` (sizes, axis domain); data changes go through `data`. */
  specKey: string;
  data: ChartData;
  height?: number;
  aspectRatio?: number;
  width?: number;
  onPick?: (key: string) => void;
  /** Field the brush is on; `onBrush` receives [from, to] ms, or null when cleared. */
  brushField?: string;
  onBrush?: (window: [number, number] | null) => void;
  className?: string;
}

/** Rows across the chart's named datasets. */
const rowCount = (data: ChartData): number =>
  Object.values(data ?? {}).reduce(
    (sum, value) => sum + (Array.isArray(value) ? value.length : 0),
    0,
  );

export const MetricPlot = (props: Omit<OverviewChartProps, "height" | "width" | "aspectRatio">) => (
  <OverviewChart {...props} aspectRatio={METRIC_ASPECT_RATIO} />
);

export const OverviewChart = ({ specKey, ...plot }: OverviewChartProps): JSX.Element => (
  <OverviewPlot key={specKey} {...plot} />
);

const OverviewPlot = ({
  label,
  spec,
  data,
  height,
  aspectRatio,
  width,
  onPick,
  brushField,
  onBrush,
  className,
}: Omit<OverviewChartProps, "specKey">) => {
  const status = useStatusColors();
  const build = useRef(spec);
  build.current = spec;
  // The spec follows the palette and the structural key, never a fresh closure.

  const themed = useMemo(
    () => (theme: ChartTheme) => build.current(paletteOf(theme, status)),
    [status],
  );
  const handlers = useRef({ onPick, onBrush, brushField });
  handlers.current = { onPick, onBrush, brushField };
  const handleBrush = useCallback((value: unknown) => {
    const { brushField, onBrush } = handlers.current;
    if (brushField) onBrush?.(brushedWindow(value, brushField));
  }, []);
  const onDatum = useCallback((datum: Record<string, unknown>) => {
    const key = clickedKey({ datum });
    if (key) handlers.current.onPick?.(key);
  }, []);

  // Many marks draw to a canvas: an SVG node per point froze the page at 60 000.
  const renderer = rowCount(data) > CANVAS_ROWS ? "canvas" : "svg";
  return (
    <VegaLiteView
      key={renderer}
      renderer={renderer}
      labelHidden
      spec={themed}
      data={data}
      label={label}
      aspectRatio={aspectRatio}
      height={height}
      width={width}
      signalNames={onBrush ? ["brush"] : undefined}
      onSignalChange={(_, value) => handleBrush(value)}
      onReady={(view) => {
        if (onPick)
          view.addEventListener("click", (_, item) => {
            if (item?.datum) onDatum(item.datum);
          });
      }}
      className={className}
    />
  );
};
