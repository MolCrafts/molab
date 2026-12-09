import type { BarChart, BarChartConfig } from "@molcrafts/molplot";
import { type JSX, useEffect, useMemo, useRef } from "react";
import { useUiTheme } from "@/lib/ui-theme";

interface MolplotBarChartProps {
  config: BarChartConfig;
  className?: string;
}

/** React wrapper around molplot's imperative ``BarChart``. */
export const MolplotBarChart = ({
  config: incoming,
  className,
}: MolplotBarChartProps): JSX.Element => {
  const mode = useUiTheme();
  const config = useMemo(() => ({ ...incoming, theme: mode }), [incoming, mode]);
  const containerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) {
      return;
    }
    let chartInstance: BarChart | null = null;
    let cancelled = false;
    void (async () => {
      const { BarChart } = await import("@molcrafts/molplot");
      if (cancelled) return;
      chartInstance = new BarChart(container, config);
    })();
    return () => {
      cancelled = true;
      chartInstance?.dispose();
    };
  }, [config]);

  return <div ref={containerRef} className={className} />;
};
