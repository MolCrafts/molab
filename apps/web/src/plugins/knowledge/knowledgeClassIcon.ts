/** One icon per knowledge class (L10): the tree, tables, tabs and pages all use it. */

import {
  BookOpenRegular,
  CheckboxCheckedRegular,
  CheckmarkCircleRegular,
  DocumentTextRegular,
  ErrorCircleRegular,
  FlagRegular,
  FlowRegular,
  type FluentIcon,
  LightbulbRegular,
  PulseRegular,
  ScalesRegular,
  TargetRegular,
  TaskListSquareLtrRegular,
} from "@fluentui/react-icons";
import { type KnowledgeClass, knowledgeClassOf } from "./knowledgeClass";

export const KNOWLEDGE_CLASS_ICON: Record<KnowledgeClass, FluentIcon> = {
  Note: DocumentTextRegular,
  Goal: TargetRegular,
  Literature: BookOpenRegular,
  Report: ErrorCircleRegular,
  Finding: CheckmarkCircleRegular,
  Observation: PulseRegular,
  Hypothesis: LightbulbRegular,
  Plan: TaskListSquareLtrRegular,
  Roadmap: FlowRegular,
  Todo: CheckboxCheckedRegular,
  Milestone: FlagRegular,
  Decision: ScalesRegular,
  Manuscript: DocumentTextRegular,
};

/** The class's icon; a row with no knowledge class is a plain file. */
export const knowledgeClassIcon = (cls: KnowledgeClass | null): FluentIcon =>
  cls === null ? DocumentTextRegular : KNOWLEDGE_CLASS_ICON[cls];

import { MAP_CLASS_COLORS } from "./graph-colors";
export const mapClassColor = (cls: string) => MAP_CLASS_COLORS[knowledgeClassOf({ cls }) ?? "Note"];
