import { describe, expect, it } from "@rstest/core";

import {
  defaultMolvisFile,
  isLammpsDataName,
  isMolvisOpenable,
  isMolvisZarr,
  uniqueMolvisFiles,
  zarrStoreRoot,
} from "./openable";

const file = (relPath: string) => ({
  name: relPath.split("/").pop() ?? relPath,
  relPath,
});

describe("isMolvisZarr", () => {
  it("matches a .mrec store directory, its marker and its group markers", () => {
    expect(isMolvisZarr(file("growth.mrec"))).toBe(true);
    expect(isMolvisZarr(file("growth.mrec/zarr.json"))).toBe(true);
    expect(isMolvisZarr(file("growth.mrec/frame/zarr.json"))).toBe(true);
    expect(isMolvisZarr(file("growth.mrec/trajectory/zarr.json"))).toBe(true);
    expect(isMolvisZarr(file("growth.mrec/meta/zarr.json"))).toBe(true);
  });

  it("rejects archives, bare and metrics stores, orphan group markers and nested arrays", () => {
    expect(isMolvisZarr(file("growth.mrec.zip"))).toBe(false);
    expect(isMolvisZarr(file("growth.zarr"))).toBe(false);
    expect(isMolvisZarr(file("artifacts/growth.zarr/zarr.json"))).toBe(false);
    expect(isMolvisZarr(file("metrics.mlp.zarr"))).toBe(false);
    expect(isMolvisZarr(file("metrics.mlp.zarr/zarr.json"))).toBe(false);
    expect(isMolvisZarr(file("metrics.mlp.zarr/series/n_frames/zarr.json"))).toBe(false);
    expect(isMolvisZarr(file("artifacts/pkg/frame/zarr.json"))).toBe(false);
    expect(isMolvisZarr(file("artifacts/pkg/trajectory/zarr.json"))).toBe(false);
    expect(isMolvisZarr(file("artifacts/pkg/meta/zarr.json"))).toBe(false);
    expect(isMolvisZarr(file("growth.mrec/trajectory/atoms/x/zarr.json"))).toBe(false);
  });
});

describe("zarrStoreRoot", () => {
  it("resolves a .mrec store or group marker to the store directory", () => {
    expect(zarrStoreRoot("foo.mrec/zarr.json")).toBe("foo.mrec");
    expect(zarrStoreRoot("artifacts/growth.mrec/trajectory/zarr.json")).toBe(
      "artifacts/growth.mrec",
    );
    expect(zarrStoreRoot("artifacts/growth.mrec/meta/zarr.json")).toBe("artifacts/growth.mrec");
  });
});

describe("uniqueMolvisFiles", () => {
  it("collapses several group markers into one .mrec store row", () => {
    const files = uniqueMolvisFiles([
      file("artifacts/growth.mrec/trajectory/zarr.json"),
      file("artifacts/growth.mrec/meta/zarr.json"),
      file("traj.xyz"),
    ]);
    expect(files.map((f) => f.name)).toEqual(["growth.mrec", "traj.xyz"]);
    expect(files[0]?.relPath).toBe("artifacts/growth.mrec/trajectory/zarr.json");
  });
});

describe("isMolvisOpenable", () => {
  it("opens classic dumps and parameterized monomers, not only trajectories", () => {
    expect(isMolvisOpenable(file("dump.lammpstrj"))).toBe(true);
    expect(isMolvisOpenable(file("out/relax/network.dcd"))).toBe(true);
    expect(isMolvisOpenable(file("pbix-br.minimized.mol2"))).toBe(true);
    expect(isMolvisOpenable(file("fragment.sdf"))).toBe(true);
    expect(isMolvisOpenable(file("box.gro"))).toBe(true);
    expect(isMolvisOpenable(file("notes.txt"))).toBe(false);
  });

  it("leaves solver logs to molplot", () => {
    // Numbers over time are not a structure. Claiming them here would put the
    // same file behind two tabs, one of which cannot draw it.
    expect(isMolvisOpenable(file("log.lammps"))).toBe(false);
    expect(isMolvisOpenable(file("lmp.log"))).toBe(false);
  });
});

describe("LAMMPS data files", () => {
  // Regression: network.data (cell + topology) was not offered at all, so the
  // tab opened the companion .mol2, which carries no simulation cell.
  it("opens LAMMPS data files in molvis", () => {
    for (const name of ["network.data", "system.lmp", "box.lammpsdata"]) {
      expect(isMolvisOpenable(file(`out/export/${name}`))).toBe(true);
    }
    expect(isLammpsDataName("network.ff")).toBe(false);
    expect(isLammpsDataName("in.network")).toBe(false);
  });

  it("lists a LAMMPS data file beside its mol2 and pdb", () => {
    const listed = uniqueMolvisFiles([
      file("out/export/in.network"),
      file("out/export/network.data"),
      file("out/export/network.ff"),
      file("out/export/pbix.mol2"),
      file("out/export/pbix.pdb"),
    ]).map((f) => f.name);
    expect(listed).toEqual(["network.data", "pbix.mol2", "pbix.pdb"]);
  });
});

describe("defaultMolvisFile", () => {
  it("prefers a connection table over bare coordinates, DCDs and data files", () => {
    const files = [
      file("out/relax/network.dcd"),
      file("out/system.data"),
      file("out/traj.xyz"),
      file("out/final.mol2"),
    ];
    expect(defaultMolvisFile(files)?.relPath).toBe("out/final.mol2");
  });

  it("falls back to a store, then to nothing", () => {
    const store = { ...file("growth.mrec/zarr.json"), name: "growth.mrec" };
    expect(defaultMolvisFile([store])).toBe(store);
    expect(defaultMolvisFile([])).toBeNull();
  });
});
