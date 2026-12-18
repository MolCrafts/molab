/**
 * Numbers as molab prints them (Foundations · Numbers and names).
 *
 * - A step in a sentence is exact, grouped by thin spaces: "75 001".
 * - A step in a label, tree row, breadcrumb or axis tick is short: "500k", "2M".
 * - A measured value has three significant figures and always its unit: "132 meV/Å".
 * - A spread is the mean ± sd at the mean's precision: "132 ± 10 meV/Å".
 * - A missing value prints as nothing: never "—".
 */

/** U+2009, the digit-group separator of every exact number. */
export const THIN_SPACE = "\u2009";

const isNumber = (value: unknown): value is number =>
  typeof value === "number" && Number.isFinite(value);

/** Group the integer part of a plain decimal string in threes with thin spaces. */
const groupDigits = (text: string): string => {
  const negative = text.startsWith("-");
  const body = negative ? text.slice(1) : text;
  const [whole = "", fraction] = body.split(".");
  const grouped = whole.length > 3 ? whole.replace(/\B(?=(\d{3})+(?!\d))/g, THIN_SPACE) : whole;
  return `${negative ? "-" : ""}${grouped}${fraction === undefined ? "" : `.${fraction}`}`;
};

/** An integer in a sentence: "75 001", "500 000". Missing prints as "". */
export const formatInteger = (value: number | null | undefined): string =>
  isNumber(value) ? groupDigits(String(Math.round(value))) : "";

/** A step in a sentence: exact, thin-space grouped. */
export const formatStep = formatInteger;

const SHORT_UNITS = [
  { at: 1e9, suffix: "G" },
  { at: 1e6, suffix: "M" },
  { at: 1e3, suffix: "k" },
] as const;

/** Up to `digits` significant figures, trailing zeros dropped: 1.5, 75, 123. */
const trimmed = (value: number, digits = 3): string => String(Number(value.toPrecision(digits)));

/**
 * A step in a label or tick: "0", "100k", "500k", "1M", "2M", "1.5k".
 * Below 1000 the number stands alone.
 */
export const formatStepShort = (value: number | null | undefined): string => {
  if (!isNumber(value)) return "";
  const sign = value < 0 ? "-" : "";
  const abs = Math.abs(value);
  for (let index = 0; index < SHORT_UNITS.length; index += 1) {
    const { at, suffix } = SHORT_UNITS[index];
    if (abs < at) continue;
    const scaled = Number((abs / at).toPrecision(3));
    // 999 950 reads "1M", not "1000k".
    const larger = SHORT_UNITS[index - 1];
    if (scaled >= 1000 && larger) return `${sign}${trimmed(abs / larger.at)}${larger.suffix}`;
    return `${sign}${scaled}${suffix}`;
  }
  const whole = Math.round(abs);
  return whole >= 1000 ? `${sign}1k` : `${sign}${whole}`;
};

/** Decimal places that show `digits` significant figures of `value`. */
const decimalsFor = (value: number, digits: number): number => {
  if (value === 0) return digits - 1;
  const magnitude = Math.floor(Math.log10(Math.abs(Number(value.toPrecision(digits)))));
  return Math.max(0, digits - 1 - magnitude);
};

const withUnit = (text: string, unit?: string | null): string =>
  text && unit ? `${text} ${unit}` : text;

/**
 * A number to `digits` significant figures (default 3), grouped, no unit:
 * 132.4 → "132", 72.61 → "72.6", 0.00123 → "0.00123", 1234 → "1 230".
 * Very large or tiny magnitudes use an exponent: "1.23e-7".
 */
export const formatSignificant = (value: number | null | undefined, digits = 3): string => {
  if (!isNumber(value)) return "";
  if (value === 0) return "0";
  const abs = Math.abs(value);
  if (abs >= 1e9 || abs < 1e-4) {
    return value
      .toExponential(Math.max(0, digits - 1))
      .replace(/\.?0+e/, "e")
      .replace("e+", "e");
  }
  return groupDigits(
    Number(value.toPrecision(digits))
      .toFixed(decimalsFor(value, digits))
      .replace(/(\.\d*?)0+$/, "$1")
      .replace(/\.$/, ""),
  );
};

