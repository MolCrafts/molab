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

/** `<counted>_per_s` with an optional `_per_<each>`: a rate, "steps_per_s_per_seed". */
const RATE = /^([a-z]+)_per_s(?:_per_([a-z]+))?$/i;

/**
 * A metric key as a panel title. A rate names what it measures and leaves
 * the "per" to its unit: `speed/steps_per_s_per_seed` in steps/s reads
 * "train speed (steps/s per seed)" (a monitor's `speed/…` group is its
 * training's speed). Anything else is the key's name with its unit,
 * "eval F RMSE (meV/Å)".
 */
export const formatMetricTitle = (key: string, unit?: string | null): string => {
  const parts = key.split("/").filter(Boolean);
  const rate = RATE.exec(parts[parts.length - 1] ?? "");
  if (!rate) return formatQuantity(formatMetricName(key), unit);
  const group = formatMetricName(parts.slice(0, -1).join("/"));
  const name = group === "speed" ? "train speed" : group ? `${group} speed` : "speed";
  const base = unit || `${rate[1]}/s`;
  return formatQuantity(name, rate[2] ? `${base} per ${rate[2]}` : base);
};

/** Errors and losses read on a log axis by default: RMSE, MAE, loss. */
export const isLogByDefault = (key: string): boolean =>
  /(^|[^a-z])(rmse|mae|loss)([^a-z]|$)/i.test(key);
