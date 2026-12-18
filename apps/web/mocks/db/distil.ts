/**
 * The distil-mace-les project as the run pages are designed against it: the
 * real peo-gen0 runs (records, logs and metric series from `distil-data.ts`),
 * with the statuses the redesign reads (`stopped`, a ZombieRun failure shown
 * Interrupted) and the server's attention and supersession fields. Two
 * "state examples" borrow a real run at a stated moment to show the Running
 * and Queued run pages; they live in their own experiment so peo-gen0 keeps
 * its real 14 runs.
 */

import type { ExecutionResponse } from "../../src/api/generated/models/ExecutionResponse";
import { RunStatus } from "../../src/api/generated/models/RunStatus";
import type {
  ApiExperimentResponse,
  ApiProjectResponse,
  ApiRunResponse,
} from "../../src/app/types";
import { PEO_GEN0_RUNS, type RawAttempt, type RawRun, UNITS } from "./distil-data";
import { FIGURE_6852861_PNG_BASE64 } from "./distil-figure";

export const DISTIL_PROJECT = "distil-mace-les";
export const PEO_GEN0 = "peo-gen0";
export const STATE_EXAMPLES = "state-examples";

/** What the seeder needs from the database module (passed in to keep imports one-way). */
export interface DistilDb {
  setProject: (project: ApiProjectResponse) => void;
  setExperiment: (experiment: ApiExperimentResponse) => void;
  setRun: (run: ApiRunResponse) => void;
  getRun: (id: string) => ApiRunResponse | undefined;
  setAsset: (asset: import("../../src/app/types").ApiAssetResponse) => void;
  writeFile: (path: string, content: string | Uint8Array<ArrayBuffer>) => void;
  createDirectory: (path: string) => void;
}

const PROJECT_PATH = `projects/${DISTIL_PROJECT}`;

/** A run's job id parameter, the first id of a range ("6835190-…" → "6835190"). */
/** A run's job ids as stored: `"6835190,6835191,…"` or one id. */
const jobsOf = (run: RawRun): string[] =>
  String(run.parameters.job ?? run.parameters.jobs ?? "")
    .split(/[,\s-]+/)
    .filter(Boolean);
const jobOf = (run: RawRun): string => jobsOf(run)[0] ?? "";

/** The redesign's statuses: monitors that hit their step limit unconverged are Stopped. */
const STOPPED: Record<string, { attempt: string; reason?: string }> = {
  "6852861:500000": {
    attempt: "e02",
    reason:
      "Stopped at step 500\u2009000: eval F RMSE fell 43.9\u2009% over the last 250\u2009000 steps; the stop rule needs less than 10\u2009%.",
  },
  "6852172:500000": { attempt: "e01" },
  "6853500:100000": { attempt: "e02" },
  "6843334:500000": { attempt: "e02" },
  "6843339:2000000": { attempt: "e02" },
};

/** Failed or interrupted runs and the completed rerun with the same parameters. */
const SUPERSEDED: Record<string, string> = {
  "6843335": "6853500",
  "6825293": "6825293-6825294",
  "6835190": "6835667",
};

const minStep = (run: RawRun): number | null =>
  typeof run.parameters.min_step === "number" ? run.parameters.min_step : null;

const stoppedKey = (run: RawRun): string => `${jobOf(run)}:${minStep(run)}`;

const heartbeatAt = (attempt: RawAttempt): string | null => {
  // The reaper's message carries the heartbeat's age at the moment it sealed the attempt.
  const message = String(attempt.error?.message ?? "");
  const age = /heartbeat is (\d+)s old/.exec(message)?.[1];
  const at =
    typeof attempt.error?.timestamp === "string" ? Date.parse(attempt.error.timestamp) : NaN;
  return age && Number.isFinite(at) ? new Date(at - Number(age) * 1000).toISOString() : null;
};

const execution = (run: RawRun, attempt: RawAttempt): ExecutionResponse => {
  const stopped = STOPPED[stoppedKey(run)];
  const isStopped = stopped?.attempt === attempt.id;
  const minimum = minStep(run);
  const zombie = attempt.error?.type === "ZombieRun";
  const heartbeat = zombie ? heartbeatAt(attempt) : null;
  return {
    id: attempt.id,
    runId: run.id,
    mode: attempt.mode,
    status: isStopped ? "stopped" : attempt.status,
    displayStatus: isStopped
      ? RunStatus.STOPPED
      : zombie
        ? RunStatus.INTERRUPTED
        : (attempt.status as RunStatus),
    createdAt: attempt.created_at,
    startedAt: attempt.started_at,
    finishedAt: attempt.finished_at,
    basedOnExecutionId: attempt.based_on_execution_id,
    executor: attempt.executor,
    environment: { host: attempt.host },
    error: attempt.error
      ? { ...attempt.error, ...(heartbeat ? { heartbeat_at: heartbeat } : {}) }
      : null,
    outcomeReason: isStopped
      ? (stopped.reason ??
        (minimum !== null
          ? `Stopped at step ${String(minimum).replace(/\B(?=(\d{3})+(?!\d))/g, "\u2009")}: the stop rule was not met.`
          : "The stop rule was not met."))
      : null,
    lastActivityAt: null,
  };
};

