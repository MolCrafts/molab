/**
 * What a run is called (Foundations · Run label). Labels are built from the
 * run's parameters, never typed:
 *
 * - train-monitor: kind · system · step limit, "train-monitor · peo_dp25_n4 · 500k"
 * - teacher-md: kind · system (· ensemble), "teacher-md · ecemc_320 · npt"
 * - test-eval: kind · <models> model, "test-eval · peo_dp5_n4 model"
 * - other kinds: kind · subject, "bench-infer · gh200", "gaff · ecemc_640"
 * - sweeps and cells (no kind): the system alone, "peo_dp15_n2"
 *
 * The job id is returned apart, for muted monospace beside the label. A tree
 * row drops the kind (its group header names it) and a shared system prefix:
 * "dp25_n4 · 500k".
 */

import { formatJobRange, jobIdsOf } from "./jobs";
import { formatStepShort } from "./numbers";

const SEPARATOR = " · ";

/** Parameter keys that name a step limit. */
const STEP_LIMIT_KEYS = ["max_step", "max_steps", "min_step", "step_limit", "steps"] as const;
/** Parameter keys that name what a run is about, in order of preference. */
export const SUBJECT_KEYS = ["system", "hardware", "subject", "target"] as const;
/** Parameter keys that hold scheduler job ids: identity, not a varied parameter. */
export const JOB_KEYS = ["job", "jobs", "job_id", "job_ids"] as const;

export interface RunLabel {
  /** "train-monitor · peo_dp25_n4 · 500k". Empty when the parameters name nothing. */
  label: string;
  /** "6852861", "6835190–95"; empty when no job id is recorded. */
  jobId: string;
}

type Params = Readonly<Record<string, unknown>> | null | undefined;

const text = (value: unknown): string | null =>
  typeof value === "string" && value.trim() !== ""
    ? value.trim()
    : typeof value === "number" && Number.isFinite(value)
      ? String(value)
      : null;

const firstOf = (params: Params, keys: readonly string[]): unknown => {
  for (const key of keys) {
    const value = params?.[key];
    if (value !== undefined && value !== null && value !== "") return value;
  }
  return undefined;
};

const stepLimit = (params: Params): string | null => {
  const value = firstOf(params, STEP_LIMIT_KEYS);
  const step = typeof value === "number" ? value : typeof value === "string" ? Number(value) : NaN;
  return Number.isFinite(step) ? formatStepShort(step) : null;
};

const subjectOf = (params: Params): string | null => {
  const subject = text(firstOf(params, SUBJECT_KEYS));
  if (subject) return subject;
  const models = text(params?.models ?? params?.model);
  return models ? `${models} model` : null;
};

/** The label parts after the kind: subject, ensemble, step limit. */
const qualifiers = (params: Params, strip?: string | null): string[] => {
  const subject = subjectOf(params);
  const shown =
    subject && strip && subject.startsWith(strip) ? subject.slice(strip.length) : subject;
  return [shown, text(params?.ensemble), stepLimit(params)].filter((part): part is string =>
    Boolean(part),
  );
};

/** The job id(s) a run records, as one range. */
export const runJobId = (params: Params): string =>
  formatJobRange(jobIdsOf(firstOf(params, JOB_KEYS)));

/**
 * A run's label and its job id, from its parameters. `fallback` (the server's
 * name, or the run id) is used when the parameters name no kind and no subject.
 */
export const buildRunLabel = (params: Params, fallback = ""): RunLabel => {
  const kind = text(params?.kind);
  const jobId = runJobId(params);
  // Only a run that names its kind or its subject has a built label.
  if (!kind && !subjectOf(params)) return { label: fallback, jobId };
  const parts = [kind, ...qualifiers(params)].filter((part): part is string => Boolean(part));
  return { label: parts.join(SEPARATOR), jobId };
};

/**
 * The prefix every system in a group shares and may drop in a tree row
 * ("peo_" of peo_dp5_n4, peo_dp25_n4): only when what is left still reads as a
 * name, never a bare number ("ecemc_" of ecemc_80, ecemc_640 stays).
 */
export const sharedSystemPrefix = (systems: readonly (string | null | undefined)[]): string => {
  const names = [...new Set(systems.filter((name): name is string => Boolean(name)))];
  if (names.length === 0) return "";
  const cut = (names[0] as string).indexOf("_");
  if (cut <= 0) return "";
  const prefix = (names[0] as string).slice(0, cut + 1);
  const rests = names.map((name) => (name.startsWith(prefix) ? name.slice(prefix.length) : null));
  return rests.every((rest) => rest !== null && /[A-Za-z]/.test(rest)) ? prefix : "";
};

/**
 * A run in a tree row under its kind's group: no kind, no shared prefix,
 * "dp25_n4 · 500k". `prefix` defaults to "peo_"-style prefixes found by
 * `sharedSystemPrefix` over the row's siblings; pass "" to keep the system whole.
 */
export const buildTreeRowLabel = (params: Params, prefix = "", fallback = ""): RunLabel => {
  // A sweep's run names no kind or subject: its step limit alone would name every one alike.
  const named = Boolean(text(params?.kind) || subjectOf(params));
  const parts = named ? qualifiers(params, prefix) : [];
  return {
    label: parts.length > 0 ? parts.join(SEPARATOR) : text(params?.kind) || fallback,
    jobId: runJobId(params),
  };
};
