/**
 * The selection being assembled: the Pinned section at the foot of the side bar.
 *
 * Rows are the bag, grouped by category (an empty category is Ungrouped).
 * Move up / Move down reorder that bag. The hydrated project tree supplies
 * display names when the snapshot knows the entity.
 */
import { Button, makeStyles, shorthands, Tooltip, tokens } from "@fluentui/react-components";
import {
  ArrowUpRightRegular,
  ChevronDownRegular,
  ChevronRightRegular,
  DismissRegular,
  TextBulletListDismissRegular,
} from "@fluentui/react-icons";
import { type JSX, useMemo } from "react";
import { Link } from "react-router-dom";
import { EmptyState } from "@/app/components/entity/EmptyState";

import type { WorkspaceSnapshot } from "@/app/types";

import { hydrateComparisonTree } from "./comparisonTree";
import { compareEntriesForWorkspaces } from "./servedSelection";
import { type CompareItem, itemKey } from "./types";
import { useCompareSet } from "./useCompareSet";

const useLayoutStyles = makeStyles({
  pinned: {
    display: "flex",
    height: "100%",
    minHeight: "0",
    flexDirection: "column",
    overflow: "hidden",
    borderTopStyle: "solid",
    borderTopWidth: "1px",
    ...shorthands.borderColor(tokens.colorNeutralStroke2),
  },
  row: {
    display: "flex",
    height: "1.75rem",
    flex: "none",
    alignItems: "center",
    gap: "4px",
    paddingRight: "4px",
  },
  selectionPanelRow: {
    display: "flex",
    height: "100%",
    minWidth: "0",
    flex: "1",
    alignItems: "center",
    gap: "4px",
    paddingLeft: "4px",
    textAlign: "left",
    "&:focus-visible": {
      outline: "2px solid var(--colorStrokeFocus2)",
    },
  },
  chevron: {
    width: "1rem",
    height: "1rem",
    flex: "none",
    color: tokens.colorNeutralForeground1,
  },
  caption: {
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
    fontSize: tokens.fontSizeBase200,
    lineHeight: tokens.lineHeightBase200,
    fontWeight: tokens.fontWeightMedium,
    color: tokens.colorNeutralForeground1,
  },
  comparePinnedRuns: {
    display: "none",
    "[data-hover-group]:focus-within &": {
      display: "inline-flex",
    },
    "[data-hover-group]:hover &": {
      display: "inline-flex",
    },
  },
  identifier: {
    minWidth: "16px",
    borderRadius: tokens.borderRadiusCircular,
    backgroundColor: tokens.colorNeutralBackground3,
    paddingInline: "4px",
    textAlign: "center",
    fontFamily: tokens.fontFamilyMonospace,
    fontSize: tokens.fontSizeBase200,
    lineHeight: tokens.lineHeightBase200,
    fontVariantNumeric: "tabular-nums",
    color: tokens.colorNeutralForeground2,
  },
  scrollArea: {
    minHeight: "0",
    flex: "1",
    overflowY: "auto",
    paddingInline: tokens.spacingHorizontalS,
    paddingBottom: "4px",
  },
  selectionPanelCaption: {
    paddingInline: tokens.spacingHorizontalS,
    paddingBlock: "4px",
    fontSize: tokens.fontSizeBase200,
    lineHeight: tokens.lineHeightBase200,
    color: tokens.colorNeutralForeground2,
  },
  li: {
    display: "flex",
    height: "1.75rem",
    minWidth: "0",
    alignItems: "center",
    gap: "4px",
    paddingLeft: tokens.spacingHorizontalL,
  },
  label: {
    minWidth: "0",
    flex: "1",
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
    fontSize: tokens.fontSizeBase300,
    lineHeight: tokens.lineHeightBase300,
  },
  selectionPanelIdentifier: {
    marginLeft: "4px",
    fontFamily: tokens.fontFamilyMonospace,
    fontSize: tokens.fontSizeBase200,
    lineHeight: tokens.lineHeightBase200,
    color: tokens.colorNeutralForeground2,
  },
  button: {
    visibility: "hidden",
    "[data-hover-group]:focus-within &": {
      visibility: "visible",
    },
    "[data-hover-group]:hover &": {
      visibility: "visible",
    },
  },
});

