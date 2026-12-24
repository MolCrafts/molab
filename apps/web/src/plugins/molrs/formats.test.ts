import { describe, expect, it } from "@rstest/core";
import type { ThermoTable } from "@/lib/molrs";
import { thermoRecords, walRecords } from "./formats";

const table: ThermoTable = {
  runIndex: 0,
  columns: ["Step", "Temp", "Density"],
  rows: [
    [0, 300, 1.05],
    [1000, 310, 1.04],
    [2000, 320, 1.03],
    [3000, 330, 1.02],
  ],
};

describe("thermoRecords", () => {
  it("emits one record per value column carrying the step, never a Step series", () => {
    const records = thermoRecords([table], {}, "out/log.lammps");
    expect(new Set(records.map((r) => r.k))).toEqual(new Set(["lammps/Temp", "lammps/Density"]));
    expect(records).toHaveLength(8);
    const temps = records.filter((r) => r.k === "lammps/Temp");
    expect(temps.map((r) => r.s)).toEqual([0, 1000, 2000, 3000]);
    expect(temps.map((r) => r.v)).toEqual([300, 310, 320, 330]);
  });

  it("does not invent a wall clock the solver never recorded", () => {
    for (const record of thermoRecords([table], {}, "x")) {
      expect(record.w).toBeUndefined();
      expect(record.tags?.wall_time_source).toBe("read");
    }
  });

  it("thins by simulation step, keeping every curve and each curve's newest point", () => {
    const records = thermoRecords([table], { maxPoints: 2 }, "x");
    expect(new Set(records.map((r) => r.k)).size).toBe(2);
    expect(records.filter((r) => r.k === "lammps/Temp").map((r) => r.s)).toEqual([0, 2000, 3000]);
  });

  it("samples uniformly in step even when the write frequency changes", () => {
    // A restart block that writes ten times more often must not be drawn ten
    // times denser — which is exactly what row-index striding would do.
    const dense = {
      runIndex: 1,
      columns: ["Step", "Temp"],
      rows: [
        [4000, 1],
        [4100, 2],
        [4200, 3],
        [4300, 4],
        [4400, 5],
        [6000, 6],
      ],
    };
    const steps = thermoRecords([dense], { maxPoints: 2 }, "x").map((r) => r.s);
    expect(steps).toEqual([4000, 6000]);
  });

  it("keeps run blocks apart so a restart is not spliced onto its predecessor", () => {
    const second: ThermoTable = { ...table, runIndex: 3, rows: [[9000, 40, 1.2]] };
    const records = thermoRecords([table, second], {}, "x");
    expect(new Set(records.map((r) => r.tags?.run_index))).toEqual(new Set([0, 3]));
  });

  it("honours the viewer's key filter and limit", () => {
    expect(
      thermoRecords([table], { keys: ["lammps/Density"] }, "x").every(
        (r) => r.k === "lammps/Density",
      ),
    ).toBe(true);
    expect(thermoRecords([table], { limit: 3 }, "x")).toHaveLength(3);
  });
});

describe("walRecords", () => {
  const wal = [0, 1, 2, 3, 4, 5]
    .flatMap((step) => ["energy", "temp"].map((k) => JSON.stringify({ t: "scalar", k, v: step })))
    .join("\n");

  it("passes records through and tags their source", () => {
    const records = walRecords(wal, {}, "out/metrics.mlp.jsonl");
    expect(records).toHaveLength(12);
    expect(records.every((r) => r.tags?.source === "out/metrics.mlp.jsonl")).toBe(true);
  });

  it("thins each series on its own timeline", () => {
    // Series interleave line by line, so thinning the file rather than each
    // series would keep one key and drop the other entirely.
    const stepped = [0, 500, 1000, 1500, 2000]
      .flatMap((s) => ["energy", "temp"].map((k) => JSON.stringify({ t: "scalar", k, s, v: s })))
      .join("\n");
    const records = walRecords(stepped, { maxPoints: 2 }, "x");
    expect(new Set(records.map((r) => r.k))).toEqual(new Set(["energy", "temp"]));
    expect(records.filter((r) => r.k === "energy").map((r) => r.s)).toEqual([0, 1000, 2000]);
  });

  it("thins per record type and key, so thinning a scalar never drops an image", () => {
    // A scalar and an image may share a key; one gate per (type, key) keeps
    // the scalar's thinning from eating the image at the same steps.
    const lines = [0, 500, 1000]
      .flatMap((s) => [
        JSON.stringify({ t: "scalar", k: "rdf", s, v: s }),
        JSON.stringify({ t: "histogram", k: "rdf", s, v: { bins: [0, 1], counts: [s] } }),
        JSON.stringify({ t: "image_ref", k: "rdf", s, v: { path: `artifacts/rdf-${s}.png` } }),
        JSON.stringify({ t: "text", k: "rdf", s, v: `note ${s}` }),
        JSON.stringify({ t: "json", k: "rdf", s, v: { s } }),
      ])
      .join("\n");
    const records = walRecords(lines, { maxPoints: 1 }, "x");
    const stepsOf = (t: string) => records.filter((r) => r.t === t).map((r) => r.s);
    expect(stepsOf("scalar")).toEqual([0, 1000]);
    expect(stepsOf("histogram")).toEqual([0, 1000]);
    // Discrete records are each written on purpose; none is thinned away.
    expect(stepsOf("image_ref")).toEqual([0, 500, 1000]);
    expect(stepsOf("text")).toEqual([0, 500, 1000]);
    expect(stepsOf("json")).toEqual([0, 500, 1000]);
  });

  it("keeps each series' newest record, so the last step and reading survive thinning", () => {
    // The run that lost contact after step 75 001 must still read 75 001.
    const lines = [1, 5001, 10001, 15001, 70001, 75001]
      .flatMap((s) => [
        JSON.stringify({ t: "scalar", k: "train/F_RMSE", s, v: s }),
        JSON.stringify({ t: "scalar", k: "speed/steps_per_s", s, v: 2 }),
      ])
      .join("\n");
    const records = walRecords(lines, { maxPoints: 3 }, "x");
    expect(records.filter((r) => r.k === "train/F_RMSE").map((r) => r.s)).toEqual([
      1, 70001, 75001,
    ]);
    expect(records.filter((r) => r.k === "speed/steps_per_s").at(-1)?.s).toBe(75001);
  });

  it("reads a short run whole, whatever its steps", () => {
    const lines = Array.from({ length: 77 }, (_, i) =>
      JSON.stringify({ t: "scalar", k: "temperature", s: (i + 1) * 100, v: i }),
    ).join("\n");
    expect(walRecords(lines, { maxPoints: 2000 }, "x")).toHaveLength(77);
  });

  it("always keeps a record that has no step", () => {
    // A one-off scalar (an atom count) is not a point on a curve; thinning it
    // away would lose the only sample there is.
    const line = JSON.stringify({ t: "scalar", k: "n_atoms", v: 7400 });
    expect(walRecords(`${line}\n${line}`, { maxPoints: 1 }, "x")).toHaveLength(2);
  });

  it("skips a torn trailing line rather than failing", () => {
    // A live WAL is appended to while it is read; half a line is normal.
    const records = walRecords(
      `${JSON.stringify({ t: "scalar", k: "a", v: 1 })}\n{"t":"sca`,
      {},
      "x",
    );
    expect(records).toHaveLength(1);
  });

  it("does not let a reader's tag override the record's own", () => {
    const line = JSON.stringify({ t: "scalar", k: "a", v: 1, tags: { source: "original" } });
    expect(walRecords(line, {}, "x")[0].tags?.source).toBe("original");
  });
});
