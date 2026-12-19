import { describe, expect, it } from "@rstest/core";
import { formatKeyValue } from "./KeyValueTag";

describe("formatKeyValue", () => {
  it("spells every pair one way", () => {
    expect(formatKeyValue("job", "6761217")).toBe("job = 6761217");
    expect(formatKeyValue("kind", "scalar")).toBe("kind = scalar");
  });

  it("is the name alone when there is no value", () => {
    expect(formatKeyValue("alpha")).toBe("alpha");
    expect(formatKeyValue("alpha", "")).toBe("alpha");
    expect(formatKeyValue("alpha", null)).toBe("alpha");
  });
});
