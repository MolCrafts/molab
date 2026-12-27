import { makeStyles, mergeClasses, shorthands, tokens } from "@fluentui/react-components";
import { StatusIcon } from "@/components/workbench/StatusBadge";
import { ui } from "@/lib/ui-tokens";

/**
 * `molab:` reference as a chip (L10 `<molab-run-ref>`): a run shows its status
 * glyph and label (mono), an experiment / project / asset its kind icon and
 * name. A click previews the target (L12); a ref that no longer resolves is a
 * dashed, muted chip. Used inline (markdown links) and by components.
 */

import {
  ArchiveRegular,
  BeakerRegular,
  CubeMultipleRegular,
  PlayCircleRegular,
} from "@fluentui/react-icons";
import type { JSX, MouseEvent, ReactNode } from "react";

import { usePreview } from "@/app/preview/PreviewContext";
import type { PreviewTarget } from "@/app/preview/target";
import type { RendererSnapshot } from "@/app/types";
import { type ResolvedMolabRef, resolveMolabRef } from "@/lib/molab-ref";
import { useOptionalDoc } from "./context";

const useLayoutStyles = makeStyles({
  row: {
    display: "inline-flex",
    height: ui.row.compact,
    maxWidth: "100%",
    alignItems: "center",
    gap: tokens.spacingHorizontalXS,
    borderRadius: tokens.borderRadiusMedium,
    ...shorthands.borderStyle("solid"),
    ...shorthands.borderWidth(ui.marker.hairline),
    ...shorthands.borderColor(tokens.colorNeutralStroke2),
    backgroundColor: tokens.colorNeutralBackground2,
    paddingInline: tokens.spacingHorizontalS,
    verticalAlign: "middle",
    fontSize: tokens.fontSizeBase300,
    lineHeight: "1",
    textDecorationLine: "none",
  },
  text: {
    ...shorthands.borderStyle("dashed"),
    backgroundColor: "transparent",
    color: tokens.colorNeutralForeground2,
  },
  a: {
    color: tokens.colorNeutralForeground1,
    "&:hover": {
      ...shorthands.borderColor(tokens.colorNeutralStroke1),
    },
  },
  icon: {
    width: ui.glyph.small,
    height: ui.glyph.small,
    flex: "none",
    color: tokens.colorNeutralForeground2,
  },
  label: {
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
  },
  identifier: {
    fontFamily: tokens.fontFamilyMonospace,
  },
});

/** The icon of a workspace entity a document refers to. */
export const REF_ICON = {
  project: CubeMultipleRegular,
  experiment: BeakerRegular,
  asset: ArchiveRegular,
  run: PlayCircleRegular,
} as const;

export interface ResolvedRef {
  resolved: ResolvedMolabRef;
  status: string | null;
  target: PreviewTarget | null;
}

/** Resolve *ref* against the workspace snapshot: label, status, preview target. */
export const resolveDocRef = (
  ref: string,
  index: ReadonlyMap<string, import("@/lib/molab-ref").MolabRefTarget>,
  snapshot: RendererSnapshot,
): ResolvedRef | null => {
  const resolved = resolveMolabRef(ref, index);
  if (!resolved) return null;
  if (resolved.kind === "run") {
    const run = snapshot.runs.find((item) => item.ref === resolved.ref);
    return {
      resolved,
      status: run?.status ?? null,
      target: run
        ? {
            kind: "run",
            projectId: run.projectId,
            experimentId: run.experimentId,
            runId: run.id,
            ...(run.workspaceKey ? { workspaceKey: run.workspaceKey } : {}),
          }
        : null,
    };
  }
  if (resolved.kind === "experiment") {
    const exp = snapshot.experiments.find((item) => item.ref === resolved.ref);
    return {
      resolved,
      status: exp?.status ?? null,
      target: exp ? { kind: "experiment", projectId: exp.projectId, experimentId: exp.id } : null,
    };
  }
  if (resolved.kind === "project") {
    const project = snapshot.projects.find((item) => item.ref === resolved.ref);
    return {
      resolved,
      status: null,
      target: project ? { kind: "project", projectId: project.id } : null,
    };
  }
  const asset = snapshot.assets?.find((item) => item.ref === resolved.ref);
  return { resolved, status: null, target: asset ? { kind: "asset", assetId: asset.id } : null };
};

/** A chip for *refText*; *children* overrides the label (a link's own text). */
export const RefChip = ({
  refText,
  children,
}: {
  refText: string;
  children?: ReactNode;
}): JSX.Element => {
  const layoutStyles = useLayoutStyles();

  const doc = useOptionalDoc();
  const preview = usePreview();
  const hit = doc ? resolveDocRef(refText, doc.refIndex, doc.snapshot) : null;
  if (!hit) {
    return (
      <span
        title={refText}
        data-molab-ref="unresolved"
        className={mergeClasses(layoutStyles.row, layoutStyles.text)}
      >
        {children ?? refText.replace(/^molab:/, "")}
      </span>
    );
  }
  const { resolved, status, target } = hit;
  const Icon = resolved.kind === "run" ? null : REF_ICON[resolved.kind];
  const onClick = (event: MouseEvent): void => {
    if (!target) return;
    event.preventDefault();
    preview.preview(target);
  };
  const onDoubleClick = (event: MouseEvent): void => {
    if (!target) return;
    event.preventDefault();
    preview.open(target);
  };
  return (
    <a
      href={resolved.path}
      title={refText}
      data-molab-ref={resolved.kind}
      onClick={onClick}
      onDoubleClick={onDoubleClick}
      className={mergeClasses(layoutStyles.row, layoutStyles.a)}
    >
      {Icon ? <Icon aria-hidden className={layoutStyles.icon} /> : <StatusIcon status={status} />}
      <span
        className={mergeClasses(
          layoutStyles.label,
          resolved.kind === "run" && !children && layoutStyles.identifier,
        )}
      >
        {children ?? resolved.label}
      </span>
    </a>
  );
};
