/** The breadcrumb trail of one editor: where its entity sits in the workspace. */

import { useMemo } from "react";
import { buildTrail } from "@/app/entities/breadcrumbTrail";
import type { LeftPanelView, Selection, WorkspaceSnapshot } from "@/app/types";

export const useEditorTrail = (
  selection: Selection | null,
  leftPanelView: LeftPanelView,
  snapshot: WorkspaceSnapshot,
) =>
  useMemo(
    () => buildTrail(selection, leftPanelView, snapshot),
    [selection, leftPanelView, snapshot],
  );
