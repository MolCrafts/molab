import { describe, expect, it } from "@rstest/core";
import { decimateRows, MAX_POINTS_PER_LINE } from "./decimate";

const line = (key: string, n: number, y: (i: number) => number) =>
  Array.from({ length: n }, (_, i) => ({ key, x: i * 10_000, y: y(i) }));

describe("decimateRows", () => {
  it("keeps a short line untouched", () => {
    const rows = line("a", 100, (i) => i);
    // Under the tooltip cap too: the very same array comes back.
    expect(decimateRows(rows)).toBe(rows);
  });

  it("thins each long line to the cap, keeping its ends, spikes and dips", () => {
    const rows = [
      ...line("a", 2000, (i) => (i === 777 ? 1e4 : i === 1500 ? -1e4 : Math.sin(i / 50))),
      ...line("b", 2000, (i) => i),
      { key: "a", x: 5_000, y: 3, dot: true },
    ];
    const out = decimateRows(rows);
    for (const key of ["a", "b"]) {
      const kept = out.filter((row) => row.key === key && !("dot" in row));
      expect(kept.length).toBeLessThanOrEqual(MAX_POINTS_PER_LINE);
      expect(kept[0]?.x).toBe(0);
      expect(kept.at(-1)?.x).toBe(1999 * 10_000);
      // Still in x order.
      expect(kept.every((row, i) => i === 0 || row.x >= (kept[i - 1]?.x ?? 0))).toBe(true);
    }
    const a = out.filter((row) => row.key === "a").map((row) => row.y);
    expect(a).toContain(1e4);
    expect(a).toContain(-1e4);
    expect(out.filter((row) => "dot" in row)).toHaveLength(1);
  });
});

describe("tooltip targets", () => {
  it("leaves at most 150 targets per line and keeps every dot one", () => {
    const rows = [...line("a", 2000, (i) => i), { key: "a", x: 1, y: 1, dot: true }];
    const out = decimateRows(rows) as { key: string; hit?: boolean; dot?: boolean }[];
    const targets = out.filter((row) => !row.dot && row.hit !== false);
    expect(targets.length).toBeLessThanOrEqual(151);
    expect(targets.length).toBeGreaterThan(100);
    expect(out.find((row) => row.dot)?.hit).toBeUndefined();
  });
});

describe("decimateRows edge cases", () => {
  it("drops points with no finite x and orders a shuffled line", () => {
    const rows = line("a", 1000, (i) => i);
    rows[10] = { key: "a", x: Number.NaN, y: 5 };
    rows[0] = { key: "a", x: Number.POSITIVE_INFINITY, y: 0 };
    const shuffled = [...rows].reverse();
    const out = decimateRows(shuffled);
    expect(out.every((row) => Number.isFinite(row.x))).toBe(true);
    expect(out.every((row, i) => i === 0 || row.x >= (out[i - 1]?.x ?? 0))).toBe(true);
    expect(out[0]?.x).toBe(10_000);
    expect(out.at(-1)?.x).toBe(999 * 10_000);
  });

  it("shares one chart's budget among many lines", async () => {
    const { MAX_POINTS_PER_CHART, MIN_POINTS_PER_LINE } = await import("./decimate");
    const rows = Array.from({ length: 300 }, (_, k) => line(`r${k}`, 2000, (i) => i + k)).flat();
    const out = decimateRows(rows);
    expect(out.length).toBeLessThanOrEqual(
      Math.max(MAX_POINTS_PER_CHART, 300 * MIN_POINTS_PER_LINE),
    );
    expect(new Set(out.map((row) => row.key)).size).toBe(300);
  });

  it("keeps a line of one point and a line whose points share one x", () => {
    const one = [{ key: "a", x: 5, y: 1 }];
    expect(decimateRows(one)).toEqual(one);
    const flat = Array.from({ length: 1000 }, () => ({ key: "b", x: 7, y: Math.random() }));
    const out = decimateRows(flat);
    expect(out.length).toBeGreaterThanOrEqual(2);
    expect(out.length).toBeLessThanOrEqual(600);
  });
});
