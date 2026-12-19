import { describe, expect, it } from "@rstest/core";
import { isMolabRef, type MolabRefTarget, resolveMolabRef } from "@/lib/molab-ref";

const index = new Map<string, MolabRefTarget>([
  ["molab:project/P1", { kind: "project", label: "PEO", path: "/projects/P1" }],
  ["molab:experiment/E1", { kind: "experiment", label: "Tg", path: "/projects/P1/experiments/E1" }],
  [
    "molab:experiment/E1/run/R1",
    { kind: "run", label: "n=8", path: "/projects/P1/experiments/E1/runs/R1" },
  ],
  [
    "molab:experiment/E2/run/R1",
    { kind: "run", label: "n=8", path: "/projects/P1/experiments/E2/runs/R1" },
  ],
  ["molab:asset/A1", { kind: "asset", label: "traj", path: "/assets/A1" }],
]);

describe("isMolabRef", () => {
  it("accepts only the lower-case molab scheme", () => {
    expect(isMolabRef("molab:project/P1")).toBe(true);
    expect(isMolabRef("MOLAB:x")).toBe(false);
    expect(isMolabRef("https://x")).toBe(false);
    expect(isMolabRef(undefined)).toBe(false);
  });
});

describe("resolveMolabRef", () => {
  it("resolves an exact ref of any kind with no suffix", () => {
    const run = resolveMolabRef("molab:experiment/E2/run/R1", index);
    expect(run?.path).toBe("/projects/P1/experiments/E2/runs/R1");
    expect(run?.rest).toBe("");
    expect(resolveMolabRef("molab:experiment/E1", index)?.kind).toBe("experiment");
    expect(resolveMolabRef("molab:asset/A1", index)?.path).toBe("/assets/A1");
  });

  it("keeps an execution or artifact suffix under the owning run", () => {
    const hit = resolveMolabRef("molab:experiment/E1/run/R1/execution/e02", index);
    expect(hit?.kind).toBe("run");
    expect(hit?.ref).toBe("molab:experiment/E1/run/R1");
    expect(hit?.rest).toBe("execution/e02");
    expect(resolveMolabRef("molab:experiment/E1/run/R1/artifact/A7", index)?.rest).toBe(
      "artifact/A7",
    );
  });

  it("rejects a suffix that is not under a known run", () => {
    expect(resolveMolabRef("molab:experiment/E1/run/R9", index)).toBeNull();
    expect(resolveMolabRef("molab:experiment/E1/extra", index)).toBeNull();
    expect(resolveMolabRef("molab:asset/X", index)).toBeNull();
    expect(resolveMolabRef("https://x", index)).toBeNull();
  });
});
