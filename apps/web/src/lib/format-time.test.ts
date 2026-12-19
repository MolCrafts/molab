import { describe, expect, it } from "@rstest/core";
import { formatRelative, parseInstant } from "./format-time";

describe("formatRelative", () => {
  it("shows a dash for nothing and echoes unparseable input", () => {
    expect(formatRelative(null)).toBe("—");
    expect(formatRelative("not-a-date")).toBe("not-a-date");
  });

  it("buckets the age into just now, minutes, hours and days", () => {
    const ago = (seconds: number) => new Date(Date.now() - seconds * 1000).toISOString();
    expect(formatRelative(ago(5))).toBe("just now");
    expect(formatRelative(ago(5 * 60))).toBe("5m ago");
    expect(formatRelative(ago(3 * 3600))).toBe("3h ago");
    expect(formatRelative(ago(2 * 86400))).toBe("2d ago");
  });
});

describe("parseInstant", () => {
  it("reads an ISO instant and refuses what is missing or malformed", () => {
    expect(parseInstant("2026-03-01T12:00:00Z")).toBe(Date.UTC(2026, 2, 1, 12));
    expect(parseInstant(null)).toBeNull();
    expect(parseInstant("")).toBeNull();
    expect(parseInstant("not a date")).toBeNull();
  });
});
