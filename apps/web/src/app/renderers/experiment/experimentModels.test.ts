import { describe, expect, it } from "@rstest/core";
import type { RunSummary } from "@/app/types";
import type { ScalarSeries } from "@/plugins/molplot/scalar-series";
import { attempt, run } from "./__fixtures__/runs";
import { attentionCause, rerunOutcome } from "./attentionCause";
import { checkCompareSelection, comparedRunIds, compareInMetricsPath } from "./compareInMetrics";
import {
  defaultColorBy,
  defaultKind,
  panelKeys,
  parameterDiff,
  parameterDiffSentence,
} from "./experimentMetricsModel";
import { attentionModel, factsOf, outcomeSegments, readouts } from "./experimentOverviewModel";
import { parametersModel } from "./experimentParamsModel";
import type { RunSeries } from "./runSeriesModel";

const NOW = Date.parse("2026-12-18T12:00:00Z");

const monitor = (job: string, system: string, status: string, extra: Partial<RunSummary> = {}) =>
  run(
    `m-${job}`,
    { job, kind: "train-monitor", system, min_step: 1000000, tol: 0.1 },
    [attempt("e01", status, "2026-12-17T08:00:00Z", "2026-12-17T10:00:00Z")],
    extra,
  );

const series = (key: string, steps: number[], ys: number[]): ScalarSeries => ({
  key,
  group: "",
  points: steps.map((step, index) => ({ step, wall: index, y: ys[index] ?? 0 })),
  latest: ys.at(-1) ?? 0,
});

describe("compareInMetrics", () => {
  it("puts the compared runs in the experiment's Metrics URL and reads them back", () => {
    const path = compareInMetricsPath({ projectId: "p", experimentId: "e" }, ["a", "b", "a"]);
    expect(path).toBe("/projects/p/experiments/e/metrics?compare=a%2Cb");
    expect(comparedRunIds(new URLSearchParams(path.split("?")[1]))).toEqual(["a", "b"]);
    expect(compareInMetricsPath({ projectId: "p", experimentId: "e" }, [])).toBe(
      "/projects/p/experiments/e/metrics",
    );
  });

  it("needs two runs of one experiment, and names both experiments when not", () => {
    const a = monitor("6852172", "peo_dp5_n4", "succeeded");
    const b = monitor("6852861", "peo_dp25_n4", "succeeded");
    const c = { ...monitor("6761217", "gen0", "succeeded"), experimentId: "g" };
    expect(checkCompareSelection([a], () => "")).toEqual({
      ok: false,
      reason: "Tick at least two runs to compare them.",
    });
    expect(checkCompareSelection([a, b], () => "")).toMatchObject({
      ok: true,
      ref: { projectId: "p", experimentId: "e" },
      runIds: ["m-6852172", "m-6852861"],
    });
    const refused = checkCompareSelection([a, c], (id) => (id === "e" ? "peo-gen0" : "gen0"));
    expect(refused.ok).toBe(false);
    expect(!refused.ok && refused.reason).toMatch(
      /^Compare overlays runs in one experiment's Metrics\. The selection spans peo-gen0 \(.*6852172\) and gen0 \(.*6761217\)\. Keep runs from one experiment\.$/,
    );
  });
});

