import { describe, expect, it } from "@rstest/core";
import { liveIntervalFor, MAX_LIVE_INTERVAL_MS, metricsStaleTime } from "./useRunSeries";

const FINISHED = "2026-12-11T18:13:00Z";
const at = (iso: string) => Date.parse(iso);

describe("metricsStaleTime", () => {
  it("never expires a read taken after the attempt finished", () => {
    expect(metricsStaleTime(FINISHED, "succeeded", at("2026-12-18T10:00:00Z"))).toBe(
      Number.POSITIVE_INFINITY,
    );
  });

  it("re-reads at once a read taken while the attempt still ran", () => {
    // Read at 12:00 while running; the attempt finished at 18:13.
    expect(metricsStaleTime(FINISHED, "succeeded", at("2026-12-11T12:00:00Z"))).toBe(0);
  });

  it("keeps a running attempt's read for a minute, and an unknown end at none", () => {
    expect(metricsStaleTime(null, "running", Date.now())).toBe(60_000);
    expect(metricsStaleTime(null, "succeeded", Date.now())).toBe(0);
    expect(metricsStaleTime("not a date", "failed", Date.now())).toBe(0);
  });
});

describe("liveIntervalFor", () => {
  it("shares one refresh budget among live runs, up to two minutes", () => {
    expect(liveIntervalFor(0)).toBe(10_000);
    expect(liveIntervalFor(1)).toBe(10_000);
    expect(liveIntervalFor(5)).toBe(50_000);
    expect(liveIntervalFor(100)).toBe(MAX_LIVE_INTERVAL_MS);
  });
});
