/**
 * Data colours for the active theme (Foundations · Colour). A chart takes
 * exactly one job: `ink` for a single series, `category(i)` for systems or
 * runs, `temperature(K)` with `dash(rank)` for a temperature series.
 */

import { useMemo } from "react";
import {
  CHART_CATEGORY_PALETTE,
  CHART_INK,
  categoryColor,
  rankDash,
  temperatureColor,
} from "./chart-tokens";
import { useUiTheme } from "./ui-theme";

export interface ChartColors {
  ink: string;
  categories: readonly string[];
  category: (index: number) => string;
  temperature: (kelvin: number) => string;
  dash: (rank: number) => readonly number[];
}

export function useChartColors(): ChartColors {
  const mode = useUiTheme();
  return useMemo(
    () => ({
      ink: CHART_INK[mode],
      categories: CHART_CATEGORY_PALETTE[mode],
      category: (index: number) => categoryColor(index, mode),
      temperature: (kelvin: number) => temperatureColor(kelvin, mode),
      dash: rankDash,
    }),
    [mode],
  );
}
