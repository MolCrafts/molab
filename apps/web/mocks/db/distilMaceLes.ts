/**
 * The distil-mace-les project as the lab recorded it (`distilMaceLesData.ts`,
 * generated from the real runs): peo-gen0's 14 runs with their attempts,
 * open-attention marks, supersession and the train-monitor metric files, plus
 * the other experiments. Times are shifted so the data reads as it did when it
 * was taken: the test-eval run finished "20 h ago".
 */

import type {
  ApiExperimentResponse,
  ApiProjectResponse,
  ApiRunResponse,
} from "../../src/app/types";
import {
  DISTIL_EXPERIMENTS,
  DISTIL_METRIC_KEYS,
  DISTIL_METRICS,
  DISTIL_PROJECT,
  DISTIL_REFERENCE,
  DISTIL_REFERENCE_AGE_HOURS,
  DISTIL_RUNS,
} from "./distilMaceLesData";

export interface DistilSeedApi {
  setProject: (project: ApiProjectResponse) => void;
  setExperiment: (experiment: ApiExperimentResponse) => void;
  setRun: (run: ApiRunResponse) => void;
  createDirectory: (path: string) => void;
  writeFile: (path: string, content: string) => void;
}

const ISO = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}/;

/** Every ISO instant in `value`, moved by `shift` ms; other values as they are. */
const shifted = <T>(value: T, shift: number): T => {
  if (typeof value === "string" && ISO.test(value)) {
    const at = Date.parse(value);
    return (Number.isFinite(at) ? new Date(at + shift).toISOString() : value) as T;
  }
  if (Array.isArray(value)) return value.map((item) => shifted(item, shift)) as T;
  if (value && typeof value === "object") {
    return Object.fromEntries(
      Object.entries(value).map(([key, item]) => [key, shifted(item, shift)]),
    ) as T;
  }
  return value;
};

/** A heartbeat age in a ZombieRun message is relative, so it needs no shift. */
export const seedDistilMaceLes = (api: DistilSeedApi, now: Date = new Date()): void => {
  const shift =
    now.getTime() - DISTIL_REFERENCE_AGE_HOURS * 3_600_000 - Date.parse(DISTIL_REFERENCE);
  api.setProject(shifted(DISTIL_PROJECT, shift));
  for (const experiment of DISTIL_EXPERIMENTS) api.setExperiment(shifted(experiment, shift));
  for (const raw of DISTIL_RUNS) {
    const run = shifted(raw, shift);
    api.setRun(run);
    api.createDirectory(`/${run.path}`);
    for (const execution of run.executions ?? []) {
      const root = `/${run.path}/executions/${execution.id}`;
      api.createDirectory(root);
      api.writeFile(`${root}/execution.json`, JSON.stringify(execution, null, 2));
      api.writeFile(
        `${root}/run.log`,
        `${execution.startedAt ?? execution.createdAt} execution started mode=${execution.mode}\n${
          execution.finishedAt
            ? `${execution.finishedAt} execution finished status=${execution.status}\n`
            : ""
        }`,
      );
      const records = DISTIL_METRICS[`${raw.id}/${execution.id}`];
      if (!records) continue;
      api.writeFile(
        `${root}/metrics.mlp.jsonl`,
        records
          .map(([key, step, value]) =>
            JSON.stringify({ t: "scalar", k: DISTIL_METRIC_KEYS[key], s: step, v: value }),
          )
          .join("\n"),
      );
    }
  }
};
