import type { KnowledgeClass } from "./knowledgeClass";

export const MAP_CLASS_COLORS: Record<KnowledgeClass, string> = {
  Note: "#626b76",
  Goal: "#a23f65",
  Literature: "#8052a2",
  Report: "#a05a24",
  Finding: "#18704d",
  Observation: "#147b88",
  Hypothesis: "#886717",
  Plan: "#365fba",
  Roadmap: "#50529b",
  Todo: "#087976",
  Milestone: "#ad502d",
  Decision: "#96437c",
  Manuscript: "#535c80",
};

export const RELATION_COLORS = {
  derived_from: "#315bbb",
  supports: "#147552",
  contradicts: "#b83e39",
  cites: "#8652a4",
  references: "#697380",
} as const;
