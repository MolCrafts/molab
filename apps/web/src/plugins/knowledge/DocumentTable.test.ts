import { expect, it } from "@rstest/core";
import type { NoteSummary } from "@/api/generated/models/NoteSummary";
import { filterDocuments } from "./DocumentTable";

const doc = (title: string, cls: string, more: Partial<NoteSummary> = {}): NoteSummary => ({
  relPath: `${title}.md`,
  name: title,
  title,
  cls,
  excerpt: "",
  ...more,
});
const docs = [
  doc("Size law", "Hypothesis", { verdict: "supported", status: "active" }),
  doc("Aim", "Goal"),
  doc("Arrhenius law", "Hypothesis", { verdict: "refuted" }),
  doc("Step chosen", "Milestone", { status: "met" }),
];
const titles = (filter: Partial<Parameters<typeof filterDocuments>[1]>) =>
  filterDocuments(docs, { query: "", cls: "", state: "", ...filter }).map((entry) => entry.title);

it("orders documents by class, then title", () => {
  expect(titles({})[0]).toBe("Aim");
  expect(titles({ cls: "Hypothesis" })).toEqual(["Arrhenius law", "Size law"]);
});

it("filters by every word and by state, a verdict before a status", () => {
  expect(titles({ query: "law size" })).toEqual(["Size law"]);
  expect(titles({ state: "supported" })).toEqual(["Size law"]);
  expect(titles({ state: "active" })).toEqual([]);
  expect(titles({ state: "none" })).toEqual(["Aim"]);
});
