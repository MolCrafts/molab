import { describe, expect, it } from "@rstest/core";

import { formatScalar } from "./scalar-format";

describe("formatScalar", () => {
  it("auto prints significant figures with thin-space groups", () => {
    expect(formatScalar(0.00012, { notation: "auto", significantDigits: 4 })).toBe("0.00012");
    expect(formatScalar(12345, { notation: "auto", significantDigits: 4 })).toBe("12\u2009350");
    expect(formatScalar(132.4)).toBe("132");
    expect(formatScalar(303.5, { notation: "auto", significantDigits: 4 })).toBe("303.5");
  });

  it("scientific notation always uses exponential form", () => {
    expect(formatScalar(303.537, { notation: "scientific", significantDigits: 4 })).toBe(
      "3.035e+2",
    );
  });

  it("decimal notation honours significant digits", () => {
    expect(formatScalar(1.23456, { notation: "decimal", significantDigits: 3 })).toBe("1.23");
  });
});
