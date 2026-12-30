import { describe, expect, it } from "@rstest/core";
import { normalizeTaskGraph } from "./flowgram-document";
import { roundCounts, taskPlace, taskStats } from "./graphFacts";

const journal = (relaxSeconds: number, rounds: number, checked = "completed") =>
  normalizeTaskGraph({
    task_configs: [
      { task_id: "melt", status: "completed", seeded_from: "e01" },
      {
        task_id: "relax",
        status: "completed",
        started_at: "2026-12-20T10:00:00Z",
        finished_at: new Date(
          Date.parse("2026-12-20T10:00:00Z") + relaxSeconds * 1000,
        ).toISOString(),
      },
      { task_id: "check", status: checked },
      { task_id: "report", status: "pending" },
    ],
    links: [
      { source: "melt", target: "relax" },
      { source: "relax", target: "check" },
      { source: "relax", target: "report" },
    ],
    loops: [
      {
        body: ["relax"],
        until: "check",
        on_exit: "report",
        max_iters: 6,
        iterations: Array.from({ length: rounds }, (_, index) => ({ index, status: "completed" })),
      },
    ],
  });

describe("taskPlace", () => {
  it("does not call the loop's return an input, nor an implied link a next task", () => {
    const place = taskPlace(journal(1, 1), "relax");
    expect(place.inputs).toEqual(["melt"]);
    expect(place.next).toEqual(["check"]);
    expect(place.loop?.maxRounds).toBe(6);
  });
});

describe("taskStats", () => {
  const stats = taskStats([journal(2, 1), journal(10, 2), journal(4, 2)]);

  it("takes the median over the runs where the task ran", () => {
    expect(stats.get("relax")).toEqual({ done: 3, median: 4 });
  });

  it("counts a reused result as done but not in the time", () => {
    expect(stats.get("melt")).toEqual({ done: 3, median: null });
  });

  it("does not count a task that has not finished", () => {
    expect(stats.get("report")).toEqual({ done: 0, median: null });
  });
});

describe("roundCounts", () => {
  it("counts runs by the rounds they took, and leaves out a loop still going", () => {
    expect(
      roundCounts([journal(1, 2), journal(1, 1), journal(1, 2), journal(1, 3, "running")], "check"),
    ).toEqual([
      { rounds: 1, runs: 1 },
      { rounds: 2, runs: 2 },
    ]);
  });
});
