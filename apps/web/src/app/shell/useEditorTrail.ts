/**
 * The breadcrumb trail of one editor: where its entity sits in the workspace,
 * and on the compare page the project / experiment every compared item shares.
 */

import { useMemo } from "react";
import { useCompareSet } from "@/app/compare/useCompareSet";
import { buildTrail } from "@/app/entities/breadcrumbTrail";
import { experimentPath, projectPath } from "@/app/entities/paths";
import type { LeftPanelView, Selection, WorkspaceSnapshot } from "@/app/types";

export const useEditorTrail = (
  selection: Selection | null,
  leftPanelView: LeftPanelView,
  snapshot: WorkspaceSnapshot,
) => {
  const { entries } = useCompareSet();
  return useMemo(() => {
    const path = buildTrail(selection, leftPanelView, snapshot);
    const first = entries[0];
    if (
      leftPanelView !== "compare" ||
      !first ||
      !entries.every(
        (item) =>
          item.ref.workspaceKey === first.ref.workspaceKey &&
          item.ref.projectId === first.ref.projectId,
      )
    )
      return path;
    const project = {
      kind: "project" as const,
      label: first.projectName,
      to: projectPath(first.ref.projectId),
    };
    const experimentId = first.ref.kind === "project" ? null : first.ref.experimentId;
    if (
      !experimentId ||
      !entries.every(
        (item) => item.ref.kind !== "project" && item.ref.experimentId === experimentId,
      )
    )
      return [project, ...path];
    return [
      project,
      {
        kind: "experiment" as const,
        label: first.experimentName,
        to: experimentPath(first.ref.projectId, experimentId),
      },
      ...path,
    ];
  }, [selection, leftPanelView, snapshot, entries]);
};
