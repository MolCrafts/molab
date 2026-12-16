import { describe, expect, it } from "@rstest/core";
import { workflowEditPolicy } from "@/plugins/workflow/workflowEditPolicy";

describe("workflowEditPolicy", () => {
  it("edits document and unbound workflows, and requires a convert before editing code", () => {
    expect(workflowEditPolicy("document")).toEqual({ mode: "edit" });
    expect(workflowEditPolicy(null)).toEqual({ mode: "edit" });
    expect(workflowEditPolicy(undefined)).toEqual({ mode: "edit" });
    expect(workflowEditPolicy("code")).toEqual({ mode: "convert", kind: "code" });
  });
});
