import { describe, expect, it } from "@rstest/core";
import { attempt, grid, run } from "./__fixtures__/runs";
import {
  attentionItems,
  definitionOf,
  gridCaption,
  lastActivity,
  overviewTiles,
  runListRows,
  scheduleItems,
  wallTime,
} from "./experimentOverviewModel";
import { varyingAxes } from "./experimentRuns";

const tile = (runs: ReturnType<typeof grid>, key: string, space?: Record<string, unknown>) =>
  overviewTiles(runs, varyingAxes(runs), space).find((entry) => entry.key === key);

describe("overviewTiles", () => {
  it("reads a finished sweep", () => {
    const runs = grid();
    expect(tile(runs, "status")).toMatchObject({
      value: "Succeeded",
      status: "succeeded",
      caption: "all runs finished",
    });
    expect(tile(runs, "progress")).toMatchObject({
      value: "6 of 6",
      unit: "runs",
      caption: "3 × 2 parameter grid",
    });
    // Six attempts of five minutes each.
    expect(tile(runs, "wall")).toMatchObject({ value: "30 m", caption: "median 5 m per run" });
  });

  it("counts only finished runs as progress and names what stopped", () => {
    const runs = [
      run("a", { alpha: 1 }, [attempt("e01", "failed")]),
      run("b", { alpha: 2 }, [attempt("e01", "running", "2026-03-01T12:00:00Z", null)]),
      run("c", { alpha: 3 }, []),
    ];
    expect(tile(runs, "progress")).toMatchObject({
      value: "1 of 3",
      caption: "3 values of alpha",
    });
    expect(tile(runs, "status")).toMatchObject({ status: "failed", caption: "1 failed of 3 runs" });
  });

  it("says what is declared when nothing has run", () => {
    expect(tile([], "status", { alpha: [1, 2] })).toMatchObject({ value: "Planned" });
    expect(tile([], "progress", { alpha: [1, 2] })).toMatchObject({
      value: "0 of 0",
      caption: "2 combinations declared",
    });
    expect(tile([], "wall")?.value).toBe("—");
    expect(tile([], "activity")?.value).toBe("—");
  });
});

describe("gridCaption", () => {
  it("says how many cells of the grid have no run", () => {
    const runs = grid().slice(0, 5);
    expect(gridCaption(varyingAxes(runs), runs.length)).toBe(
      "3 × 2 parameter grid · 1 without a run",
    );
  });

  it("has nothing to say when no parameter varies", () => {
    expect(gridCaption([], 1)).toBeUndefined();
  });
});

describe("wallTime", () => {
  it("sums every finished attempt and skips one still running", () => {
    const runs = [
      run("a", {}, [
        attempt("e01", "failed", "2026-03-01T12:00:00Z", "2026-03-01T12:01:00Z"),
        attempt("e02", "succeeded", "2026-03-01T12:10:00Z", "2026-03-01T12:13:00Z"),
      ]),
      run("b", {}, [attempt("e01", "running", "2026-03-01T12:00:00Z", null)]),
    ];
    expect(wallTime(runs)).toEqual({ total: 240, medianPerRun: 240, runs: 1 });
    expect(wallTime([run("c", {}, [])])).toBeNull();
  });
});

describe("lastActivity", () => {
  it("is the latest instant of any attempt and names its run", () => {
    const runs = [
      run("old", { alpha: 1 }),
      run("new", { alpha: 2 }, [
        attempt("e01", "succeeded", "2026-03-02T08:00:00Z", "2026-03-02T09:00:00Z"),
      ]),
    ];
    expect(lastActivity(runs)).toEqual({ at: "2026-03-02T09:00:00Z", runId: "new", title: "2" });
  });

  it("takes a live attempt's newest task event or metric record, as the run page does", () => {
    const live = {
      ...attempt("e01", "running", "2026-03-02T08:00:00Z", null),
      lastActivityAt: "2026-03-02T08:54:00Z",
    };
    const runs = [run("live", { alpha: 1 }, [live])];
    expect(lastActivity(runs)?.at).toBe("2026-03-02T08:54:00Z");
  });
});

describe("runListRows", () => {
  it("lists the run that started last first and flags a later attempt", () => {
    const rows = runListRows([
      run("first", { alpha: 1 }),
      run("retried", { alpha: 2 }, [
        attempt("e01", "cancelled"),
        attempt("e02", "succeeded", "2026-03-03T08:00:00Z", "2026-03-03T08:02:00Z"),
      ]),
      run("idle", { alpha: 3 }, []),
    ]);
    expect(rows.map((row) => row.id)).toEqual(["retried", "first", "idle"]);
    expect(rows[0]).toMatchObject({ attempt: "e02", retried: true, seconds: 120 });
    expect(rows[1]).toMatchObject({ attempt: "e01", retried: false });
    expect(rows[2]).toMatchObject({ attempt: null, status: "pending", seconds: null });
  });
});

describe("scheduleItems", () => {
  it("draws each run's latest attempt", () => {
    const [item] = scheduleItems([
      run("a", { alpha: 1 }, [
        attempt("e01", "failed", "2026-03-01T10:00:00Z", "2026-03-01T10:01:00Z"),
        attempt("e02", "succeeded", "2026-03-01T12:00:00Z", "2026-03-01T12:05:00Z"),
      ]),
    ]);
    expect(item).toMatchObject({
      id: "a",
      detail: "e02",
      start: Date.parse("2026-03-01T12:00:00Z"),
      end: Date.parse("2026-03-01T12:05:00Z"),
      status: "succeeded",
    });
  });
});

describe("attentionItems", () => {
  it("lists a stopped run first, then a run that needed another attempt", () => {
    const items = attentionItems([
      run("fine", { alpha: 1 }),
      run("retried", { alpha: 2 }, [attempt("e01", "cancelled"), attempt("e02", "succeeded")]),
      run("broken", { alpha: 3 }, [attempt("e01", "failed")], {
        errorMessage: "Out of memory\n  at step 4",
      }),
    ]);
    expect(items).toEqual([
      { key: "broken", title: "3", reason: "e01 failed · Out of memory", status: "failed" },
      {
        key: "retried",
        title: "2",
        reason: "e01 cancelled, e02 succeeded",
        status: "succeeded",
      },
    ]);
  });

  it("is empty when every run got there the first time", () => {
    expect(attentionItems(grid())).toEqual([]);
  });
});

describe("definitionOf", () => {
  it("names what varies, what is constant and the revision", () => {
    const runs = grid();
    expect(definitionOf(runs, varyingAxes(runs))).toEqual({
      varies: [
        { key: "alpha", count: 3 },
        { key: "mode", count: 2 },
      ],
      constant: [{ key: "steps", value: "100" }],
      revisions: ["rev-1"],
    });
  });
});
