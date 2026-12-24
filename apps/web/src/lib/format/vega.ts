/**
 * The formatter's rules as Vega expressions, for axis labels and tooltips drawn
 * inside a chart (Vega cannot call TypeScript). Keep in step with numbers.ts
 * and duration.ts.
 */

/** A value tick to three significant figures: "100", "200", "0.5", "1.5k". */
export const VALUE_TICK_EXPR =
  "abs(datum.value) >= 10000 ? format(datum.value, '.3~s') : format(datum.value, '.3~g')";
