/**
 * The formatter's rules as Vega expressions, for axis labels and tooltips drawn
 * inside a chart (Vega cannot call TypeScript). Keep in step with numbers.ts
 * and duration.ts.
 */

/** A step tick: "0", "100k", "500k", "2M" (each tick alone, no shared prefix). */
export const STEP_TICK_EXPR = "format(datum.value, '~s')";

/** A value tick to three significant figures: "100", "200", "0.5", "1.5k". */
export const VALUE_TICK_EXPR =
  "abs(datum.value) >= 10000 ? format(datum.value, '.3~s') : format(datum.value, '.3~g')";

/** Seconds as a duration, in a Vega expression: "14 s", "2 m", "1 h 21 m", "2 d 4 h". */
export const durationExpr = (value: string): string =>
  `${value} < 1 ? '< 1 s' : ` +
  `${value} < 59.5 ? format(${value}, '.0f') + ' s' : ` +
  `${value} < 3570 ? format(${value} / 60, '.0f') + ' m' : ` +
  `${value} < 84600 ? floor(round(${value} / 60) / 60) + ' h' + (round(${value} / 60) % 60 > 0 ? ' ' + (round(${value} / 60) % 60) + ' m' : '') : ` +
  `floor(round(${value} / 3600) / 24) + ' d' + (round(${value} / 3600) % 24 > 0 ? ' ' + (round(${value} / 3600) % 24) + ' h' : '')`;
