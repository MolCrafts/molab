import { expect, it } from "@rstest/core";
import type { RendererSnapshot } from "@/app/types";
import { documentTrail } from "./documentTrail";

const snapshot = {
  projects: [{ id: "p", name: "Transport", path: "projects/p" }],
  experiments: [{ id: "e", projectId: "p", name: "size", path: "projects/p/experiments/e" }],
  runs: [],
} as unknown as RendererSnapshot;
const labels = (hostPath: string) => documentTrail(snapshot, hostPath).map((item) => item.label);

it("names every level above a document, from the project down", () => {
  expect(labels("projects/p/experiments/e")).toEqual(["Transport", "size"]);
  expect(labels("projects/p")).toEqual(["Transport"]);
  expect(labels("")).toEqual(["Workspace"]);
});

it("still names a host the snapshot has not loaded", () => {
  expect(labels("projects/p/experiments/new")).toEqual(["p › new"]);
});
