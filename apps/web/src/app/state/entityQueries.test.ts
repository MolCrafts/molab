import { describe, expect, it } from "@rstest/core";
import { LIVE_METRICS_INTERVAL_MS, metricsRefetchInterval } from "./entityQueries";

describe("metricsRefetchInterval", () => {
  it("re-reads a queued or running attempt's metrics every ten seconds", () => {
    expect(LIVE_METRICS_INTERVAL_MS).toBe(10_000);
    for (const status of ["queued", "running", "finalizing"]) {
      expect(metricsRefetchInterval(status)).toBe(10_000);
    }
  });

  it("stops once the attempt is sealed", () => {
    for (const status of ["succeeded", "failed", "cancelled", "interrupted", undefined]) {
      expect(metricsRefetchInterval(status)).toBe(false);
    }
  });
});
