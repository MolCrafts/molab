import { ui } from "@/lib/ui-tokens";
/** Size each result column from its contents and give the descriptive column the remaining space. */
export const resultTableLayout = {
  table: { width: "100%", tableLayout: "auto" },
  compact: { width: ui.ratio.fit, whiteSpace: "nowrap" },
  description: { width: "100%", maxWidth: 0 },
  numeric: { whiteSpace: "nowrap", textAlign: "right", fontVariantNumeric: "tabular-nums" },
  numericHeading: { flexDirection: "row-reverse" },
} as const;
