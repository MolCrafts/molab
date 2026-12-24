import { describe, expect, it } from "@rstest/core";
import { naturalCompare, orderFacts, type RunFacts } from "./runFacts";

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
    expect(orderFacts(rows, (row) => row.finished, true).map((r) => r.id)).toEqual([
      "c",
      "a",
      "b",
      "d",
    ]);
    expect(orderFacts(rows, (row) => row.finished, false).map((r) => r.id)).toEqual([
      "a",
      "c",
      "b",
      "d",
    ]);
  });
});

describe("naturalCompare", () => {
  it("reads decimals and grouped digits as the numbers they are", () => {
    const sorted = (names: string[]): string[] => [...names].sort(naturalCompare);
    expect(sorted(["T 1.5", "T 2", "T 1.25", "T 1", "T 0.85"])).toEqual([
      "T 0.85",
      "T 1",
      "T 1.25",
      "T 1.5",
      "T 2",
    ]);
    expect(sorted(["n 2\u2009048", "n 500", "n 10\u2009000", "n"])).toEqual([
      "n",
      "n 500",
      "n 2\u2009048",
      "n 10\u2009000",
    ]);
  });
});
