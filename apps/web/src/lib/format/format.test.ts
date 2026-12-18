import { describe, expect, it } from "@rstest/core";
import {
  attemptsSeconds,
  buildRunLabel,
  buildTreeRowLabel,
  formatDateTime,
  formatDuration,
  formatJobRange,
  formatMetricName,
  formatMetricTitle,
  formatNumber,
  formatQuantity,
  formatRelative,
  formatSignificant,
  formatSize,
  formatSpread,
  formatStep,
  formatStepShort,
  formatValue,
  isLogByDefault,
  jobIdsOf,
  sharedSystemPrefix,
  shortHash,
} from ".";

const T = "\u2009";

describe("steps", () => {
  it("prints a step in a sentence exactly, grouped by thin spaces", () => {
    expect([75001, 500000, 100000].map(formatStep)).toEqual([
      `75${T}001`,
      `500${T}000`,
      `100${T}000`,
    ]);
    expect(formatStep(70000)).toBe(`70${T}000`);
    expect(formatStep(42)).toBe("42");
  });

  it("prints a step in a label or tick short", () => {
    expect([0, 100000, 500000, 1000000, 2000000].map(formatStepShort)).toEqual([
      "0",
      "100k",
      "500k",
      "1M",
      "2M",
    ]);
    expect(formatStepShort(1500)).toBe("1.5k");
    expect(formatStepShort(999950)).toBe("1M");
    expect(formatStepShort(250)).toBe("250");
  });
});

describe("values", () => {
  it("prints a measured value to three significant figures with its unit", () => {
    expect(formatValue(132.4, "meV/Å")).toBe("132 meV/Å");
    expect(formatValue(72.61, "meV/Å")).toBe("72.6 meV/Å");
    expect(formatValue(348, "meV/Å")).toBe("348 meV/Å");
    expect(formatSignificant(0.001234)).toBe("0.00123");
    expect(formatSignificant(1234)).toBe(`1${T}230`);
    expect(formatSignificant(1.5e-7)).toBe("1.5e-7");
  });

  it("prints a spread as mean ± sd at the mean's precision", () => {
    expect(formatSpread(132.4, 10.2, "meV/Å")).toBe("132 ± 10 meV/Å");
    expect(formatSpread(72.61, 1.234, "meV/Å")).toBe("72.6 ± 1.2 meV/Å");
    expect(formatSpread(132.4, null, "meV/Å")).toBe("132 meV/Å");
    expect(formatSpread(1234, 56)).toBe(`1${T}230 ± 60`);
  });

  it("prints a missing value as nothing, never a dash", () => {
    for (const missing of [null, undefined, Number.NaN]) {
      expect(formatValue(missing, "meV/Å")).toBe("");
      expect(formatStep(missing)).toBe("");
      expect(formatStepShort(missing)).toBe("");
      expect(formatDuration(missing)).toBe("");
      expect(formatNumber(missing)).toBe("");
    }
    expect(formatDateTime(null)).toBe("");
    expect(formatRelative(undefined)).toBe("");
  });

  it("prints table numbers exact when whole and to three figures otherwise", () => {
    expect(formatNumber(500000)).toBe(`500${T}000`);
    expect(formatNumber(0.5)).toBe("0.5");
    expect(formatNumber(2.3456)).toBe("2.35");
  });
});

