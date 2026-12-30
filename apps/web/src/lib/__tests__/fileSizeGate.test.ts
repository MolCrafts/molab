import { describe, expect, it } from "@rstest/core";
import {
  canAutoLoad,
  FULL_LOAD_MAX_BYTES,
  fileSizeGate,
  WINDOW_BYTES,
  windowForDecision,
} from "@/lib/fileSizeGate";

describe("fileSizeGate", () => {
  it("loads empty, small and exactly-at-threshold files in full", () => {
    // Boundary is inclusive — a file of exactly the cap is still one request.
    for (const size of [0, 1024, FULL_LOAD_MAX_BYTES]) {
      expect(fileSizeGate(size)).toEqual({ kind: "full" });
    }
  });

  it("flags a file over the threshold with a human size and a bounded window", () => {
    expect(fileSizeGate(FULL_LOAD_MAX_BYTES + 1).kind).toBe("oversized");
    expect(fileSizeGate(5 * 1024 * 1024 * 1024)).toEqual({
      kind: "oversized",
      sizeBytes: 5 * 1024 * 1024 * 1024,
      sizeLabel: "5.0 GB",
      windowBytes: WINDOW_BYTES,
    });
    // Otherwise "load anyway" would be a bigger request than the one refused.
    expect(WINDOW_BYTES).toBeLessThan(FULL_LOAD_MAX_BYTES);
  });

  it("treats a missing, non-finite or negative size as unknown rather than oversized", () => {
    // A bad value must not silently block the viewer; the server still caps.
    for (const size of [null, undefined, Number.NaN, Number.POSITIVE_INFINITY, -1]) {
      expect(fileSizeGate(size).kind).toBe("unknown");
    }
  });
});

describe("canAutoLoad", () => {
  it("permits small and unknown sizes, refuses oversized", () => {
    expect(canAutoLoad(10)).toBe(true);
    expect(canAutoLoad(null)).toBe(true);
    expect(canAutoLoad(FULL_LOAD_MAX_BYTES + 1)).toBe(false);
  });
});

describe("windowForDecision", () => {
  it("returns no window for a full or unknown file", () => {
    expect(windowForDecision(fileSizeGate(10))).toBeUndefined();
    expect(windowForDecision(fileSizeGate(null))).toBeUndefined();
  });

  it("defaults an oversized file to a head window and honours a tail request for logs", () => {
    const oversized = fileSizeGate(FULL_LOAD_MAX_BYTES + 1);
    expect(windowForDecision(oversized)).toEqual({ mode: "head", maxBytes: WINDOW_BYTES });
    expect(windowForDecision(oversized, "tail")).toEqual({ mode: "tail", maxBytes: WINDOW_BYTES });
  });
});
