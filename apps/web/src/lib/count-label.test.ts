import { describe, expect, it } from "@rstest/core";

import { countLabel } from "@/lib/count-label";

describe("countLabel", () => {
  it("is singular only for one and takes an explicit plural", () => {
    expect(countLabel(1, "run")).toBe("1 run");
    expect(countLabel(0, "run")).toBe("0 runs");
    expect(countLabel(2, "study", "studies")).toBe("2 studies");
  });
});
