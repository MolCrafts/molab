import {
  Button,
  makeStyles,
  mergeClasses,
  shorthands,
  Text,
  tokens,
} from "@fluentui/react-components";
import { BranchRegular } from "@fluentui/react-icons";
import type { JSX, ReactNode } from "react";
import { statusSpec } from "@/app/status/vocabulary";
import { StatusBadge } from "@/components/workbench/StatusBadge";

const useStyles = makeStyles({
  node: {
    display: "grid",
    alignContent: "start",
    textAlign: "left",
    gap: tokens.spacingVerticalS,
    minWidth: "14rem",
    maxWidth: "32rem",
    border: `1px solid ${tokens.colorNeutralStroke1}`,
    borderRadius: tokens.borderRadiusMedium,
    padding: tokens.spacingHorizontalM,
    backgroundColor: tokens.colorNeutralBackground1,
  },
  compact: { minWidth: "10rem", maxWidth: "16rem", padding: tokens.spacingHorizontalS },
  row: { display: "flex", alignItems: "center", gap: tokens.spacingHorizontalS, flexWrap: "wrap" },
  selected: {
    ...shorthands.borderColor(tokens.colorBrandStroke1),
    backgroundColor: tokens.colorBrandBackground2,
  },
  failed: {
    ...shorthands.borderColor(tokens.colorStatusDangerBorder1),
    backgroundColor: tokens.colorStatusDangerBackground1,
  },
});
export type WorkflowNodeCanvasRole = "input" | "output" | "task";

export interface WorkflowNodeProps {
  title: string;
  taskType?: string | null;
  status?: string | null;
  canvasRole?: WorkflowNodeCanvasRole;
  subworkflow?: boolean;
  error?: string | null;
  selected?: boolean;
  onActivate?: () => void;
  footer?: ReactNode;
  className?: string;
  density?: "default" | "compact";
}

export const WorkflowNode = ({
  title,
  taskType,
  status,
  canvasRole,
  subworkflow,
  error,
  selected,
  onActivate,
  footer,
  className,
  density,
}: WorkflowNodeProps): JSX.Element => {
  const styles = useStyles();
  const classes = mergeClasses(
    styles.node,
    (canvasRole || density === "compact") && styles.compact,
    selected && styles.selected,
    statusSpec(status).tone === "failed" && styles.failed,
    className,
  );
  const content = (
    <>
      <span className={styles.row}>
        <Text weight="semibold">{title}</Text>
        {status && <StatusBadge status={status} />}
      </span>
      {taskType && <code>{taskType}</code>}
      {subworkflow && (
        <span>
          <BranchRegular /> Subflow
        </span>
      )}
      {error && <span>{error}</span>}
      {footer}
    </>
  );
  return onActivate ? (
    <Button className={classes} onClick={onActivate} aria-current={selected || undefined}>
      {content}
    </Button>
  ) : (
    <div className={classes} aria-current={selected || undefined}>
      {content}
    </div>
  );
};
