import type { RunViewContribution } from "@molcrafts/molab-plugin";
import { describe, expect, it } from "@rstest/core";
import { applicableRunViews } from "./useRunViews";

const view = (id: string, patterns?: string[]): RunViewContribution => ({
  id,
  label: id,
  ...(patterns ? { files: { patterns } } : {}),
  Component: () => null,
});
const file = (relPath: string) => ({
  name: relPath.split("/").pop() ?? relPath,
  relPath,
  type: "file",
});

describe("applicableRunViews", () => {
  it("keeps a view with no matcher and a view whose files the attempt has, with its files", () => {
    const views = applicableRunViews(
      [view("always"), view("plot", ["log.lammps", "**/*.mlp.jsonl"]), view("vis", ["*.xyz"])],
      [file("log.lammps"), file("out/metrics.mlp.jsonl"), file("run.log")],
    );
    expect(views.map((v) => [v.contribution.id, v.files.map((f) => f.relPath)])).toEqual([
      ["always", []],
      ["plot", ["log.lammps", "out/metrics.mlp.jsonl"]],
    ]);
  });
});