describe("experimentOverviewModel", () => {
  const runs = [
    monitor("1", "a", "succeeded"),
    monitor("2", "a", "failed", {
      attention: "open",
      supersededBy: { runId: "m-1", status: "succeeded" },
    }),
    monitor("3", "b", "interrupted", { attention: "open" }),
    monitor("4", "b", "failed", {
      attention: "resolved",
      resolution: { executionId: "e01", resolvedAt: "2026-12-18T09:00:00Z", resolvedBy: "you" },
    }),
  ];
  const facts = factsOf(runs, NOW);

  it("keeps a superseded run open until it is resolved", () => {
    const model = attentionModel(facts);
    expect(model.open.map((item) => item.facts.id)).toEqual(["m-3"]);
    expect(model.superseded.map((item) => item.facts.id)).toEqual(["m-2"]);
    expect(model.superseded[0]?.rerun?.runId).toBe("m-1");
    expect(model.resolved.map((item) => item.facts.id)).toEqual(["m-4"]);
    expect(model.openCount).toBe(2);
  });

  it("counts runs by status in the vocabulary's order", () => {
    expect(outcomeSegments(facts)).toEqual([
      { status: "interrupted", count: 1 },
      { status: "failed", count: 2 },
      { status: "succeeded", count: 1 },
    ]);
  });

  it("reads four readouts", () => {
    expect(readouts(facts).map((tile) => tile.label)).toEqual([
      "Runs",
      "Now",
      "Wall time",
      "Last activity",
    ]);
  });
});

describe("experimentMetricsModel", () => {
  const facts = factsOf(
    [
      monitor("1", "peo_dp5_n4", "succeeded"),
      monitor("2", "peo_dp25_n4", "succeeded"),
      run("t", { job: "9", kind: "test-eval" }),
    ],
    NOW,
  );

  it("draws eval metrics first and drops the train curve an eval one shadows", () => {
    const runs: RunSeries[] = [
      {
        id: "a",
        label: "a",
        color: "",
        series: [
          series("train/loss", [0, 10], [2, 1]),
          series("train/f_rmse", [0, 10], [3, 2]),
          series("eval/f_rmse", [0, 10], [4, 3]),
          series("eval/f_rmse_sd", [0, 10], [0.1, 0.1]),
          series("final", [10], [1]),
        ],
      },
    ];
    expect(panelKeys(runs)).toEqual(["eval/f_rmse", "train/loss"]);
  });

  it("colours by the parameter that varies and narrows to the commonest kind", () => {
    expect(defaultColorBy(facts.slice(0, 2))).toBe("system");
    expect(defaultKind(facts)).toBe("train-monitor");
    expect(defaultKind(facts.slice(0, 2))).toBeNull();
  });

  it("says which parameters differ between the compared runs", () => {
    expect(parameterDiffSentence(parameterDiff(facts.slice(0, 2), "system"))).toBe(
      "Parameters that differ: system, job. Same kind, min_step and tol.",
    );
  });
});

describe("experimentParamsModel", () => {
  it("splits parameters, a job identifier and keys set on one run", () => {
    const facts = factsOf(
      [
        monitor("1", "a", "succeeded"),
        monitor("2", "b", "failed"),
        monitor("3", "b", "succeeded"),
        run("t", { job: "9", kind: "test-eval", hardware: "gh200" }),
      ],
      NOW,
    );
    const model = parametersModel(facts);
    expect(model.parameters.map((row) => row.key)).toEqual(["kind", "system", "min_step", "tol"]);
    const system = model.parameters.find((row) => row.key === "system");
    expect(system?.tags.map((tag) => [tag.text, tag.count])).toEqual([
      ["b", 2],
      ["a", 1],
    ]);
    expect(system?.scope).toBe("3 runs, not set on 1");
    expect(model.parameters.find((row) => row.key === "tol")?.scope).toBe("3 train-monitor runs");
    expect(model.identifiers[0]).toMatchObject({ key: "job", summary: "4 values across 4 runs" });
    expect(model.single).toMatchObject([{ key: "hardware", text: "gh200" }]);
  });
});

