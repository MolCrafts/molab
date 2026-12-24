/**
 * Metric names as panel titles carry them: quantity and unit,
 * "eval F RMSE (meV/Å)". A key's separators become spaces; nothing else is
 * renamed.
 */

/** "eval/F_RMSE" → "eval F RMSE"; "E_RMSE_per_atom" → "E RMSE per atom". */
export const formatMetricName = (key: string): string =>
  key.split(/[/_]+/).filter(Boolean).join(" ");

/** A quantity with its unit: "eval F RMSE (meV/Å)"; no unit, the quantity alone. */
export const formatQuantity = (name: string, unit?: string | null): string =>
  unit ? `${name} (${unit})` : name;

/** Errors and losses read on a log axis by default: RMSE, MAE, loss. */
export const isLogByDefault = (key: string): boolean =>
  /(^|[^a-z])(rmse|mae|loss)([^a-z]|$)/i.test(key);