/** A measured value: three significant figures and its unit, "132 meV/Å". */
export const formatValue = (
  value: number | null | undefined,
  unit?: string | null,
  digits = 3,
): string => withUnit(formatSignificant(value, digits), unit);

/**
 * Mean ± spread at the mean's precision: (132.4, 10.2) → "132 ± 10 meV/Å",
 * (72.61, 1.234) → "72.6 ± 1.2". A missing spread prints the value alone.
 */
export const formatSpread = (
  mean: number | null | undefined,
  spread: number | null | undefined,
  unit?: string | null,
  digits = 3,
): string => {
  if (!isNumber(mean)) return "";
  if (!isNumber(spread)) return formatValue(mean, unit, digits);
  const abs = Math.abs(mean);
  if (abs >= 1e9 || (abs !== 0 && abs < 1e-4)) {
    return withUnit(`${formatSignificant(mean, digits)} ± ${formatSignificant(spread, 2)}`, unit);
  }
  const magnitude = Math.floor(Math.log10(Math.abs(Number(mean.toPrecision(digits))) || 1));
  const places = digits - 1 - magnitude;
  // 1234 ± 56 → "1 230 ± 60": a negative place rounds to tens, hundreds, …
  const fixed = (value: number) =>
    groupDigits(
      places >= 0
        ? value.toFixed(places)
        : String(Math.round(value / 10 ** -places) * 10 ** -places),
    );
  return withUnit(`${fixed(mean)} ± ${fixed(Math.abs(spread))}`, unit);
};

/** A share in percent with three significant figures: 0.439 → "43.9 %". */
export const formatPercent = (fraction: number | null | undefined): string =>
  isNumber(fraction) ? `${formatSignificant(fraction * 100)} %` : "";

/**
 * Any number a table or a parameter prints, without a unit: integers exact and
 * grouped ("500 000", "42"), others to three significant figures ("0.5", "1.5e-5").
 */
export const formatNumber = (value: number | null | undefined): string => {
  if (!isNumber(value)) return "";
  if (Number.isInteger(value) && Math.abs(value) < 1e15) return formatInteger(value);
  return formatSignificant(value);
};

/**
 * Keys whose numbers name something rather than measure it: a seed, a job, an
 * id, a port. Their digits print as written ("seed 1038999535"); grouping them
 * like a quantity ("1 038 999 535") reads as an amount and breaks copy-paste.
 */
const IDENTIFIER_KEY =
  /(^|[_.\-\s])(seed|seeds|rng|random_state|job|jobs|jobid|id|ids|pid|uid|gid|hash|rev|revision|commit|port|rank|node|slurm)$|_(id|ids)$/i;

export const isIdentifierKey = (key: string): boolean => IDENTIFIER_KEY.test(key.trim());

/** A parameter's number: as written when its key names an identifier, else `formatNumber`. */
export const formatKeyedNumber = (key: string, value: number | null | undefined): string => {
  if (!isNumber(value)) return "";
  return isIdentifierKey(key) ? String(value) : formatNumber(value);
};

/** `sha256:1a2b…9f0e`: enough of a digest to tell two apart. */
export const shortHash = (hash: string | null | undefined): string => {
  if (!hash) return "";
  const [scheme, digest] = hash.includes(":") ? hash.split(":", 2) : ["", hash];
  const body = digest ?? "";
  const short = body.length > 12 ? `${body.slice(0, 4)}…${body.slice(-4)}` : body;
  return scheme ? `${scheme}:${short}` : short;
};

const SIZE_UNITS = ["B", "kB", "MB", "GB", "TB"] as const;

/**
 * A file size in decimal units at three significant figures: 879 → "879 B",
 * 1547 → "1.55 kB", 62 265 → "62.3 kB", 622 820 → "623 kB". Missing prints as "".
 */
export const formatSize = (bytes: number | null | undefined): string => {
  if (!isNumber(bytes) || bytes < 0) return "";
  let value = bytes;
  let unit = 0;
  while (unit < SIZE_UNITS.length - 1 && Number(value.toPrecision(3)) >= 1000) {
    value /= 1000;
    unit += 1;
  }
  return `${unit === 0 ? Math.round(value) : trimmed(value)} ${SIZE_UNITS[unit]}`;
};
