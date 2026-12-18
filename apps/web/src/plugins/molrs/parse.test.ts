import { afterEach, describe, expect, it, rs } from "@rstest/core";

// One thermo row whose temperature is the log's first number: enough to tell
// two logs apart without the WASM build.
const parseCalls: string[] = [];
rs.mock("@/lib/molrs", () => ({
  readLammpsLogThermo: async (text: string) => {
    parseCalls.push(text);
    return [{ runIndex: 0, columns: ["Step", "Temp"], rows: [[0, Number(text.split(" ")[0])]] }];
  },
}));

const { parseSource, resetParseCacheForTests, textDigest } = await import("./parse");
const { parseOffThread } = await import("./parse-pool");

afterEach(() => {
  resetParseCacheForTests();
  parseCalls.length = 0;
});

const temps = (records: { v?: unknown }[]) => records.map((record) => record.v);

describe("parseSource", () => {
  it("never serves one run's log for another's at the same path and size", async () => {
    // Two cooling runs: out/cool/log.lammps, both 7 bytes.
    const a = await parseSource({
      kind: "lammps_log",
      path: "out/cool/log.lammps",
      text: "300 abc",
      revision: 7,
      request: {},
    });
    const b = await parseSource({
      kind: "lammps_log",
      path: "out/cool/log.lammps",
      text: "900 abc",
      revision: 7,
      request: {},
    });
    expect(temps(a)).not.toEqual(temps(b));
    expect(textDigest("300 abc")).not.toBe(textDigest("900 abc"));
  });

  it("re-slices a file it parsed instead of parsing it again", async () => {
    const job = { kind: "lammps_log" as const, path: "log.lammps", text: "300 x", revision: 5 };
    await parseSource({ ...job, request: {} });
    await parseSource({ ...job, request: { stepInterval: 10 } });
    expect(parseCalls).toHaveLength(1);
  });

  it("keeps only the last few files' tables", async () => {
    for (const text of ["1 a", "2 b", "3 c"]) {
      await parseSource({ kind: "lammps_log", path: "log.lammps", text, request: {} });
    }
    await parseSource({ kind: "lammps_log", path: "log.lammps", text: "1 a", request: {} });
    expect(parseCalls).toEqual(["1 a", "2 b", "3 c", "1 a"]);
  });
});

describe("parseOffThread", () => {
  it("parses on the main thread where there are no workers", async () => {
    expect(typeof Worker).toBe("undefined");
    const records = await parseOffThread({
      kind: "mlp_jsonl",
      path: "metrics.mlp.jsonl",
      text: '{"t":"scalar","k":"loss","s":1,"v":0.5}\n',
      request: {},
    });
    expect(records.map((record) => [record.k, record.v])).toEqual([["loss", 0.5]]);
  });
});
