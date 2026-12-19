/** Per-series rescaling, for overlaying metrics whose units do not match. */
export type YNormalize = "none" | "first" | "minmax";

/**
 * Rescale one series so curves with different units share a y-axis.
 *
 * `first` divides by the first finite value, turning every curve into a factor
 * of where it started; `minmax` maps each onto [0, 1]. Both are per-series by
 * construction, so the y-axis is a ratio, and the label says so.
 */
export const normalizeSeries = (ys: readonly number[], mode: YNormalize): number[] => {
  if (mode === "none" || ys.length === 0) return [...ys];
  if (mode === "first") {
    const base = ys.find((y) => Number.isFinite(y) && y !== 0);
    return base === undefined ? [...ys] : ys.map((y) => y / base);
  }
  const finite = ys.filter((y) => Number.isFinite(y));
  const lo = Math.min(...finite);
  const hi = Math.max(...finite);
  const span = hi - lo;
  return span === 0 ? ys.map(() => 0) : ys.map((y) => (y - lo) / span);
};