const metricsText = (series: NonNullable<RawAttempt["metrics"]>, until?: number): string =>
  Object.entries(series)
    .flatMap(([key, points]) => {
      const base = key.replace(/_sd$/, "").split("/").pop() ?? key;
      const unit = UNITS[base];
      return points
        .filter(([, , wall]) => until === undefined || wall <= until)
        .map(([step, value, wall]) =>
          JSON.stringify({
            t: "scalar",
            k: key,
            s: step,
            w: new Date(wall * 1000).toISOString(),
            v: value,
            ...(unit ? { tags: { unit } } : {}),
          }),
        );
    })
    .join("\n");

const writeAttemptFiles = (
  db: DistilDb,
  runPath: string,
  attempt: RawAttempt,
  record: ExecutionResponse,
  until?: number,
): void => {
  const root = `/${runPath}/executions/${attempt.id}`;
  db.createDirectory(root);
  db.createDirectory(`${root}/out`);
  for (const [name, text] of Object.entries(attempt.files)) db.writeFile(`${root}/${name}`, text);
  if (!attempt.files["run.log"])
    db.writeFile(
      `${root}/run.log`,
      `${record.startedAt ?? record.createdAt} execution started mode=${record.mode}\n${record.finishedAt ? `${record.finishedAt} execution finished status=${record.status}\n` : ""}`,
    );
  if (attempt.metrics)
    db.writeFile(`${root}/metrics.mlp.jsonl`, metricsText(attempt.metrics, until));
  db.writeFile(`${root}/execution.json`, JSON.stringify(record, null, 2));
};

const runName = (run: RawRun): string => run.dir;

const apiRun = (
  run: RawRun,
  experimentId: string,
  experimentPath: string,
  executions: ExecutionResponse[],
  id = run.id,
): ApiRunResponse => ({
  id,
  name: runName(run),
  path: `${experimentPath}/runs/${runName(run)}`,
  ref: `molab:experiment/${experimentId}/run/${id}`,
  projectId: DISTIL_PROJECT,
  experimentId,
  created: run.created,
  finished: executions.at(-1)?.finishedAt ?? null,
  parameters: run.parameters,
  definitionHash: run.definitionHash,
  experimentRevisionId: run.revision,
  inputs: [],
  workflowSource: null,
  executions,
  displayStatus: (executions.at(-1)?.displayStatus ?? RunStatus.PENDING) as RunStatus,
  attention: null,
  resolution: null,
  supersededBy: null,
  target: null,
});

/** What the experiment declares about each parameter (shown beside its value). */
const PARAMETER_SPACE = {
  system: { description: "the PEO system" },
  min_step: { description: "the step at which the stop rule is first applied" },
  window: { description: "steps the stop rule looks back over" },
  tol: { description: "stop when eval F RMSE drops less than 10\u2009% over the window" },
  job: { description: "Slurm training job being watched" },
  jobs: { description: "Slurm MD jobs being watched" },
};

const FIGURE = Uint8Array.from(atob(FIGURE_6852861_PNG_BASE64), (char) => char.charCodeAt(0));

