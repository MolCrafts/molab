import { describe, expect, it } from "@rstest/core";
import { attempt, grid, run } from "./__fixtures__/runs";
import { varyingAxes } from "./experimentRuns";
import { heatmapLayout } from "./runHeatmap";

const layoutOf = (runs: ReturnType<typeof grid>) => {
  const [first, second] = varyingAxes(runs);
  if (!first || !second) throw new Error("the fixture varies two parameters");
  return heatmapLayout(runs, first, second);
};

describe("heatmapLayout", () => {
  it("puts the axis with more values across and one cell per combination", () => {
    const layout = layoutOf(grid());
    expect(layout.columnKey).toBe("alpha");
    expect(layout.rowKey).toBe("mode");
    expect(layout.columns).toEqual(["1", "2", "10"]);
    expect(layout.rows).toEqual(["a", "b"]);
    expect(layout.cells.map((row) => row.map((cell) => cell.runIds))).toEqual([
      [["r-1-a"], ["r-2-a"], ["r-10-a"]],
      [["r-1-b"], ["r-2-b"], ["r-10-b"]],
    ]);
    expect(layout.unplaced).toBe(0);
  });

  it("leaves a combination with no run empty", () => {
    const layout = layoutOf(grid().filter((item) => item.id !== "r-2-b"));
    expect(layout.cells[1]?.[1]).toMatchObject({ runIds: [], status: null, title: null });
  });

  it("colours a cell by its run's latest status and marks an earlier stopped attempt", () => {
    const runs = grid().map((item) =>
      item.id === "r-1-a"
        ? run(item.id, item.parameters, [attempt("e01", "cancelled"), attempt("e02", "succeeded")])
        : item.id === "r-2-a"
          ? run(item.id, item.parameters, [attempt("e01", "failed")])
          : item,
    );
    const [first, second] = layoutOf(runs).cells[0] ?? [];
    expect(first).toMatchObject({ status: "succeeded", retried: true });
    expect(second).toMatchObject({ status: "failed", retried: false });
  });

  it("shows the status that most needs a look when replicates share a cell", () => {
    const runs = [
      ...grid(),
      run("r-1-a-again", { alpha: 1, mode: "a", steps: 100 }, [attempt("e01", "failed")]),
    ];
    const cell = layoutOf(runs).cells[0]?.[0];
    expect(cell?.status).toBe("failed");
    expect(cell?.runIds).toEqual(["r-1-a-again", "r-1-a"]);
  });

  it("counts a run that is not on both axes instead of placing it", () => {
    const layout = layoutOf([...grid(), run("loose", { alpha: 1 })]);
    expect(layout.unplaced).toBe(1);
    expect(layout.cells.flat().flatMap((cell) => cell.runIds)).not.toContain("loose");
  });
});
