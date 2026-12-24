/**
 * The distil-mace-les project as the lab recorded it (`distilMaceLesData.ts`,
 * generated from the real workspace): 8 experiments and their 29 runs with
 * attempts, the owner-approved `stopped` statuses, open-attention marks and
 * supersession, every train-monitor attempt's metric file, the logs of the
 * runs the run pages show in full, and the 24 products the runs registered.
 * Times are shifted so the data reads as it did when it was taken: the
 * test-eval run finished "20 h ago".
 *
 * Running and Queued have no real example, so a separate `state-examples`
 * project holds two real runs at a stated moment (6852861's first attempt at
 * 17 Dec 11:50 UTC, 6835667–71 at 16 Dec 17:40 UTC, before the scheduler
 * started it). Those read as if now were that moment, and distil-mace-les
 * keeps exactly the lab's runs.
 */

import type { ExecutionResponse } from "../../src/api/generated/models/ExecutionResponse";
import type { ExperimentResponse } from "../../src/api/generated/models/ExperimentResponse";
import type { ManagedAssetResponse } from "../../src/api/generated/models/ManagedAssetResponse";
import type { ProjectResponse } from "../../src/api/generated/models/ProjectResponse";
import { RunStatus } from "../../src/api/generated/models/RunStatus";
import type { ApiAssetResponse } from "../../src/app/types";
import {
  DISTIL_ASSETS,
  DISTIL_EXPERIMENTS,
  DISTIL_FILES,
  DISTIL_METRIC_KEYS,
  DISTIL_METRICS,
  DISTIL_PROJECT,
  DISTIL_REFERENCE,
  DISTIL_REFERENCE_AGE_HOURS,
  DISTIL_RUNS,
  DISTIL_UNITS,
} from "./distilMaceLesData";
import { DISTIL_DENSITIES } from "./distilMaceLesDensity";
import { FIGURE_6852861_PNG_BASE64 } from "./distilMaceLesFigure";
import type { MockRun } from "./types";

/** What the seeder needs from the database module (passed in to keep imports one-way). */
export interface DistilSeedApi {
  setProject: (project: ProjectResponse) => void;
  setExperiment: (experiment: ExperimentResponse) => void;
  setRun: (run: MockRun) => void;
  setAsset: (asset: ApiAssetResponse) => void;
  createDirectory: (path: string) => void;
  writeFile: (path: string, content: string | Uint8Array<ArrayBuffer>) => void;
}

export const STATE_EXAMPLES_PROJECT = "state-examples";
export const STATE_EXAMPLES_EXPERIMENT = "state-examples-peo-gen0";

/** 6852861's registered figure: the one product whose bytes the mock carries. */
const FIGURE_ASSET = "01a28420-5a13-713d-8d15-97f4d711d5d2";
const STOPPED_6852861 = "01a283a3-fe59-75f7-b469-71646efab807";
const RERUN_6835667 = "01a27ff1-03d8-7900-8704-6ee20b20dcc6";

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

/** The attempt's metrics.mlp.jsonl: wall clocks moved by `shift`, none after `until` (epoch s). */
const metricsText = (
  records: readonly [number, number, number, number][],
  shift: number,
  until?: number,
): string =>
  records
    .filter(([, , , wall]) => until === undefined || wall <= until)
    .map(([index, step, value, wall]) => {
      const key = DISTIL_METRIC_KEYS[index] ?? "";
      const unit = DISTIL_UNITS[key.replace(/_sd$/, "").split("/").pop() ?? key];
      return JSON.stringify({
        t: "scalar",
        k: key,
        s: step,
        w: new Date(wall * 1000 + shift).toISOString(),
        v: value,
        ...(unit ? { tags: { unit } } : {}),
      });
    })
    .join("\n");

/** A teacher MD attempt's densities, stamped with the attempt's end (they are its thermo output). */
const densityText = (series: Record<string, [number, number][]>, wall: string): string =>
  Object.entries(series)
    .flatMap(([key, points]) =>
      points.map(([step, value]) =>
        JSON.stringify({
          t: "scalar",
          k: key,
          s: step,
          w: wall,
          v: value,
          tags: { unit: "g/cm³" },
        }),
      ),
    )
    .join("\n");

interface AttemptFiles {
  files?: Record<string, string>;
  metrics?: readonly [number, number, number, number][];
  densities?: Record<string, [number, number][]>;
  until?: number;
}

const writeAttempt = (
  api: DistilSeedApi,
  run: MockRun,
  execution: ExecutionResponse,
  shift: number,
  { files = {}, metrics, densities, until }: AttemptFiles,
): void => {
  const root = `/${run.path}/executions/${execution.id}`;
  api.createDirectory(root);
  api.writeFile(`${root}/execution.json`, JSON.stringify(execution, null, 2));
  for (const [name, text] of Object.entries(files)) api.writeFile(`${root}/${name}`, text);
  if (!files["run.log"])
    api.writeFile(
      `${root}/run.log`,
      `${execution.startedAt ?? execution.createdAt} execution started mode=${execution.mode}\n${
        execution.finishedAt
          ? `${execution.finishedAt} execution finished status=${execution.status}\n`
          : ""
      }`,
    );
  if (metrics) api.writeFile(`${root}/metrics.mlp.jsonl`, metricsText(metrics, shift, until));
  if (densities)
    api.writeFile(
      `${root}/metrics.mlp.jsonl`,
      densityText(densities, execution.finishedAt ?? execution.createdAt),
    );
};

