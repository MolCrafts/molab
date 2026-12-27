import { makeStyles, tokens } from "@fluentui/react-components";
import type { ReactNode } from "react";
import { ui } from "@/lib/ui-tokens";

const useStyles = makeStyles({
  grid: {
    display: "grid",
    // Keep empty tracks so a summary, a partial row and a full row align.
    gridTemplateColumns: `repeat(auto-fill, minmax(min(100%, ${ui.measure.tile}), 1fr))`,
    columnGap: tokens.spacingHorizontalXXL,
    rowGap: tokens.spacingVerticalXL,
    alignItems: "start",
    minWidth: 0,
  },
});

export function MetricGrid({ children }: { children: ReactNode }) {
  return <div className={useStyles().grid}>{children}</div>;
}
