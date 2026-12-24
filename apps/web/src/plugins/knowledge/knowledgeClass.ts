import { DocCreateRequest } from "@/api/generated/models/DocCreateRequest";

/** A knowledge class name, as the server's class table spells it. */
export type KnowledgeClass = `${DocCreateRequest.cls}`;

/** The knowledge classes, in the server's table order (generated from its OpenAPI). */
export const KNOWLEDGE_CLASSES: readonly KnowledgeClass[] = Object.values(DocCreateRequest.cls);

/** The classes in the order a project reads: its aim, its work, its claims, what it tells. */
const READING_ORDER: readonly string[] = [
  "Goal",
  "Plan",
  "Roadmap",
  "Todo",
  "Milestone",
  "Hypothesis",
  "Observation",
  "Finding",
  "Decision",
  "Report",
  "Literature",
];

/** Where a class reads; the classes a project does not reason with come last. */
export const readingRank = (cls: string): number => {
  const at = READING_ORDER.indexOf(cls);
  return at === -1 ? READING_ORDER.length : at;
};

const CLASS_SET = new Set<string>(KNOWLEDGE_CLASSES);

/** Knowledge class of a row, or `null` when the row names no knowledge class. */
export const knowledgeClassOf = (row: { cls: string }): KnowledgeClass | null =>
  CLASS_SET.has(row.cls) ? (row.cls as KnowledgeClass) : null;
