/**
 * The project Metrics surface: saved views (`config.metrics_views`) and the
 * metric readers ingest runs (`/projects/{p}/readers`). distil-mace-les
 * carries the "PEO size scan" view and the five readers of the Readers
 * frame; every other project starts with no views and the built-in reader.
 */
import { HttpResponse, http } from "msw";
import type { MetricReaderRow } from "../../src/api/generated/models/MetricReaderRow";
import type { MetricReaderTestResponse } from "../../src/api/generated/models/MetricReaderTestResponse";
import type { MetricsView } from "../../src/api/generated/models/MetricsView";
import { getProject } from "../db";
import { DISTIL_PROJECT } from "../db/distilMaceLesData";
import { workspaceRoute } from "./workspaceRoute";

const BASE = "/api/projects/:projectId";

const MLP_READER: MetricReaderRow = {
  name: "mlp_jsonl",
  kind: "builtin",
  source: "molpy.io.mlp_jsonl:MlpJsonlMetricReader",
  format: "mlp_jsonl",
  patterns: ["**/*.mlp.jsonl"],
  matched: 0,
  sniffFailed: 0,
  error: null,
};

const DISTIL_VIEWS: MetricsView[] = [
  {
    name: "PEO size scan",
    rowsBy: "system",
    experiments: ["peo-gen0"],
    overlay: { metric: "eval/F_RMSE", unit: "meV/Å", source: "train-monitor" },
    panels: [
      {
        metric: "rho",
        title: "density",
        unit: "g/cm³",
        source: "teacher-md",
        xTitle: "time (ps)",
        xPerStep: 0.001,
      },
      { metric: "F_RMSE", unit: "meV/Å", source: "train-monitor" },
    ],
    sharedX: false,
    planned: ["peo_dp25_n10"],
  },
];

const DISTIL_READERS: MetricReaderRow[] = [
  { ...MLP_READER, matched: 24 },
  {
    name: "tfevents",
    kind: "project",
    source: "work/readers/tfevents.py:TfEventsReader",
    format: "tfevents",
    patterns: ["**/model/events.out.tfevents.*"],
    matched: 406,
    sniffFailed: 0,
    error: null,
  },
  {
    name: "md_log",
    kind: "project",
    source: "work/readers/md_log.py:MdLogReader",
    format: "md_log",
    patterns: ["**/run.log"],
    matched: 61,
    sniffFailed: 42,
    error: null,
  },
  {
    name: "acle",
    kind: "project",
    source: "work/readers/acle.py:AcleSummaryReader",
    format: "acle_summary",
    patterns: ["**/gen*/summary.json"],
    matched: 4,
    sniffFailed: 0,
    error: null,
  },
  {
    name: "gromacs_edr",
    kind: "builtin",
    source: "molpy.io.gromacs:EdrMetricReader",
    format: "gromacs_edr",
    patterns: ["**/*.edr"],
    matched: 0,
    sniffFailed: 0,
    error: null,
  },
];

const RUN_LOG_EXAMPLE =
  "projects/distil-mace-les/experiments/peo-gen0/runs/job=6853500_kind=train-monitor_min_step=100000_system=peo_dp25_n25_tol=0.1_window=50000/executions/e01/run.log";

const DISTIL_TESTS: Record<string, Omit<MetricReaderTestResponse, "name">> = {
  mlp_jsonl: {
    format: "mlp_jsonl",
    matched: 24,
    read: 24,
    unreadable: 0,
    records: 35549,
    series: ["eval/F_RMSE", "eval/F_RMSE_sd", "rho/T250", "rho/T363a", "train/F_RMSE"],
  },
  tfevents: {
    format: "tfevents",
    matched: 406,
    read: 406,
    unreadable: 0,
    records: 81200,
    series: [
      "train/F_RMSE",
      "eval/F_RMSE",
      "train/F_RMSE_sd",
      "eval/F_RMSE_sd",
      "train/E_RMSE_per_atom",
      "eval/E_RMSE_per_atom",
      "eval/E_RMSE_per_atom_sd",
      "speed/steps_per_s_per_seed",
    ],
  },
  md_log: {
    format: "md_log",
    matched: 61,
    read: 19,
    unreadable: 42,
    unreadableExample: { path: RUN_LOG_EXAMPLE, reason: "sniff refused it" },
    records: 95000,
    series: ["temperature", "density", "energy", "time"],
  },
  acle: {
    format: "acle_summary",
    matched: 4,
    read: 4,
    unreadable: 0,
    records: 4,
    series: ["eval/F_RMSE"],
  },
  gromacs_edr: {
    format: "gromacs_edr",
    matched: 0,
    read: 0,
    unreadable: 0,
    records: 0,
    series: [],
  },
};

