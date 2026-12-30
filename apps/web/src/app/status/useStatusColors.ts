/**
 * Status colours resolved for the active theme, for renderers that cannot
 * read CSS variables (Vega canvases). Everything else uses `statusColor`.
 */

import { useMemo } from "react";
import { useUiTheme } from "@/lib/ui-theme";
import { type ChartGroupId, RUN_STATUSES, STATUS_INK } from "./vocabulary";

export function useStatusColors(): Record<ChartGroupId, string> {
  const mode = useUiTheme();
  return useMemo(
    () =>
      Object.fromEntries(RUN_STATUSES.map((id) => [id, STATUS_INK[mode][id]])) as Record<
        ChartGroupId,
        string
      >,
    [mode],
  );
}
