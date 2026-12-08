import { describe, expect, it } from "@rstest/core";
import type { MetricRecordSample } from "@/lib/contribution-types";
import type { SourceRead } from "@/plugins/molplot/read-metrics";
import {
  defaultMetricState,
  metricFacets,
  metricItems,
  metricValue,
  replicateBars,
  replicatesOf,
  reportedTaskProgress,
} from "./runMetrics";

const source = (path: string, records: MetricRecordSample[]): SourceRead => ({
  path,
  format: "f",
  label: "F",
  revision: 1,
  tailable: false,
  records,
});

const scalar = (
  k: string,
  s: number | undefined,
  v: number,
  task?: string,
): MetricRecordSample => ({
  t: "scalar",
  k,
  ...(s === undefined ? {} : { s }),
  v,
  ...(task ? { tags: { task } } : {}),
});

const sources = [
  source("out/md/log.txt", [
    scalar("temp", 0, 300, "md"),
    scalar("temp", 10, 301, "md"),
    scalar("press", 0, 1, "md"),
    scalar("press", 10, 2, "md"),
    scalar("atoms", undefined, 64),
  ]),
  source("metrics.jsonl", [scalar("temp", 0, 299), scalar("temp", 5, 300)]),
];

it("keeps the last explicit valid step/total per task, including zero progress", () => {
  const sample = (task: string, s: number, total?: number) => ({
    ...scalar("density", s, 1),
    tags: { task, progress_total: total },
  });
  const progress = reportedTaskProgress([
    sample("md", 0, 100),
    sample("waiting", 0, 30),
    sample("md", 64, 100),
    sample("md", 1001, 100),
    sample("other", 2000),
    sample("empty", 0, 0),
    sample("", 3, 5),
    sample("bad", NaN, 5),
  ]);
  expect([...progress]).toEqual([
    ["md", { current: 64, total: 100 }],
    ["waiting", { current: 0, total: 30 }],
  ]);
});

describe("metricItems", () => {
  const items = metricItems({ rmse: 0.5, ok: true, nested: { a: 1 }, note: "fine" }, sources);

  it("lists scalar results first, then what the readers found, one item each", () => {
    expect(items.map((item) => [item.label, item.kind, item.source])).toEqual([
      ["rmse", "scalar", "results"],
      ["ok", "scalar", "results"],
      ["note", "scalar", "results"],
      ["atoms", "scalar", "log.txt"],
      ["press", "series", "log.txt"],
      ["temp · log.txt", "series", "log.txt"],
      ["temp · metrics.jsonl", "series", "metrics.jsonl"],
    ]);
    expect(new Set(items.map((item) => item.id)).size).toBe(items.length);
  });

  it("groups by kind and facets by kind, source file and task", () => {
    expect(items.every((item) => item.group === item.kind)).toBe(true);
    expect(items.find((item) => item.metric === "press")?.facets).toEqual({
      kind: "series",
      source: "log.txt",
      task: "md",
    });
    expect(metricFacets(items).map((facet) => [facet.label, facet.values.length])).toEqual([
      ["kind", 2],
      ["source file", 3],
      ["task", 1],
    ]);
  });

  it("shows a scalar's value and a series' point count", () => {
    expect(items.map(metricValue)).toEqual([
      "0.5",
      "true",
      "fine",
      "64",
      "2 points",
      "2 points",
      "2 points",
    ]);
  });

  it("ticks every scalar and the first few series by default", () => {
    const state = defaultMetricState(items, 2);
    expect(state.hidden).toEqual([items[6]?.id]);
    expect(defaultMetricState(items).hidden).toEqual([]);
  });

  it("lists nothing when the attempt has neither results nor metric files", () => {
    expect(metricItems(undefined, [])).toEqual([]);
  });
});

describe("replicates", () => {
  const self = {
    id: "r1",
    title: "r1",
    parameters: { field: 6, seed: 1 },
    status: "succeeded",
    results: { rmse: 0.5 },
  };
  const siblings = [
    self,
    {
      id: "r2",
      title: "r2",
      parameters: { field: 6, seed: 2 },
      status: "succeeded",
      results: { rmse: 0.7 },
    },
    { id: "r3", title: "r3", parameters: { field: 6, seed: 3 }, status: "failed", results: null },
    {
      id: "r4",
      title: "r4",
      parameters: { field: 7, seed: 1 },
      status: "succeeded",
      results: { rmse: 0.9 },
    },
    {
      id: "r5",
      title: "r5",
      parameters: { field: 7, seed: 2 },
      status: "succeeded",
      results: { rmse: 1 },
    },
  ];
  const rmse = metricItems({ rmse: 0.5 }, [])[0];

  it("are the siblings that differ from this run in one parameter, the most populated one", () => {
    const set = replicatesOf(self, siblings);
    expect(set?.axisKey).toBe("seed");
    expect(set?.runs.map((run) => run.id)).toEqual(["r2", "r3"]);
    expect(replicatesOf(self, [self])).toBeNull();
  });

  it("draw this run's scalar beside the replicates that report it", () => {
    if (!rmse) throw new Error("no item");
    const bars = replicateBars(rmse, self, replicatesOf(self, siblings));
    expect(bars?.map((bar) => [bar.key, bar.value])).toEqual([
      ["r1", 0.5],
      ["r2", 0.7],
    ]);
    expect(bars?.[0]?.label).toContain("this run");
  });

  it("leave a scalar alone when no replicate reports it", () => {
    if (!rmse) throw new Error("no item");
    expect(replicateBars(rmse, self, null)).toBeNull();
    expect(
      replicateBars(rmse, self, {
        axisKey: "seed",
        runs: [siblings[2] as (typeof siblings)[number]],
      }),
    ).toBeNull();
    const text = metricItems({ note: "fine" }, [])[0];
    expect(text && replicateBars(text, self, replicatesOf(self, siblings))).toBeNull();
  });
});
