import { describe, expect, it } from "@rstest/core";
import { tableSeries } from "./table-series";

describe("tableSeries", () => {
  it("draws every numeric column against the first", () => {
    const [g, error, ...rest] = tableSeries(
      "out/rdf.csv",
      "r,g,note,sd\n0.5,0,core,\n1,2.5,peak,0.1\n",
    );
    expect(rest).toHaveLength(0);
    expect(g).toMatchObject({ key: "g", x: "r", latest: 2.5 });
    expect(g?.points.map((point) => [point.step, point.y])).toEqual([
      [0.5, 0],
      [1, 2.5],
    ]);
    // An empty cell is a gap, not a zero.
    expect(error?.points.map((point) => [point.step, point.y])).toEqual([[1, 0.1]]);
  });

  it("keeps the first row of a table without a header", () => {
    const [column] = tableSeries("a.tsv", "0\t1\n1\t2\n");
    expect(column?.points).toHaveLength(2);
  });

  it("draws nothing when the first column is not numbers", () => {
    expect(tableSeries("a.csv", "name,value\nalpha,1\nbeta,2\n")).toEqual([]);
  });
});
