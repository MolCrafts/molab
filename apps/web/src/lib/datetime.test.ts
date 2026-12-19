/**
 * `formatDateTime` is the single spelling for absolute timestamps in the UI
 * (see datetime.ts). Timezone-safe by feeding local (offset-free) ISO strings,
 * which `new Date` interprets in the local zone, matching the formatter.
 */

import { describe, expect, it } from "@rstest/core";

import { formatDateTime } from "./datetime";

describe("formatDateTime", () => {
  it("renders zero-padded YYYY-MM-DD HH:mm and drops sub-minute precision", () => {
    expect(formatDateTime("2026-01-05T08:04:59.039865")).toBe("2026-01-05 08:04");
  });

  it("shows an em dash for missing values and echoes unparseable input", () => {
    expect(formatDateTime(null)).toBe("—");
    expect(formatDateTime(undefined)).toBe("—");
    expect(formatDateTime("")).toBe("—");
    expect(formatDateTime("not-a-date")).toBe("not-a-date");
  });
});
