/**
 * Display formatting for one-shot scalar metric values.
 *
 * ``auto`` is the app's one value format (`@/lib/format`): significant
 * figures, thin-space groups, an exponent only at extreme magnitudes.
 * ``scientific`` always uses exponential form.
 * ``decimal`` uses ``toPrecision`` so the digit count is significant
 * figures, not a fixed decimal place.
 */

import { formatSignificant } from "@/lib/format";

export type ScalarNotation = "auto" | "scientific" | "decimal";

export interface ScalarFormat {
  notation: ScalarNotation;
  /** Significant digits, 1–8. */
  significantDigits: number;
}

export const DEFAULT_SCALAR_FORMAT: ScalarFormat = {
  notation: "auto",
  significantDigits: 3,
};

const clampDigits = (digits: number): number => Math.min(8, Math.max(1, Math.round(digits)));

export const formatScalar = (
  value: number,
  format: ScalarFormat = DEFAULT_SCALAR_FORMAT,
): string => {
  if (!Number.isFinite(value)) return String(value);
  const digits = clampDigits(format.significantDigits);
  const expDigits = Math.max(0, digits - 1);
  if (format.notation === "scientific") {
    return value.toExponential(expDigits);
  }
  if (format.notation === "decimal") {
    return value.toPrecision(digits);
  }
  return formatSignificant(value, digits);
};