const views = new Map<string, MetricsView[]>([[DISTIL_PROJECT.id, DISTIL_VIEWS]]);
const readers = new Map<string, MetricReaderRow[]>([[DISTIL_PROJECT.id, DISTIL_READERS]]);

const readersOf = (projectId: string): MetricReaderRow[] => readers.get(projectId) ?? [MLP_READER];

const missing = (projectId: string) =>
  getProject(projectId)
    ? null
    : HttpResponse.json({ detail: `No project ${projectId}` }, { status: 404 });

/** A dry run of a spec: a `*.log` pattern finds the attempt logs, anything else nothing. */
const dryRun = (name: string, patterns: readonly string[]): MetricReaderTestResponse => {
  const logs = patterns.some((pattern) => pattern.endsWith(".log"));
  return logs
    ? { name, ...DISTIL_TESTS.md_log }
    : { name, format: name, matched: 0, read: 0, unreadable: 0, records: 0, series: [] };
};

export const projectMetricsHandlers = [
  http.get(workspaceRoute(`${BASE}/metrics-views`), ({ params }) => {
    const projectId = String(params.projectId);
    return missing(projectId) ?? HttpResponse.json({ views: views.get(projectId) ?? [] });
  }),
  http.put(workspaceRoute(`${BASE}/metrics-views`), async ({ params, request }) => {
    const projectId = String(params.projectId);
    const refused = missing(projectId);
    if (refused) return refused;
    const body = (await request.json()) as { views: MetricsView[] };
    const names = body.views.map((view) => view.name);
    if (new Set(names).size !== names.length)
      return HttpResponse.json({ detail: "two views share a name" }, { status: 422 });
    views.set(projectId, body.views);
    return HttpResponse.json({ views: body.views });
  }),
  http.get(workspaceRoute(`${BASE}/readers`), ({ params }) => {
    const projectId = String(params.projectId);
    return missing(projectId) ?? HttpResponse.json({ readers: readersOf(projectId) });
  }),
  http.post(workspaceRoute(`${BASE}/readers/test`), async ({ params, request }) => {
    const refused = missing(String(params.projectId));
    if (refused) return refused;
    const body = (await request.json()) as { name: string; patterns: string[] };
    return HttpResponse.json(dryRun(body.name, body.patterns));
  }),
  http.post(workspaceRoute(`${BASE}/readers`), async ({ params, request }) => {
    const projectId = String(params.projectId);
    const refused = missing(projectId);
    if (refused) return refused;
    const body = (await request.json()) as { name: string; source: string; patterns: string[] };
    const rows = readersOf(projectId);
    if (rows.some((row) => row.kind === "project" && row.name === body.name))
      return HttpResponse.json(
        { detail: `project already has a reader named '${body.name}'` },
        { status: 422 },
      );
    const test = dryRun(body.name, body.patterns);
    const row: MetricReaderRow = {
      name: body.name,
      kind: "project",
      source: body.source,
      format: body.name,
      patterns: body.patterns,
      matched: test.matched ?? 0,
      sniffFailed: test.unreadable ?? 0,
      error: null,
    };
    readers.set(projectId, [...rows, row]);
    return HttpResponse.json(row, { status: 201 });
  }),
  http.post(workspaceRoute(`${BASE}/readers/:name/test`), ({ params }) => {
    const projectId = String(params.projectId);
    const name = String(params.name);
    const row = readersOf(projectId).find((item) => item.name === name);
    if (!row) return HttpResponse.json({ detail: `no reader ${name}` }, { status: 404 });
    const known = projectId === DISTIL_PROJECT.id ? DISTIL_TESTS[name] : undefined;
    return HttpResponse.json(known ? { name, ...known } : dryRun(name, row.patterns ?? []));
  }),
  http.delete(workspaceRoute(`${BASE}/readers/:name`), ({ params }) => {
    const projectId = String(params.projectId);
    const name = String(params.name);
    const rows = readersOf(projectId);
    if (!rows.some((row) => row.kind === "project" && row.name === name))
      return HttpResponse.json({ detail: `no reader ${name}` }, { status: 404 });
    readers.set(
      projectId,
      rows.filter((row) => !(row.kind === "project" && row.name === name)),
    );
    return new HttpResponse(null, { status: 204 });
  }),
];
