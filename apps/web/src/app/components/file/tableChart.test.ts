import { describe, expect, it } from "@rstest/core";
import { parseTablePreview } from "@/app/assets/tablePreview";
import { numericColumns, sharedColumns, tableLines } from "./tableChart";

const source = (key: string, text: string) => ({
  key,
  label: key,
  table: parseTablePreview(text, "a.csv", 100),
});
const color = (index: number) => `c${index}`;

describe("table charts", () => {
  it("offer only the columns that are numbers throughout", () => {
    const { table } = source("a", "lag,name,msd,empty\n0,x,0.1,\n1,y,,\n2,3,0.5,\n");
    expect(numericColumns(table)).toEqual(["lag", "msd"]);
  });

  it("compare several files on the columns they all have", () => {
    const sources = [source("a", "r,g,h\n1,2,3\n"), source("b", "r,g\n1,5\n")];
    expect(sharedColumns(sources)).toEqual(["r", "g"]);
    const { lines, rows } = tableLines(sources, "r", ["g"], color, 1);
    expect(lines.map(({ label, dash }) => [label, dash])).toEqual([
      ["a", 0],
      ["b", 1],
    ]);
    expect(rows.map((row) => [row.x, row.y, row.color])).toEqual([
      [1, 2, "c0"],
      [1, 5, "c1"],
    ]);
  });

  it("leave a gap for a blank cell and drop a line with no points", () => {
    const { lines, rows } = tableLines(
      [source("a", "t,p,q\n0,1,\n1,,\n2,3,\n")],
      "t",
      ["p", "q"],
      color,
      6,
    );
    expect(lines.map((line) => line.label)).toEqual(["p"]);
    expect(rows.map((row) => [row.x, row.y])).toEqual([
      [0, 1],
      [2, 3],
    ]);
  });
});
