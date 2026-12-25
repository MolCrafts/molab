import { StatusBadge } from "@/components/workbench/StatusBadge";
/**
 * Right-rail inspector chrome for a selected workflow node or entity.
 * Sections + separators — never nested cards.
 */

import { makeStyles, mergeClasses, Subtitle2, tokens } from "@fluentui/react-components";
import { type JSX, type ReactNode, useId } from "react";

const useStyles = makeStyles({
  pane: {
    display: "flex",
    height: "100%",
    minHeight: 0,
    flexDirection: "column",
    backgroundColor: tokens.colorNeutralBackground2,
  },
  header: { display: "grid", gap: tokens.spacingVerticalXS, padding: tokens.spacingHorizontalM },
  row: {
    display: "flex",
    justifyContent: "space-between",
    alignItems: "center",
    gap: tokens.spacingHorizontalS,
  },
  body: { flexGrow: 1, minHeight: 0, overflow: "auto", padding: tokens.spacingHorizontalM },
  footer: {
    display: "flex",
    gap: tokens.spacingHorizontalS,
    flexWrap: "wrap",
    padding: tokens.spacingHorizontalS,
  },
});

export interface NodeInspectorProps {
  title: string;
  subtitle?: string | null;
  status?: string | null;
  /** Optional mono id (task id, run id, …). */
  identity?: string | null;
  children?: ReactNode;
  footer?: ReactNode;
  className?: string;
  empty?: boolean;
  emptyHint?: string;
}

export const NodeInspector = ({
  title,
  subtitle,
  status,
  identity,
  children,
  footer,
  className,
  empty,
  emptyHint = "Select a node or entity to inspect.",
}: NodeInspectorProps): JSX.Element => {
  const titleId = useId();

  const styles = useStyles();
  if (empty)
    return (
      <aside aria-label={title} className={mergeClasses(styles.header, className)}>
        {emptyHint}
      </aside>
    );
  return (
    <aside aria-labelledby={titleId} className={mergeClasses(styles.pane, className)}>
      <header className={styles.header}>
        <div className={styles.row}>
          <Subtitle2 as="h2" id={titleId}>
            {title}
          </Subtitle2>
          {status && <StatusBadge status={status} />}
        </div>
        {subtitle && <p>{subtitle}</p>}
        {identity && <code>{identity}</code>}
      </header>
      <div className={styles.body}>{children}</div>
      {footer && <footer className={styles.footer}>{footer}</footer>}
    </aside>
  );
};
