import {
  Button,
  makeStyles,
  mergeClasses,
  ProgressBar,
  shorthands,
  Text,
  tokens,
} from "@fluentui/react-components";
import { BranchRegular } from "@fluentui/react-icons";
import type { JSX, ReactNode } from "react";
import { statusSpec } from "@/app/status/vocabulary";
import { StatusIcon } from "@/components/workbench/StatusBadge";
import { ui } from "@/lib/ui-tokens";

const useStyles = makeStyles({
  node: {
    display: "grid",
    alignContent: "start",
    textAlign: "left",
    gap: tokens.spacingVerticalS,
    minWidth: ui.measure.narrow,
    maxWidth: ui.measure.content,
    border: `${ui.marker.hairline} solid ${tokens.colorNeutralStroke1}`,
    borderRadius: tokens.borderRadiusMedium,
    padding: tokens.spacingHorizontalM,
    backgroundColor: tokens.colorNeutralBackground1,
  },
  compact: {
    minWidth: ui.column.name,
    maxWidth: ui.measure.medium,
    padding: tokens.spacingHorizontalS,
  },
  row: { display: "flex", alignItems: "center", gap: tokens.spacingHorizontalS, flexWrap: "wrap" },
  selected: {
    ...shorthands.borderColor(tokens.colorBrandStroke1),
    backgroundColor: tokens.colorBrandBackground2,
  },
  readout: {
    display: "grid",
    gap: tokens.spacingVerticalXXS,
    minWidth: "0",
  },
  readoutText: {
    fontSize: tokens.fontSizeBase200,
    lineHeight: tokens.lineHeightBase200,
    fontVariantNumeric: "tabular-nums",
    color: tokens.colorNeutralForeground2,
  },
  percent: {
    fontFamily: tokens.fontFamilyMonospace,
    fontVariantNumeric: "tabular-nums",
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
  /**
   * What the node is doing in a running attempt: elapsed time, and the
   * progress its task reported (`current` of `total` units, `steps` unless
   * `unit` names them) when it did.
   * Replaces the task type line.
   */
  execution?: {
    elapsed: string | null;
    progress?: { current: number; total: number; unit?: string };
  };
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
  execution,
  footer,
  className,
  density,
}: WorkflowNodeProps): JSX.Element => {
  const styles = useStyles();
  const progress = execution?.progress;
  const percent = progress ? Math.floor((progress.current / progress.total) * 100) : null;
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
        {status && <StatusIcon status={status} />}
        {percent !== null && <span className={styles.percent}>{percent}%</span>}
      </span>
      {execution ? (
        <span className={styles.readout}>
          {progress && (
            <ProgressBar
              value={progress.current / progress.total}
              aria-label={`${title}: ${progress.current} of ${progress.total} ${progress.unit ?? "steps"}`}
            />
          )}
          {(progress || execution.elapsed) && (
            <span className={styles.readoutText}>
              {[
                progress
                  ? `${progress.current.toLocaleString()} / ${progress.total.toLocaleString()} ${progress.unit ?? "steps"}`
                  : null,
                execution.elapsed,
              ]
                .filter(Boolean)
                .join(" · ")}
            </span>
          )}
        </span>
      ) : (
        taskType && taskType !== title && <code>{taskType}</code>
      )}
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
