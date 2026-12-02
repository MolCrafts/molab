import { describe, expect, it } from "@rstest/core";
import { nodeProgress } from "./node-progress";

describe("Knowledge Map progress", () => {
  it("counts task checkboxes outside fenced examples", () => {
    const body = ["- [x] measured", "- [ ] validate", "```md", "- [x] example", "```"].join("\n");
    expect(nodeProgress({ cls: "Goal", body })).toMatchObject({ phase: "partial", fraction: 0.5 });
  });
  it("shows completed work even when another task is blocked", () => {
    const items = [{ status: "done" }, { status: "blocked" }];
    expect(nodeProgress({ cls: "Todo", fields: { items }, body: "" })).toMatchObject({
      phase: "blocked",
      fraction: 0.5,
    });
  });
  it.each([
    ["running", "running"],
    ["failed", "failed"],
    ["succeeded", "complete"],
  ])("uses the %s linked run state", (status, phase) => {
    const card = { kind: "run", id: "r", status, title: "r" };
    expect(nodeProgress({ cls: "Report", body: "", cards: [card, card] })).toMatchObject({
      phase,
      label: expect.stringContaining("/1 linked runs"),
    });
  });
  it("gives an explicit missed milestone precedence over completed evidence", () => {
    expect(
      nodeProgress({
        cls: "Milestone",
        fields: { status: "missed" },
        body: "",
        cards: [{ kind: "run", title: "r", id: "r", status: "succeeded" }],
      })?.phase,
    ).toBe("failed");
    expect(nodeProgress({ cls: "Literature", body: "" })).toBeUndefined();
  });
});
