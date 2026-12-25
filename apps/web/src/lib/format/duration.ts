/**
 * Durations: "< 1 s", "14 s", "2 m", "1 h 21 m", "3 h", "2 d 4 h".
 * Units s, m, h, d; at most two of them; never "min", never decimal hours.
 * A missing duration prints as nothing.
 */

const isNumber = (value: unknown): value is number =>
  typeof value === "number" && Number.isFinite(value);

const MINUTE = 60;
const HOUR = 3600;
const DAY = 86400;

/** Seconds as a person reads them. Negative or missing prints as "". */
export const formatDuration = (seconds: number | null | undefined): string => {
  if (!isNumber(seconds) || seconds < 0) return "";
  if (seconds < 1) return "< 1 s";
  const wholeSeconds = Math.round(seconds);
  if (wholeSeconds < MINUTE) return `${wholeSeconds} s`;
  const minutes = Math.round(seconds / MINUTE);
  if (minutes < 60) return `${minutes} m`;
  if (seconds < DAY - HOUR / 2) {
    const hours = Math.floor(minutes / 60);
    const rest = minutes % 60;
    return rest === 0 ? `${hours} h` : `${hours} h ${rest} m`;
  }
  const hoursTotal = Math.round(seconds / HOUR);
  const days = Math.floor(hoursTotal / 24);
  const rest = hoursTotal % 24;
  return rest === 0 ? `${days} d` : `${days} d ${rest} h`;
};

/** Milliseconds between two instants (epoch ms or ISO), as a duration; "" if either is missing. */
export const formatElapsed = (
  from: number | string | null | undefined,
  to: number | string | null | undefined,
): string => {
  const start = typeof from === "string" ? Date.parse(from) : from;
  const end = typeof to === "string" ? Date.parse(to) : to;
  if (!isNumber(start) || !isNumber(end)) return "";
  return formatDuration(Math.max(0, end - start) / 1000);
};

/** The total run time of a run's attempts, in seconds: the "Duration" of a run. */
export const attemptsSeconds = (
  attempts: readonly { startedAt?: string | null; finishedAt?: string | null }[],
  now = Date.now(),
): number | null => {
  let total = 0;
  let any = false;
  for (const attempt of attempts) {
    const start = attempt.startedAt ? Date.parse(attempt.startedAt) : Number.NaN;
    if (!Number.isFinite(start)) continue;
    const parsed = attempt.finishedAt ? Date.parse(attempt.finishedAt) : Number.NaN;
    const end = Number.isFinite(parsed) ? parsed : now;
    total += Math.max(0, end - start) / 1000;
    any = true;
  }
  return any ? total : null;
};
