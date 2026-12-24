import { formatClock } from "@/lib/format";

export interface LogLine {
  /** Its place among the lines read; stable while the log only grows. */
  number: number;
  /** "03:32" where the line starts with an instant, else "". */
  clock: string;
  text: string;
}

const STAMPED = /^(\d{4}-\d{2}-\d{2}T\S+)\s+(.*)$/;

/** The last `count` lines that say something, a leading instant split off as a clock. */
export const logTail = (text: string, count: number): LogLine[] =>
  text
    .split("\n")
    .map((line, number) => ({ number, line: line.trimEnd() }))
    .filter(({ line }) => line !== "")
    .slice(-count)
    .map(({ number, line }) => {
      const [, at, rest] = STAMPED.exec(line) ?? [];
      return at && rest !== undefined
        ? { number, clock: formatClock(at), text: rest }
        : { number, clock: "", text: line };
    });
