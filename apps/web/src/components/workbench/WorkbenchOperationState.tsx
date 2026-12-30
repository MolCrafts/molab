import {
  MessageBar,
  MessageBarBody,
  MessageBarTitle,
  makeStyles,
  mergeClasses,
  Skeleton,
  SkeletonItem,
  Spinner,
  tokens,
} from "@fluentui/react-components";
import type { ReactNode } from "react";
import { EmptyState } from "@/app/components/entity/EmptyState";
import { ui } from "@/lib/ui-tokens";

const useStyles = makeStyles({
  default: { display: "grid", gap: tokens.spacingVerticalM, padding: tokens.spacingHorizontalL },
  compact: { display: "grid", gap: tokens.spacingVerticalS, padding: tokens.spacingHorizontalS },
  inline: { display: "inline-flex", alignItems: "center", gap: tokens.spacingHorizontalS },
  message: { maxWidth: ui.measure.article },
  skeleton: { display: "grid", gap: tokens.spacingVerticalS },
});
export type WorkbenchOperationKind =
  "idle" | "loading" | "empty" | "running" | "success" | "disabled";

export interface WorkbenchOperationStateProps {
  kind: WorkbenchOperationKind;
  /** Short title (empty / success). */
  title?: string;
  /** Supporting detail. */
  detail?: string;
  /** Primary action. */
  action?: ReactNode;
  /** When kind=loading, optional skeleton rows instead of spinner. */
  skeletonRows?: number;
  /** Content when kind is idle / running with body, or success that shows result. */
  children?: ReactNode;
  className?: string;
  /** Compact density for panels and bottom slots; inline for toolbar-sized feedback. */
  density?: "default" | "compact" | "inline";
}

const SKELETON_ROW_KEYS = [
  "first",
  "second",
  "third",
  "fourth",
  "fifth",
  "sixth",
  "seventh",
  "eighth",
] as const;

export const WorkbenchOperationState = ({
  kind,
  title,
  detail,
  action,
  skeletonRows = 0,
  children,
  className,
  density = "default",
}: WorkbenchOperationStateProps): ReactNode => {
  const styles = useStyles();
  const layout = mergeClasses(styles[density], className);
  if (kind === "idle") return children ?? null;
  if (kind === "loading" || kind === "running") {
    const label = title ?? (kind === "running" ? "Running…" : "Loading…");
    return (
      <div className={layout} data-operation-state={kind} aria-busy="true">
        <div role="status" aria-live="polite">
          {kind === "loading" && skeletonRows > 0 ? (
            <>
              <span>{label}</span>
              <Skeleton className={styles.skeleton}>
                {SKELETON_ROW_KEYS.slice(0, skeletonRows).map((key) => (
                  <SkeletonItem key={key} />
                ))}
              </Skeleton>
            </>
          ) : (
            <Spinner
              size={density === "inline" ? "tiny" : "small"}
              label={label}
              labelPosition="after"
            />
          )}
          {detail}
        </div>
        {kind === "running" && children}
      </div>
    );
  }
  if (kind === "empty")
    return (
      <EmptyState
        title={title ?? "No items"}
        action={action}
        density={density}
        className={className}
      />
    );
  if (kind === "success")
    return (
      <div className={mergeClasses(layout, styles.message)} data-operation-state={kind}>
        <MessageBar intent="success" role="status">
          <MessageBarBody>
            <MessageBarTitle>{title ?? "Done"}</MessageBarTitle>
            {action}
            {detail}
          </MessageBarBody>
        </MessageBar>
        {children}
      </div>
    );
  return (
    <div
      className={layout}
      role="status"
      aria-disabled={kind === "disabled" || undefined}
      data-operation-state={kind}
    >
      <span>{title ?? (kind === "disabled" ? "Unavailable" : "Nothing here")}</span>
      {detail && <p>{detail}</p>}
      {action}
    </div>
  );
};