describe("durations", () => {
  it("uses s, m, h, d with at most two units and no decimals", () => {
    expect(formatDuration(0.4)).toBe("< 1 s");
    expect(formatDuration(14)).toBe("14 s");
    expect(formatDuration(130)).toBe("2 m");
    expect(formatDuration(81 * 60)).toBe("1 h 21 m");
    expect(formatDuration(3 * 3600)).toBe("3 h");
    expect(formatDuration(2 * 86400 + 4 * 3600)).toBe("2 d 4 h");
    expect(formatDuration(16 * 3600 + 9 * 60)).toBe("16 h 9 m");
    expect(formatDuration(59.6)).toBe("1 m");
    for (const s of [0.4, 14, 130, 4860, 10800, 187200]) {
      expect(formatDuration(s)).not.toMatch(/min|\d\.\d/);
    }
  });

  it("sums the attempts' run times", () => {
    const attempts = [
      { startedAt: "2026-12-17T10:00:00Z", finishedAt: "2026-12-17T10:30:00Z" },
      { startedAt: "2026-12-17T11:00:00Z", finishedAt: "2026-12-17T11:51:00Z" },
      { startedAt: null, finishedAt: null },
    ];
    expect(formatDuration(attemptsSeconds(attempts))).toBe("1 h 21 m");
    expect(attemptsSeconds([])).toBeNull();
  });
});

describe("times", () => {
  it("says how long ago in lists", () => {
    const now = Date.UTC(2026, 11, 18, 12, 0);
    expect(formatRelative(now - 16 * 3600_000, now)).toBe("16 h ago");
    expect(formatRelative(now - 30 * 3600_000, now)).toBe("1 d ago");
    expect(formatRelative(now - 3 * 86400_000, now)).toBe("3 d ago");
    expect(formatRelative(now - 5 * 60_000, now)).toBe("5 m ago");
    expect(formatRelative(now - 10_000, now)).toBe("just now");
  });

  it("says when, locally and without the year, in detail views", () => {
    expect(formatDateTime(new Date(2026, 11, 17, 14, 10))).toBe("17 Dec 14:10");
    expect(formatDateTime(new Date(2026, 11, 17, 9, 41).toISOString())).toBe("17 Dec 09:41");
  });
});

describe("job ids", () => {
  it("prints a set of ids as first id, en dash, differing tail of at least two digits", () => {
    expect(formatJobRange(jobIdsOf("6835190-6835191-6835192-6835194-6835195"))).toBe("6835190–95");
    expect(formatJobRange(jobIdsOf("6825293-6825294"))).toBe("6825293–94");
    expect(formatJobRange(["6835671", "6835667"])).toBe("6835667–71");
    expect(formatJobRange([6835190, 6835210])).toBe("6835190–210");
    expect(formatJobRange([6852861])).toBe("6852861");
    expect(formatJobRange([])).toBe("");
  });
});

describe("run labels", () => {
  it("builds each kind's label, with the job id apart", () => {
    expect(
      buildRunLabel({
        job: 6852861,
        kind: "train-monitor",
        min_step: 500000,
        system: "peo_dp25_n4",
        tol: 0.1,
        window: 250000,
      }),
    ).toEqual({ label: "train-monitor · peo_dp25_n4 · 500k", jobId: "6852861" });
    expect(
      buildRunLabel({ kind: "teacher-md", system: "peo_dp25_n4", jobs: "6825293-6825294" }),
    ).toEqual({ label: "teacher-md · peo_dp25_n4", jobId: "6825293–94" });
    expect(buildRunLabel({ ensemble: "npt", kind: "teacher-md", system: "ecemc_320" }).label).toBe(
      "teacher-md · ecemc_320 · npt",
    );
    expect(
      buildRunLabel({ job: 6863741, kind: "test-eval", models: "peo_dp5_n4", step: 500000 }).label,
    ).toBe("test-eval · peo_dp5_n4 model");
    expect(buildRunLabel({ hardware: "gh200", kind: "bench-infer" })).toEqual({
      label: "bench-infer · gh200",
      jobId: "",
    });
    expect(buildRunLabel({ kind: "gaff", system: "ecemc_640" }).label).toBe("gaff · ecemc_640");
    expect(buildRunLabel({ system: "peo_dp15_n2" }).label).toBe("peo_dp15_n2");
    expect(
      buildRunLabel({ job: 6761217, kind: "train-monitor", min_step: 1000000, tol: 0.1 }),
    ).toEqual({ label: "train-monitor · 1M", jobId: "6761217" });
    expect(buildRunLabel({}, "run-3").label).toBe("run-3");
  });

  it("drops the kind and a shared prefix in a tree row", () => {
    const systems = ["peo_dp5_n4", "peo_dp25_n4", "peo_dp25_n25"];
    const prefix = sharedSystemPrefix(systems);
    expect(prefix).toBe("peo_");
    expect(
      buildTreeRowLabel(
        { job: 6852861, kind: "train-monitor", min_step: 500000, system: "peo_dp25_n4" },
        prefix,
      ),
    ).toEqual({ label: "dp25_n4 · 500k", jobId: "6852861" });
    expect(sharedSystemPrefix(["ecemc_80", "ecemc_640"])).toBe("");
    expect(buildTreeRowLabel({ kind: "train-monitor", min_step: 1000000 }).label).toBe("1M");
  });
});

