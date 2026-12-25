import { describe, expect, it } from "@rstest/core";
import { RUN_TABS, runTabOf } from "./runTabs";

describe("run tabs", () => {
  it("are Overview, Metrics, Parameters, Files and Attempts; anything else opens Overview", () => {
    expect(RUN_TABS).toEqual(["overview", "metrics", "parameters", "files", "attempts"]);
    for (const tab of RUN_TABS) expect(runTabOf(tab)).toBe(tab);
    // The folded tabs and plugin views are no tabs of their own any more.
    for (const gone of [
      "monitor",
      "artifacts",
      "assets",
      "logs",
      "executions",
      "molplot",
      "molvis",
    ])
      expect(runTabOf(gone)).toBe("overview");
    expect(runTabOf(undefined)).toBe("overview");
  });
});
