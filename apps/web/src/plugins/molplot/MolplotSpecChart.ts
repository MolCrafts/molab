import type { ChartTheme as FluentChartTheme } from "@molcrafts/ui-vega";

export type { ChartData } from "@molcrafts/ui-vega";
export type ChartTheme = Pick<
  FluentChartTheme,
  "foreground" | "mutedForeground" | "background" | "border" | "primary" | "font"
>;