describe("hashes", () => {
  it("keeps enough of a digest to tell two apart", () => {
    expect(shortHash("sha256:1a2b3c4d5e6f7a8b9c0d")).toBe("sha256:1a2b…9c0d");
    expect(shortHash("abc")).toBe("abc");
  });
});

describe("metric names", () => {
  it("titles a panel with quantity and unit", () => {
    expect(formatQuantity(formatMetricName("eval/F_RMSE"), "meV/Å")).toBe("eval F RMSE (meV/Å)");
    expect(formatMetricName("eval/E_RMSE_per_atom")).toBe("eval E RMSE per atom");
    expect(formatQuantity("step")).toBe("step");
  });

  it("titles a rate by what it measures, the per in its unit", () => {
    expect(formatMetricTitle("speed/steps_per_s_per_seed", "steps/s")).toBe(
      "train speed (steps/s per seed)",
    );
    expect(formatMetricTitle("speed/steps_per_s")).toBe("train speed (steps/s)");
    expect(formatMetricTitle("md/steps_per_s", "steps/s")).toBe("md speed (steps/s)");
    expect(formatMetricTitle("F_RMSE", "meV/Å")).toBe("F RMSE (meV/Å)");
    expect(formatMetricTitle("ms_per_step/T250", "ms")).toBe("ms per step T250 (ms)");
  });

  it("puts RMSE-like quantities on a log axis by default", () => {
    expect(["eval/F_RMSE", "train/E_RMSE_per_atom", "loss", "val_mae"].map(isLogByDefault)).toEqual(
      [true, true, true, true],
    );
    expect(["speed/steps_per_s", "temperature", "rmsel"].map(isLogByDefault)).toEqual([
      false,
      false,
      false,
    ]);
  });
});

describe("formatSize", () => {
  it("prints decimal units at three significant figures", () => {
    expect(formatSize(879)).toBe("879 B");
    expect(formatSize(1547)).toBe("1.55 kB");
    expect(formatSize(62_265)).toBe("62.3 kB");
    expect(formatSize(622_820)).toBe("623 kB");
    expect(formatSize(999_999)).toBe("1 MB");
    expect(formatSize(null)).toBe("");
  });
});

describe("identifier keys", () => {
  it("prints a seed, job or id as written and groups a quantity", async () => {
    const { formatKeyedNumber, isIdentifierKey } = await import("./numbers");
    expect(formatKeyedNumber("seed", 1038999535)).toBe("1038999535");
    expect(formatKeyedNumber("init_seed", 42)).toBe("42");
    expect(formatKeyedNumber("job_id", 6852861)).toBe("6852861");
    expect(formatKeyedNumber("port", 8011)).toBe("8011");
    expect(formatKeyedNumber("steps", 500000)).toBe("500\u2009000");
    expect(formatKeyedNumber("nc", 25)).toBe("25");
    expect(formatKeyedNumber("seed", Number.NaN)).toBe("");
    // A word that merely contains an identifier is not one.
    expect(isIdentifierKey("speed")).toBe(false);
    expect(isIdentifierKey("width")).toBe(false);
    expect(isIdentifierKey("seeds")).toBe(true);
  });
});
