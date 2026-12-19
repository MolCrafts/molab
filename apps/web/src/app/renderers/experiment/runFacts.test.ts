import { describe, expect, it } from "@rstest/core";
import { orderFacts, type RunFacts, runsToRead } from "./runFacts";

const fact = (id: string, finished: number | null, seconds: number | null = null): RunFacts =>
  ({
    run: {} as RunFacts["run"],
    id,
    label: id,
    jobId: "",
    kind: null,
    system: null,
    status: "succeeded",
    attempts: 1,
    seconds,
    finished,
    open: false,
  }) as RunFacts;

describe("orderFacts", () => {
  it("puts empty values last both ways, and keeps the comparator consistent", () => {
    const rows = [fact("a", 1), fact("b", null), fact("c", 3), fact("d", null)];
    expect(orderFacts(rows, "finished", true, () => null).map((r) => r.id)).toEqual([
      "c",
      "a",
      "b",
      "d",
    ]);
    expect(orderFacts(rows, "finished", false, () => null).map((r) => r.id)).toEqual([
      "a",
      "c",
      "b",
      "d",
    ]);
  });
});

describe("runsToRead", () => {
  const rows = Array.from({ length: 40 }, (_, i) =>
    fact(`r${String(i).padStart(2, "0")}`, i, 40 - i),
  );

  it("reads the first rows in the order shown", () => {
    expect(runsToRead(rows, { key: "finished", desc: true }, 3)).toEqual(["r39", "r38", "r37"]);
    expect(runsToRead(rows, { key: "duration", desc: true }, 3)).toEqual(["r00", "r01", "r02"]);
  });

  it("reads by Finished when the table is sorted by the metric itself", () => {
    expect(runsToRead(rows, { key: "metric", desc: false }, 2)).toEqual(["r39", "r38"]);
  });

  it("reads only rows that are shown", () => {
    expect(runsToRead(rows.slice(0, 2), { key: "run", desc: false }, 30)).toEqual(["r00", "r01"]);
    expect(runsToRead([], { key: "run", desc: false }, 30)).toEqual([]);
  });
});
