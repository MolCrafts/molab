import { describe, expect, it } from "@rstest/core";

import { normalizeSeries } from "./normalize";

describe("normalizeSeries", () => {
  it("divides by the first finite non-zero value, skipping a leading zero", () => {
    expect(normalizeSeries([0, 2, 4], "first")).toEqual([0, 1, 2]);
  });

  it("maps onto 0..1 under minmax, and to 0 for a flat series", () => {
    expect(normalizeSeries([10, 20, 30], "minmax")).toEqual([0, 0.5, 1]);
    expect(normalizeSeries([5, 5], "minmax")).toEqual([0, 0]);
  });
});
