import { plot } from "../../lib/chart-tokens.ts";
/**
 * Status glyphs that Fluent System Icons does not ship. Everything else in
 * the vocabulary is a Fluent icon.
 */

import { createFluentIcon, type FluentIcon } from "@fluentui/react-icons";

/**
 * Running: a faint ring with a quarter arc (Foundations · Status), drawn
 * still. A spinner in every row of a list would be motion without news.
 */
export const RunningRing16: FluentIcon = createFluentIcon(
  "RunningRing16",
  "16",
  [
    [
      "circle",
      {
        cx: "8",
        cy: "8",
        r: "5.75",
        fill: "none",
        stroke: "currentColor",
        strokeWidth: String(plot.line.regular),
        opacity: String(plot.emphasis.faded),
      },
    ],
    [
      "path",
      {
        d: "M8 2.25A5.75 5.75 0 0 1 13.75 8",
        fill: "none",
        stroke: "currentColor",
        strokeWidth: String(plot.line.regular),
        strokeLinecap: "round",
      },
    ],
  ],
  { color: true },
);