export function seedDistil(db: DistilDb): void {
  db.setProject({
    id: DISTIL_PROJECT,
    name: DISTIL_PROJECT,
    path: PROJECT_PATH,
    description: "",
    owner: "",
    tags: [],
    config: {},
    created: "2026-12-14T13:25:26.556598Z",
    experimentCount: 2,
    ref: `molab:project/${DISTIL_PROJECT}`,
  });
  const experimentPath = `${PROJECT_PATH}/experiments/${PEO_GEN0}`;
  db.setExperiment({
    id: PEO_GEN0,
    projectId: DISTIL_PROJECT,
    name: PEO_GEN0,
    path: experimentPath,
    description: "",
    workflowKind: null,
    parameterSpace: PARAMETER_SPACE,
    runCount: PEO_GEN0_RUNS.length,
    runs: [],
    created: "2026-12-16T10:26:01.379912Z",
    ref: `molab:experiment/${PEO_GEN0}`,
  } as ApiExperimentResponse);
  const statesPath = `${PROJECT_PATH}/experiments/${STATE_EXAMPLES}`;
  db.setExperiment({
    id: STATE_EXAMPLES,
    projectId: DISTIL_PROJECT,
    name: STATE_EXAMPLES,
    path: statesPath,
    description: "Real runs at a stated moment, for the Running and Queued run pages.",
    workflowKind: null,
    parameterSpace: PARAMETER_SPACE,
    runCount: 2,
    runs: [],
    created: "2026-12-16T10:26:01.379912Z",
    ref: `molab:experiment/${STATE_EXAMPLES}`,
  } as ApiExperimentResponse);

  const byJob = new Map<string, RawRun>();
  for (const run of PEO_GEN0_RUNS) {
    const key = `${jobOf(run)}:${minStep(run)}`;
    byJob.set(key, run);
    if (!byJob.has(jobOf(run))) byJob.set(jobOf(run), run);
    const executions = run.attempts.map((attempt) => execution(run, attempt));
    const api = apiRun(run, PEO_GEN0, experimentPath, executions);
    db.setRun(api);
    db.createDirectory(`/${api.path}`);
    run.attempts.forEach((attempt, index) => {
      writeAttemptFiles(db, api.path, attempt, executions[index] as ExecutionResponse);
    });
  }

  // Attention and supersession, as the server derives them.
  for (const [failedJob, rerunJob] of Object.entries(SUPERSEDED)) {
    const failed = PEO_GEN0_RUNS.find(
      (run) => jobOf(run) === failedJob && run.attempts.length === 1,
    );
    const [firstJob, lastJob] = rerunJob.split("-");
    const rerun = PEO_GEN0_RUNS.find(
      (run) =>
        jobOf(run) === firstJob &&
        (!lastJob || jobsOf(run).at(-1) === lastJob) &&
        run.id !== failed?.id,
    );
    if (!failed || !rerun) continue;
    const stored = db.getRun(failed.id);
    const rerunStored = db.getRun(rerun.id);
    if (!stored || !rerunStored) continue;
    const jobs = jobsOf(rerun);
    const label =
      jobs.length > 1 ? `${jobs[0]}\u2013${(jobs.at(-1) ?? "").slice(-2)}` : (jobs[0] ?? "");
    db.setRun({
      ...stored,
      attention: "open",
      supersededBy: {
        runId: rerun.id,
        jobLabel: label,
        status: (rerunStored.displayStatus ?? RunStatus.SUCCEEDED) as RunStatus,
      },
    });
  }

  // The product 6852861 registered (its figure; the bytes stay in the lab workspace).
  const stoppedRun = PEO_GEN0_RUNS.find((run) => stoppedKey(run) === "6852861:500000");
  if (stoppedRun) {
    const id = "asset-6852861-figure";
    db.setAsset({
      id,
      title: "peo_dp25_n4-teacher-md-and-training.png",
      name: "peo_dp25_n4-teacher-md-and-training.png",
      kind: "artifact",
      path: "peo_dp25_n4-teacher-md-and-training.png",
      projectId: DISTIL_PROJECT,
      scopeKind: "run",
      scopeIds: [DISTIL_PROJECT, PEO_GEN0, stoppedRun.id],
      createdAt: "2026-12-17T13:10:42.586743Z",
      updatedAt: "2026-12-17T13:10:42.586743Z",
      tags: {},
      extra: { mime: "image/png", size: FIGURE.byteLength },
      producer: { run_id: stoppedRun.id, executionId: "e02", task_id: null },
      ref: `molab:asset/${id}`,
    });
    db.writeFile(`/managed-assets/${id}/payload`, FIGURE);
  }

  // State examples: 6852861 at 17 Dec 12:50 local, its first attempt running.
  if (stoppedRun) {
    const first = stoppedRun.attempts[0] as RawAttempt;
    const at = Date.parse("2026-12-17T11:50:00Z");
    const running: ExecutionResponse = {
      ...execution(stoppedRun, first),
      status: "running",
      displayStatus: RunStatus.RUNNING,
      finishedAt: null,
      error: null,
      lastActivityAt: new Date(at - 3000).toISOString(),
    };
    const api = apiRun(
      stoppedRun,
      STATE_EXAMPLES,
      statesPath,
      [running],
      `${stoppedRun.id}-running`,
    );
    db.setRun(api);
    db.createDirectory(`/${api.path}`);
    writeAttemptFiles(
      db,
      api.path,
      { ...first, files: { "stdout.log": first.files["stdout.log"] ?? "" } },
      running,
      at / 1000,
    );
  }
  // 6835667–71 at 16 Dec 18:40 local, before the scheduler started its MD jobs.
  const queuedRun = PEO_GEN0_RUNS.find((run) => jobOf(run) === "6835667");
  if (queuedRun) {
    const first = queuedRun.attempts[0] as RawAttempt;
    const queued: ExecutionResponse = {
      ...execution(queuedRun, first),
      status: "queued",
      displayStatus: RunStatus.QUEUED,
      startedAt: null,
      finishedAt: null,
      error: null,
      lastActivityAt: "2026-12-16T17:40:31.474108Z",
    };
    const api = apiRun(queuedRun, STATE_EXAMPLES, statesPath, [queued], `${queuedRun.id}-queued`);
    db.setRun(api);
    db.createDirectory(`/${api.path}`);
    writeAttemptFiles(db, api.path, { ...first, files: {} }, queued);
  }
}