describe("attentionCause", () => {
  it("says a run without an exit status exited, and how long after start", () => {
    const failed = run("f", { job: "1" }, [
      {
        ...attempt("e01", "failed", "2026-12-17T08:00:00Z", "2026-12-17T08:00:14Z"),
        error: { message: "The job ended with no exit status recorded." },
      },
    ]);
    const [fact] = factsOf([failed], NOW);
    expect(attentionCause(fact as never)).toBe(
      "The job exited 14 s after start without recording an exit status. The log may say why.",
    );
  });

  it("says where an interrupted run lost contact, with its last step", () => {
    const lost = run("i", { job: "1" }, [
      {
        ...attempt("e01", "interrupted", "2026-12-17T08:00:00Z", "2026-12-17T12:00:00Z"),
        executor: { host: "n239" },
        error: {
          message: "its directory's heartbeat is 3600s old",
          timestamp: "2026-12-17T12:00:00Z",
        },
      },
    ]);
    const [fact] = factsOf([lost], NOW);
    const seriesOf: RunSeries = {
      id: "i",
      label: "i",
      color: "",
      series: [
        series("train/loss", [0, 75001], [1, 0.5]),
        series("eval/F_RMSE", [0, 70000], [3, 2]),
      ],
    };
    expect(attentionCause(fact as never, seriesOf)).toMatch(
      /^Lost contact after step 75\u2009001 on n239\. Last heartbeat .*; molab marked it interrupted at .*\. Last evaluation: step 70\u2009000\.$/,
    );
    expect(rerunOutcome(fact, "stopped", seriesOf, "eval/F_RMSE")).toMatch(
      /^stopped at step 75\u2009001, eval F RMSE 2/,
    );
  });
});

describe("colour groups past the palette", () => {
  it("orders values naturally, never reuses a colour and dash, and ranks the legend by group", async () => {
    const { colorGroups, metricPanels } = await import("./experimentMetricsModel");
    const dps = [200, 10, 100, 15, 25, 50, 20, 400];
    const runs = dps.map((dp) => run(`r${dp}`, { dp, seed: dp * 7 }));
    const facts = factsOf(runs, NOW);
    const groups = colorGroups(facts, "dp", "light");
    expect(groups.map((group) => group.value)).toEqual([
      "10",
      "15",
      "20",
      "25",
      "50",
      "100",
      "200",
      "400",
    ]);
    const looks = groups.map((group) => `${group.color}/${group.dash}`);
    expect(new Set(looks).size).toBe(groups.length);
    expect(groups[0]?.dash).toBe(0);
    expect(groups.at(-1)?.dash).toBe(1);
    const series: RunSeries[] = runs.map((entry) => ({
      id: entry.id,
      label: entry.id,
      color: "",
      order: ["temp"],
      units: new Map(),
      series: [
        {
          key: "temp",
          points: [
            { x: 0, y: 1 },
            { x: 1, y: 2 },
          ],
        } as unknown as ScalarSeries,
      ],
    }));
    const [panel] = metricPanels(series, facts, groups, {
      comparing: false,
      colorBy: "dp",
      mode: "light",
    });
    expect(panel?.legend.map((item) => item.label)).toEqual(groups.map((group) => group.value));
    expect(panel?.legend.at(-1)?.dash).toBe(1);
  });
});

describe("spreadAcrossGroups", () => {
  it("keeps every group when the runs outnumber the budget", async () => {
    const { spreadAcrossGroups } = await import("./experimentMetricsModel");
    const group = (value: string, n: number) => ({
      value,
      color: "",
      dash: 0,
      runIds: Array.from({ length: n }, (_, i) => `${value}-${i}`),
    });
    // 39 cooling runs: dp 25 has 21 of them, dp 50 three, listed last.
    const groups = [
      group("10", 3),
      group("15", 3),
      group("20", 3),
      group("25", 21),
      group("50", 3),
      group("100", 3),
      group("200", 3),
    ];
    const picked = spreadAcrossGroups(groups, 30);
    expect(picked).toHaveLength(30);
    expect(new Set(picked).size).toBe(30);
    for (const { value } of groups)
      expect(picked.some((id) => id.startsWith(`${value}-`))).toBe(true);
    // Under the budget: every run, in group order.
    expect(spreadAcrossGroups([group("a", 2), group("b", 1)], 30)).toEqual(["a-0", "a-1", "b-0"]);
    expect(spreadAcrossGroups([], 30)).toEqual([]);
  });
});
