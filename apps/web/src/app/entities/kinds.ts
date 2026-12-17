import { tokens } from "@fluentui/react-components";
// ─────────────────────────────────────────────────────────────────────────────
// Entity model — the single source of truth for "what kinds of things exist and
// how they look". Every navigable thing in the workspace is an ``EntityRef``:
// a (kind, id) pair plus optional carried context. Icons, labels, and accent
// classes live here once, so the left nav, breadcrumb, related panel, and
// command palette all render an entity identically no matter where it surfaces.
// ─────────────────────────────────────────────────────────────────────────────

import {
  ArchiveRegular,
  BeakerRegular,
  BookOpenRegular,
  BoxRegular,
  CubeMultipleRegular,
  DocumentTextRegular,
  FlowRegular,
  PlayCircleRegular,
} from "@fluentui/react-icons";
import type { ComponentType } from "react";
import type { SemanticObjectType } from "@/app/types";

// EntityKind is intentionally identical to the renderer-layer SemanticObjectType
// so an EntityRef and a Selection are trivially interconvertible during the
// transition. "workspace-file" is the on-disk file kind.
export type EntityKind = SemanticObjectType;

export interface EntityRef {
  kind: EntityKind;
  id: string;
  /** Owning run id — required to address a ``task`` (graph node) uniquely. */
  runId?: string;
  /** Precomputed display label, so a ref can render without a snapshot lookup. */
  label?: string;
  /** Precomputed status, for the badge on related/nav rows. */
  status?: string;
}

export interface EntityKindMeta {
  kind: EntityKind;
  label: string;
  plural: string;
  icon: ComponentType<{ className?: string }>;
  /** Entity type is carried by the glyph; its colour stays neutral. */
  iconColor: string;
}

export const ENTITY_META: Record<EntityKind, EntityKindMeta> = {
  project: {
    kind: "project",
    label: "Project",
    plural: "Projects",
    icon: CubeMultipleRegular,
    iconColor: tokens.colorNeutralForeground2,
  },
  experiment: {
    kind: "experiment",
    label: "Experiment",
    plural: "Experiments",
    icon: BeakerRegular,
    iconColor: tokens.colorNeutralForeground2,
  },
  run: {
    kind: "run",
    label: "Run",
    plural: "Runs",
    icon: PlayCircleRegular,
    iconColor: tokens.colorNeutralForeground2,
  },
  task: {
    kind: "task",
    label: "Task",
    plural: "Tasks",
    icon: BoxRegular,
    iconColor: tokens.colorNeutralForeground2,
  },
  workflow: {
    kind: "workflow",
    label: "Workflow",
    plural: "Workflows",
    icon: FlowRegular,
    iconColor: tokens.colorNeutralForeground2,
  },
  asset: {
    kind: "asset",
    label: "Asset",
    plural: "Assets",
    icon: ArchiveRegular,
    iconColor: tokens.colorNeutralForeground2,
  },
  "workspace-file": {
    kind: "workspace-file",
    label: "File",
    plural: "Files",
    icon: DocumentTextRegular,
    iconColor: tokens.colorNeutralForeground2,
  },
  knowledge: {
    kind: "knowledge",
    label: "Knowledge",
    plural: "Knowledge",
    icon: BookOpenRegular,
    iconColor: tokens.colorNeutralForeground2,
  },
};

export const entityMeta = (kind: EntityKind): EntityKindMeta => ENTITY_META[kind];
