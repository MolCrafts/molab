import { describe, expect, it } from "@rstest/core";
import { milestoneTally, workItemTally } from "./projectOverviewModel";

const milestone = (hostPath: string, status: string) => ({ cls: "Milestone", status, hostPath });

describe("project documents", () => {
  it("counts met milestones and done checklist items, null without any", () => {
    const docs = [
      milestone("projects/p", "met"),
      milestone("projects/p", "open"),
      { cls: "Todo", items: { open: 2, done: 3, blocked: 1 } },
      { cls: "Goal", status: "met" },
    ];
    expect(milestoneTally(docs)).toEqual({ done: 1, total: 2 });
    expect(workItemTally(docs)).toEqual({ done: 3, total: 6 });
    expect(milestoneTally([])).toBeNull();
    expect(workItemTally([])).toBeNull();
  });
});
