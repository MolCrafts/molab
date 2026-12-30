/**
 * Scheduler job ids. A set of ids prints as one range: the first id, an en
 * dash, and the tail of the last id from its first differing digit, at least
 * two digits: 6835190 … 6835195 → "6835190–95".
 */

const EN_DASH = "\u2013";

/** Job ids from a parameter: a number, "6825293", "6825293-6825294", or a list. */
export const jobIdsOf = (value: unknown): string[] => {
  if (typeof value === "number" && Number.isFinite(value)) return [String(value)];
  if (typeof value === "string") {
    return value
      .split(/[\s,;-]+/)
      .map((part) => part.trim())
      .filter(Boolean);
  }
  if (Array.isArray(value)) return value.flatMap(jobIdsOf);
  return [];
};

/** "6835190–95", "6825293–94", "6835667–71"; one id prints alone; none prints "". */
export const formatJobRange = (ids: readonly (string | number)[]): string => {
  const list = ids.map(String).filter(Boolean);
  if (list.length === 0) return "";
  const numeric = list.every((id) => /^\d+$/.test(id));
  const ordered = numeric
    ? [...list].sort((a, b) => Number(a) - Number(b) || a.localeCompare(b))
    : list;
  const first = ordered[0] as string;
  const last = ordered[ordered.length - 1] as string;
  if (first === last) return first;
  if (first.length !== last.length) return `${first}${EN_DASH}${last}`;
  let at = 0;
  while (at < first.length && first[at] === last[at]) at += 1;
  const tail = last.slice(Math.min(at, Math.max(0, last.length - 2)));
  return `${first}${EN_DASH}${tail}`;
};