const entryLabel = (entry: CompareItem, tree: ReturnType<typeof hydrateComparisonTree>): string => {
  const project = tree.find(
    (node) =>
      node.workspaceKey === entry.ref.workspaceKey && node.projectId === entry.ref.projectId,
  );
  if (entry.ref.kind === "project")
    return project?.name || entry.projectName || entry.ref.projectId;
  if (entry.ref.kind === "experiment") {
    const experimentId = entry.ref.experimentId;
    const experiment = project?.experiments.find((node) => node.experimentId === experimentId);
    return experiment?.name || entry.experimentName || experimentId;
  }
  return entry.runName || entry.ref.runId;
};

export interface SelectionPanelProps {
  snapshot: WorkspaceSnapshot;
  /** Collapsed by default (L00): only the section header shows. */
  expanded: boolean;
  onToggle: () => void;
}

/**
 * The side bar's **Pinned** section (L00, formerly the compare dock): a
 * VS Code section header — chevron, caps title, count, actions — over the bag.
 */
export const SelectionPanel = ({
  snapshot,
  expanded,
  onToggle,
}: SelectionPanelProps): JSX.Element => {
  const layoutStyles = useLayoutStyles();

  const { entries, remove, clear } = useCompareSet();
  const visible = compareEntriesForWorkspaces(
    entries,
    snapshot.workspaces.map((workspace) => workspace.key),
  );
  const tree = useMemo(() => hydrateComparisonTree(visible, snapshot), [visible, snapshot]);
  const Chevron = expanded ? ChevronDownRegular : ChevronRightRegular;

  return (
    <section className={layoutStyles.pinned} aria-label="Pinned">
      <div data-hover-group="" className={layoutStyles.row}>
        <Button
          appearance="transparent"
          type="button"
          className={layoutStyles.selectionPanelRow}
          aria-expanded={expanded}
          onClick={onToggle}
        >
          <Chevron className={layoutStyles.chevron} aria-hidden />
          <span className={layoutStyles.caption}>Pinned</span>
        </Button>
        {visible.length > 0 ? (
          <>
            <Link
              className={layoutStyles.comparePinnedRuns}
              to="/compare"
              aria-label="Compare pinned runs"
              title="Compare pinned runs"
            >
              <ArrowUpRightRegular aria-hidden />
            </Link>
            <Tooltip content="Clear pinned" relationship="label">
              <Button
                className={layoutStyles.comparePinnedRuns}
                onClick={clear}
                appearance="subtle"
                size="small"
                aria-label="Clear pinned"
                icon={<TextBulletListDismissRegular aria-hidden />}
              />
            </Tooltip>
            <span className={layoutStyles.identifier}>{visible.length}</span>
          </>
        ) : null}
      </div>
      {expanded ? (
        <div className={layoutStyles.scrollArea}>
          {visible.length === 0 ? (
            <EmptyState
              density="compact"
              title="Nothing pinned"
              action={<Link to="/runs">Select runs</Link>}
            />
          ) : (
            <ul>
              {visible.map((entry) => {
                const key = itemKey(entry.ref);
                const label = entryLabel(entry, tree);
                return (
                  <li key={key} data-hover-group="" className={layoutStyles.li}>
                    <span className={layoutStyles.label} title={label}>
                      {label}
                      {entry.category ? (
                        <span className={layoutStyles.selectionPanelIdentifier}>
                          {entry.category}
                        </span>
                      ) : null}
                    </span>
                    <Tooltip content={`Unpin ${label}`} relationship="label">
                      <Button
                        className={layoutStyles.button}
                        onClick={() => remove(key)}
                        appearance="subtle"
                        size="small"
                        aria-label={`Unpin ${label}`}
                        icon={<DismissRegular aria-hidden />}
                      />
                    </Tooltip>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      ) : null}
    </section>
  );
};
