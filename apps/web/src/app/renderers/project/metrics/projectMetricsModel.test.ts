import { describe, expect, it } from "@rstest/core";
import type { SeriesRead } from "@/app/renderers/metrics/metricGroups";
import type { WorkspaceRunRow } from "@/app/runs/types";
import { metricsRunsOf, projectGroups, shareAmongExperiments } from "./projectMetricsModel";

const run = (
  id: string,
  experiment: string,
  parameters: Record<string, unknown>,
  statuses: string[] = ["succeeded"],
): WorkspaceRunRow =>
  ({
    id,
    name: id,
    projectId: "p",
    experimentId: experiment,
    experimentName: experiment,
    parameters,
    executions: statuses.map((status, index) => ({
      executionId: `e0${index + 1}`,
      status,
      createdAt: `2026-12-1${index}T10:00:00Z`,
      finishedAt: null,
    })),
  }) as unknown as WorkspaceRunRow;

const ended = (y: number): SeriesRead => ({
  series: [{ key: "pressure", group: "", points: [{ step: 9, wall: 9, y }], latest: y }],
});

const ROWS = [
  run("a", "size", { n: 100, seed: 1 }),
  run("b", "size", { n: 100, seed: 2 }),
  run("c", "size", { n: 200, seed: 1 }),
  run("d", "heat", { temperature: 1 }),
  run("e", "heat", { temperature: 2 }),
];
const READS = new Map(
  Object.entries({ a: 1, b: 3, c: 4, d: 10, e: 20 }).map(([id, y]) => [id, ended(y)]),
);

describe("metricsRunsOf", () => {
  it("reads the latest attempt that succeeded, else the latest", () => {
    const rows = [
      run("x", "size", {}, ["succeeded", "failed"]),
      run("y", "size", {}, ["failed", "running"]),
      run("z", "size", {}, []),
    ];
    expect(metricsRunsOf(rows).map((item) => [item.id, item.attempt.executionId])).toEqual([
      ["x", "e01"],
      ["y", "e02"],
    ]);
  });
});

describe("projectGroups", () => {
  const runs = metricsRunsOf(ROWS);

  it("draws each experiment against what it sweeps, repeats as one point", () => {
    const [group] = projectGroups(runs, READS, { by: "metric", sharedY: false, mode: "light" });
    expect(group?.charts.map((chart) => [chart.title, chart.panel.x])).toEqual([
      ["size", "n"],
      ["heat", "temperature"],
    ]);
    const line = group?.charts[0]?.panel.lines[0];
    expect(line?.series.points.map((point) => [point.step, point.y])).toEqual([
      [100, 2],
      [200, 4],
    ]);
    expect(line?.series.spread?.map((point) => point.step)).toEqual([100]);
  });

  it("puts reported results before the ends of curves, the last task's first", () => {
    const curve = (key: string, task: string) => ({
      key,
      task,
      group: "",
      points: [1, 2].map((y) => ({ step: y, wall: y, y })),
      latest: 2,
    });
    const read: SeriesRead = {
      series: [
        curve("volume", "melt"),
        curve("energy", "produce"),
        { ...curve("diffusion", "analyse"), points: [{ step: 0, wall: 0, y: 2 }] },
      ],
      order: ["volume", "energy", "diffusion"],
    };
    const reads = new Map(runs.map((item) => [item.id, read]));
    const groups = projectGroups(runs, reads, { by: "metric", sharedY: false, mode: "light" });
    expect(groups.map((group) => group.title)).toEqual(["diffusion", "energy", "volume"]);
  });

  it("shares one y range that holds every experiment's error bars", () => {
    const [group] = projectGroups(runs, READS, { by: "metric", sharedY: true, mode: "light" });
    const ranges = group?.charts.map((chart) => chart.axes?.y) ?? [];
    expect(ranges[0]).toEqual(ranges[1]);
    expect(ranges[0]?.[0]).toBeCloseTo(2 - Math.SQRT2);
    expect(ranges[0]?.[1]).toBe(20);
  });
});

describe("shareAmongExperiments", () => {
  it("takes from every experiment before a second from any", () => {
    const shared = shareAmongExperiments(metricsRunsOf(ROWS), 3);
    expect(new Set(shared.map((item) => item.run.experimentId))).toEqual(new Set(["size", "heat"]));
    expect(shared).toHaveLength(3);
  });
});
