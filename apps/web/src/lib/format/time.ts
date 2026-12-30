/**
 * Instants. Lists say how long ago ("16 h ago", "1 d ago"); detail views say
 * when, in local time without the year ("17 Dec 14:10"). Missing prints as "".
 */

type Instant = string | number | Date | null | undefined;

/** An instant as epoch ms, or null when absent or unparseable. */
export const parseInstant = (value: Instant): number | null => {
  if (value === null || value === undefined || value === "") return null;
  const ms =
    value instanceof Date ? value.getTime() : typeof value === "number" ? value : Date.parse(value);
  return Number.isFinite(ms) ? ms : null;
};

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const pad2 = (n: number): string => String(n).padStart(2, "0");

/** Local "17 Dec 14:10": day, month, 24 h clock, no year. */
export const formatDateTime = (value: Instant): string => {
  const ms = parseInstant(value);
  if (ms === null) return typeof value === "string" ? value : "";
  const d = new Date(ms);
  return `${d.getDate()} ${MONTHS[d.getMonth()]} ${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
};

/** Local "17 Dec": the day alone. */
export const formatDate = (value: Instant): string => {
  const ms = parseInstant(value);
  if (ms === null) return "";
  const d = new Date(ms);
  return `${d.getDate()} ${MONTHS[d.getMonth()]}`;
};

/** Local "14:10": the clock alone. */
export const formatClock = (value: Instant): string => {
  const ms = parseInstant(value);
  if (ms === null) return "";
  const d = new Date(ms);
  return `${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
};

/**
 * How long ago, for lists: "just now", "5 m ago", "16 h ago", "1 d ago".
 * Whole units, floored, so "1 d ago" means at least a day.
 */
export const formatRelative = (value: Instant, now: number = Date.now()): string => {
  const ms = parseInstant(value);
  if (ms === null) return typeof value === "string" ? value : "";
  const seconds = Math.max(0, (now - ms) / 1000);
  if (seconds < 60) return "just now";
  if (seconds < 3600) return `${Math.floor(seconds / 60)} m ago`;
  if (seconds < 86400) return `${Math.floor(seconds / 3600)} h ago`;
  return `${Math.floor(seconds / 86400)} d ago`;
};