/** The product list entry as the database keeps it (the content route reads its payload). */
const assetRecord = (asset: ManagedAssetResponse, experimentId: string): ApiAssetResponse => ({
  id: asset.id,
  projectId: asset.projectId ?? DISTIL_PROJECT.id,
  title: asset.title,
  name: asset.title,
  kind: "artifact",
  path: asset.file ?? asset.title,
  createdAt: asset.createdAt,
  updatedAt: asset.createdAt,
  scopeKind: "experiment",
  scopeIds: [asset.projectId ?? DISTIL_PROJECT.id, experimentId],
  tags: {},
  extra: { size: asset.size, ...(asset.mediaType ? { mime: asset.mediaType } : {}) },
  producer: { run_id: asset.runId, executionId: asset.executionId, task_id: asset.task },
  contentHash: asset.digest,
  ref: asset.ref,
});

const seedStateExamples = (api: DistilSeedApi, now: number): void => {
  const projectPath = `projects/${STATE_EXAMPLES_PROJECT}`;
  const experimentPath = `${projectPath}/experiments/peo-gen0`;
  api.setProject({
    ...DISTIL_PROJECT,
    id: STATE_EXAMPLES_PROJECT,
    name: STATE_EXAMPLES_PROJECT,
    path: projectPath,
    description: "Real distil-mace-les runs at a stated moment, for the Running and Queued pages.",
    experimentCount: 1,
    ref: `molab:project/${STATE_EXAMPLES_PROJECT}`,
  });
  api.setExperiment({
    ...(DISTIL_EXPERIMENTS.find((experiment) => experiment.name === "peo-gen0") ??
      ({} as ExperimentResponse)),
    id: STATE_EXAMPLES_EXPERIMENT,
    projectId: STATE_EXAMPLES_PROJECT,
    path: experimentPath,
    ref: `molab:experiment/${STATE_EXAMPLES_EXPERIMENT}`,
  });
  const example = (
    sourceId: string,
    suffix: string,
    moment: string,
    attempt: (first: ExecutionResponse) => ExecutionResponse,
    files: (first: ExecutionResponse) => AttemptFiles,
  ): void => {
    const source = DISTIL_RUNS.find((run) => run.id === sourceId);
    const first = source?.executions?.[0];
    if (!source || !first) return;
    // The example reads as if now were its moment.
    const shift = now - Date.parse(moment);
    const id = `${source.id}-${suffix}`;
    const execution = shifted({ ...attempt(first), runId: id }, shift);
    // The attempt is attached after the run is shifted: shifting it again would
    // move it twice and start it in the future.
    const shiftedRun = shifted(
      {
        ...source,
        id,
        path: `${experimentPath}/runs/${source.name}`,
        projectId: STATE_EXAMPLES_PROJECT,
        experimentId: STATE_EXAMPLES_EXPERIMENT,
        ref: `molab:experiment/${STATE_EXAMPLES_EXPERIMENT}/run/${id}`,
        displayStatus: execution.displayStatus,
        finished: null,
        statusSummary: {
          total: 1,
          active: 1,
          notStarted: false,
          byStatus: { [execution.status]: 1 },
        },
        attention: null,
        resolution: null,
        supersededBy: null,
        executions: [],
      } as MockRun,
      shift,
    );
    const run = { ...shiftedRun, executions: [execution] } as MockRun;
    api.setRun(run);
    api.createDirectory(`/${run.path}`);
    writeAttempt(api, run, execution, shift, files(first));
  };
  example(
    STOPPED_6852861,
    "running",
    "2026-12-17T11:50:00Z",
    (first) => ({
      ...first,
      status: "running",
      displayStatus: RunStatus.RUNNING,
      finishedAt: null,
      error: null,
      outcomeReason: null,
      lastActivityAt: "2026-12-17T11:49:57Z",
    }),
    (first) => ({
      files: { "stdout.log": DISTIL_FILES[`${STOPPED_6852861}/${first.id}`]?.["stdout.log"] ?? "" },
      metrics: DISTIL_METRICS[`${STOPPED_6852861}/${first.id}`],
      until: Date.parse("2026-12-17T11:50:00Z") / 1000,
    }),
  );
  example(
    RERUN_6835667,
    "queued",
    "2026-12-16T17:40:00Z",
    (first) => ({
      ...first,
      status: "queued",
      displayStatus: RunStatus.QUEUED,
      startedAt: null,
      finishedAt: null,
      error: null,
      outcomeReason: null,
      lastActivityAt: "2026-12-16T17:40:31.474108Z",
    }),
    () => ({}),
  );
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
      const key = `${raw.id}/${execution.id}`;
      writeAttempt(api, run, execution, shift, {
        files: DISTIL_FILES[key],
        metrics: DISTIL_METRICS[key],
        densities: DISTIL_DENSITIES[key],
      });
    }
  }
  const figure = Uint8Array.from(atob(FIGURE_6852861_PNG_BASE64), (char) => char.charCodeAt(0));
  for (const asset of DISTIL_ASSETS) {
    const record = assetRecord(
      shifted(asset, shift),
      asset.originExperimentId ?? DISTIL_EXPERIMENTS[0]?.id ?? "",
    );
    // The figure is downscaled from the lab's original; the list says the size it serves.
    if (asset.id === FIGURE_ASSET) {
      record.extra = { ...record.extra, size: figure.byteLength };
      api.writeFile(`/managed-assets/${asset.id}/payload`, figure);
    }
    api.setAsset(record);
  }
  seedStateExamples(api, now.getTime());
};
