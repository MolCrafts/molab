/**
 * Status glyph ink, per theme (Foundations · Status, Foundations · Dark).
 * Concrete colours because canvas renderers cannot resolve CSS variables;
 * the DOM reads them as `--molabStatus*` through `statusColor`.
 */

export type StatusInkKey =
  | "running"
  | "queued"
  | "interrupted"
  | "failed"
  | "stopped"
  | "cancelled"
  | "succeeded"
  | "none"
  | "problem";

/**
 * Glyph colours per theme (Foundations and Foundations · Dark). Status hues
 * appear only in status glyphs and outcome bars, never on data series.
 */
export const STATUS_INK: Record<"light" | "dark", Record<StatusInkKey, string>> = {
  light: {
    running: "#0D7377",
    queued: "#616161",
    interrupted: "#BC4B09",
    failed: "#C50F1F",
    stopped: "#424242",
    cancelled: "#707070",
    succeeded: "#107C10",
    none: "#8A8A8A",
    problem: "#616161",
  },
  dark: {
    running: "#3DB0B5",
    queued: "#ADADAD",
    interrupted: "#E8825A",
    failed: "#DC626D",
    stopped: "#D6D6D6",
    cancelled: "#ADADAD",
    succeeded: "#54B054",
    none: "#8A8A8A",
    problem: "#ADADAD",
  },
};
