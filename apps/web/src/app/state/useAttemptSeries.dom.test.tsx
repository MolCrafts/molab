import { afterEach, describe, expect, it, rs } from "@rstest/core";
import { act, cleanup, renderHook } from "@testing-library/react";
import { SERIES_COMMIT_MS, useThrottled } from "./useAttemptSeries";

/**
 * The throttle multi-run views go through: while reads arrive, a chart takes
 * new data at most once a second; once they settle, or when the view moves to
 * another set of runs, it takes the latest at once.
 */

afterEach(() => {
  cleanup();
  rs.useRealTimers();
});

describe("useThrottled", () => {
  it("holds a burst of changes while settling and passes the last one on", () => {
    rs.useFakeTimers();
    const scope = {};
    const { result, rerender } = renderHook(
      ({ value, settling }) => useThrottled(value, settling, SERIES_COMMIT_MS, scope),
      { initialProps: { value: 1, settling: true } },
    );
    expect(result.current).toBe(1);
    rerender({ value: 2, settling: true });
    rerender({ value: 3, settling: true });
    expect(result.current).toBe(1);
    act(() => {
      rs.advanceTimersByTime(SERIES_COMMIT_MS);
    });
    expect(result.current).toBe(3);
  });

  it("passes the value on at once when reads settle", () => {
    rs.useFakeTimers();
    const scope = {};
    const { result, rerender } = renderHook(
      ({ value, settling }) => useThrottled(value, settling, SERIES_COMMIT_MS, scope),
      { initialProps: { value: 1, settling: true } },
    );
    rerender({ value: 2, settling: false });
    expect(result.current).toBe(2);
  });

  it("never shows the previous runs' value after the set of runs changes", () => {
    rs.useFakeTimers();
    const { result, rerender } = renderHook(
      ({ value, scope }) => useThrottled(value, true, SERIES_COMMIT_MS, scope),
      { initialProps: { value: "experiment A", scope: {} as object } },
    );
    // Another experiment: a new scope object, mid-burst.
    rerender({ value: "experiment B", scope: {} });
    expect(result.current).toBe("experiment B");
  });
});
