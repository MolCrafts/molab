import {
  Button,
  Caption1,
  makeStyles,
  mergeClasses,
  shorthands,
  Text,
  tokens,
} from "@fluentui/react-components";
import { BranchRegular } from "@fluentui/react-icons";
import type { JSX } from "react";
import { normalizeStatus } from "@/app/status/vocabulary";
import { StatusIcon } from "@/components/workbench/StatusBadge";
import { ui } from "@/lib/ui-tokens";

const useStyles = makeStyles({
  node: {
    display: "grid",
    alignContent: "center",
    justifyContent: "stretch",
    textAlign: "left",
    rowGap: tokens.spacingVerticalXXS,
    minWidth: ui.column.readout,
    minHeight: ui.row.spacious,
    maxWidth: "none",
    paddingInline: tokens.spacingHorizontalS,
    paddingBlock: tokens.spacingVerticalSNudge,
    whiteSpace: "nowrap",
  },
  row: { display: "flex", alignItems: "center", columnGap: tokens.spacingHorizontalS },
  selected: {
    ...shorthands.borderColor(tokens.colorBrandStroke1),
    backgroundColor: tokens.colorBrandBackground2,
  },
  failed: { ...shorthands.borderColor(tokens.colorStatusDangerBorder1) },
  note: {
    fontVariantNumeric: "tabular-nums",
    color: tokens.colorNeutralForeground3,
  },
});

export interface WorkflowNodeProps {
  title: string;
  /** Absent on a definition: it has no state. */
  status?: string | null;
  /** The quiet line under the title: how long, which round, how many runs. */
  note?: string | null;
  subworkflow?: boolean;
  selected?: boolean;
  onActivate?: () => void;
}

/** One task on a workflow canvas: its name and state, and one line of detail. */
export const WorkflowNode = ({
  title,
  status,
  note,
  subworkflow,
  selected,
  onActivate,
}: WorkflowNodeProps): JSX.Element => {
  const styles = useStyles();
  return (
    <Button
      className={mergeClasses(
        styles.node,
        status && normalizeStatus(status) === "failed" ? styles.failed : undefined,
        selected && styles.selected,
      )}
      onClick={onActivate}
      aria-current={selected || undefined}
    >
      <span className={styles.row}>
        <Text weight="semibold">{title}</Text>
        {subworkflow && <BranchRegular aria-label="Contains a workflow" />}
        {status && <StatusIcon status={status} />}
      </span>
      {note && <Caption1 className={styles.note}>{note}</Caption1>}
    </Button>
  );
};
