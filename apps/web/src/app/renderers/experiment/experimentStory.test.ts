import { describe, expect, it } from "@rstest/core";
import { missingCellCount } from "./experimentStory";

const runs = [
  { timestep_fs: 0.5, driver: "ase" },
  { timestep_fs: 1, driver: "ase" },
  { timestep_fs: 2, driver: "ase" },
  { timestep_fs: 2, driver: "lib_md3" },
  { timestep_fs: 2, driver: "lib_md3" },
  { timestep_fs: 0.5, driver: "lib_md3" },
].map((parameters) => ({ parameters }));

describe("missingCellCount", () => {
  it("counts declared combinations no run has used", () => {
    const space = { timestep_fs: [0.5, 1, 2, 4], driver: ["ase", "lib_md3"] };
    expect(missingCellCount(space, runs)).toBe(8 - 5);
    expect(missingCellCount({}, runs)).toBe(0);
  });
});
