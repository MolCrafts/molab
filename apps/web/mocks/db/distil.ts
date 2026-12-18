/**
 * The distil-mace-les project as the lab served it on 18 Dec 2026 (29 runs in
 * eight experiments): the records behind the redesign frames. The JSON is the
 * real API answer (`/projects`, `…/experiments`, `…/runs`) with hosts and
 * environments stripped. Every instant is shifted so the export's `anchor`
 * reads as now: "16 h ago" in the frames stays 16 h ago in the showcase.
 */
import type {
  ApiExperimentResponse,
  ApiProjectResponse,
  ApiRunResponse,
} from "../../src/app/types";
import fixture from "./distil-mace-les.json";
import metrics from "./distil-metrics.json";

export const DISTIL_PROJECT_ID = fixture.project.id;

const ISO = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/;

/** Every ISO instant in `value`, moved by `shiftMs`. */
const shift = <T>(value: T, shiftMs: number): T => {
  if (typeof value === "string")
    return (ISO.test(value) ? new Date(Date.parse(value) + shiftMs).toISOString() : value) as T;
  if (Array.isArray(value)) return value.map((item) => shift(item, shiftMs)) as T;
  if (value && typeof value === "object")
    return Object.fromEntries(
      Object.entries(value).map(([key, item]) => [key, shift(item, shiftMs)]),
    ) as T;
  return value;
};

export interface DistilSeed {
  project: ApiProjectResponse;
  experiments: ApiExperimentResponse[];
  runs: ApiRunResponse[];
}

/** The project, its experiments and runs, with times relative to `now`. */
export const distilSeed = (now: Date = new Date()): DistilSeed => {
  const shiftMs = now.getTime() - Date.parse(fixture.anchor);
  return shift(
    {
      project: fixture.project as ApiProjectResponse,
      experiments: fixture.experiments as unknown as ApiExperimentResponse[],
      runs: fixture.runs as unknown as ApiRunResponse[],
    },
    shiftMs,
  );
};

interface MetricsFixture {
  /** The attempt the series belong to (the run's latest). */
  e: string;
  /** Series key → [step, value] pairs, thinned (teacher MD: every 2000 steps). */
  k: Record<string, number[][]>;
}

/**
 * The run's real metrics WAL (`metrics.mlp.jsonl`) for the attempt that wrote
 * it: the training monitors' F RMSE and the teacher MD densities the project
 * Metrics view draws. Null for a run the export carries no series for.
 */
export const distilMetricsFile = (
  runId: string,
  wall: string,
): { executionId: string; text: string } | null => {
  const entry = (metrics as unknown as Record<string, MetricsFixture>)[runId];
  if (!entry) return null;
  const lines = Object.entries(entry.k).flatMap(([key, points]) =>
    points.map(([step, value]) =>
      JSON.stringify({ t: "scalar", k: key, s: step, w: wall, v: value }),
    ),
  );
  return { executionId: entry.e, text: `${lines.join("\n")}\n` };
};
