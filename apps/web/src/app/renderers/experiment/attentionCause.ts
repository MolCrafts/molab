/**
 * One line of cause for a run in Needs attention, from what molab recorded:
 *
 * - interrupted, with metrics: "Lost contact after step 75 001 on n239. Last
 *   heartbeat 17 Dec 09:41; molab marked it interrupted at 13:15. Last
 *   evaluation: step 70 000."
 * - interrupted, without, heard from long before molab noticed: "Lost
 *   contact 8 h 53 m after start on n239. Last heartbeat 17 Dec 09:41; molab
 *   marked it interrupted at 13:15."
 * - interrupted, without: "Lost contact 55 m after start on n230."
 * - failed with no exit status: "The MD job exited 14 s after start without
 *   recording an exit status. The log may say why." ("job" for other kinds)
 * - any other failure: the error's first line.
 *
 * The one cause sentence of every Needs attention (project and experiment).
 *
 * And a rerun's outcome: "succeeded, 5 h 8 m", or for a monitor that logged
 * metrics "stopped at step 100 000, eval F RMSE 348". Pure.
 */

import type { RunFacts } from "@/app/renderers/experiment/runFacts";
import type { RunSeries } from "@/app/renderers/experiment/runSeriesModel";
import { statusWord } from "@/app/status/vocabulary";
import {
  formatClock,
  formatDateTime,
  formatDuration,
  formatMetricName,
  formatStep,
  formatValue,
  parseInstant,
} from "@/lib/format";

const record = (value: unknown): Record<string, unknown> =>
  value && typeof value === "object" ? (value as Record<string, unknown>) : {};

const textOf = (value: unknown): string | null =>
  typeof value === "string" && value.trim() !== "" ? value.trim() : null;

/** The newest step any series of the run reached, and the newest evaluation. */
export const lastSteps = (
  series: RunSeries | undefined,
): { step: number | null; evalStep: number | null } => {
  let step: number | null = null;
  let evalStep: number | null = null;
  for (const entry of series?.series ?? []) {
    const last = entry.points.at(-1)?.step;
    if (last === undefined) continue;
    if (step === null || last > step) step = last;
    if (/^eval\//.test(entry.key) && (evalStep === null || last > evalStep)) evalStep = last;
  }
  return { step, evalStep };
};

/** "…its directory's heartbeat is 12822s old": the seconds molab heard nothing. */
const silenceOf = (message: string): number | null => {
  const match = /heartbeat is (\d+(?:\.\d+)?)\s*s old/i.exec(message);
  return match ? Number(match[1]) : null;
};

/** Heard from this long before molab noticed: the sentence gives both instants. */
const LONG_SILENCE_S = 3600;

/** "…left in 'running' state on host n239 (pid=…)": the host, when no record names it. */
const HOST_IN_MESSAGE = /host[= ](\S+?)[\s),]/;

/** "MD job" for an MD kind (teacher-md), "job" otherwise. */
const jobNoun = (kind: string | null): string => (/(^|-)md$/.test(kind ?? "") ? "MD job" : "job");

export const attentionCause = (fact: RunFacts, series?: RunSeries): string => {
  const latest = fact.run.executionHistory.at(-1);
  if (!latest) return "";
  const error = record(latest.error);
  const message = textOf(error.message) ?? "";
  const host =
    textOf(record(latest.executor).host) ??
    textOf(record(latest.environment).host) ??
    HOST_IN_MESSAGE.exec(message)?.[1] ??
    null;
  const on = host ? ` on ${host}` : "";
  const started = parseInstant(latest.startedAt ?? latest.createdAt);
  const ended = parseInstant(latest.finishedAt) ?? parseInstant(textOf(error.timestamp));
  const lasted = started !== null && ended !== null ? formatDuration((ended - started) / 1000) : "";
  if (fact.status === "interrupted") {
    const { step, evalStep } = lastSteps(series);
    const marked = parseInstant(textOf(error.timestamp)) ?? ended;
    const silence = silenceOf(message);
    const heard = silence !== null && marked !== null ? marked - silence * 1000 : null;
    const heardLine =
      heard !== null && marked !== null
        ? `Last heartbeat ${formatDateTime(heard)}; molab marked it interrupted at ${formatClock(marked)}.`
        : "";
    if (step === null) {
      if (heardLine && silence !== null && silence > LONG_SILENCE_S && started !== null)
        return `Lost contact ${formatDuration(Math.max(0, ((heard ?? started) - started) / 1000))} after start${on}. ${heardLine}`;
      return lasted ? `Lost contact ${lasted} after start${on}.` : `Lost contact${on}.`;
    }
    return [
      `Lost contact after step ${formatStep(step)}${on}.`,
      heardLine,
      evalStep !== null ? `Last evaluation: step ${formatStep(evalStep)}.` : "",
    ]
      .filter(Boolean)
      .join(" ");
  }
  if (/no exit|without (an )?exit|exit status/i.test(message)) {
    return `The ${jobNoun(fact.kind)} exited ${lasted ? `${lasted} after start ` : ""}without recording an exit status. The log may say why.`;
  }
  return message.split("\n")[0] ?? "";
};

/** A rerun's outcome after its link: "succeeded, 5 h 8 m", "stopped at step 100 000, eval F RMSE 348". */
export const rerunOutcome = (
  rerun: RunFacts | undefined,
  status: string,
  series: RunSeries | undefined,
  headline: string | null,
): string => {
  const word = statusWord(status).toLowerCase();
  const { step } = lastSteps(series);
  if (!rerun || step === null) {
    const took = rerun ? formatDuration(rerun.seconds) : "";
    return took ? `${word}, ${took}` : word;
  }
  const value = headline
    ? series?.series.find((entry) => entry.key === headline)?.points.at(-1)?.y
    : undefined;
  const unit = headline ? (series?.units?.get(headline) ?? undefined) : undefined;
  return [
    `${word} at step ${formatStep(step)}`,
    headline && value !== undefined
      ? `${formatMetricName(headline)} ${formatValue(value, unit)}`
      : "",
  ]
    .filter(Boolean)
    .join(", ");
};
