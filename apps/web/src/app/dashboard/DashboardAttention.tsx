import {
  MessageBar,
  MessageBarBody,
  MessageBarTitle,
  makeStyles,
  tokens,
} from "@fluentui/react-components";
import { ErrorBar } from "@molcrafts/ui/react-error";
import type { JSX } from "react";
import { Link } from "react-router-dom";
import type {
  DashboardAttentionItem,
  DashboardAttentionOverflow,
} from "@/app/dashboard/dashboardModel";
import { ui } from "@/lib/ui-tokens";

const useStyles = makeStyles({
  warning: { maxWidth: ui.measure.article, margin: tokens.spacingHorizontalL },
  more: { marginInline: tokens.spacingHorizontalL },
});

const countedProblems = (label: string): string =>
  `${label} ${label === "View 1 more" ? "workspace problem" : "workspace problems"}`;

interface DashboardAttentionProps {
  items: readonly DashboardAttentionItem[];
  overflow: DashboardAttentionOverflow | null;
}

export const DashboardAttention = ({
  items,
  overflow,
}: DashboardAttentionProps): JSX.Element | null => {
  const styles = useStyles();
  if (!items.length) return null;
  return (
    <section aria-label="Workspace problems">
      {items.map((item) => {
        if (item.tone === "warning") {
          return (
            <MessageBar key={item.id} intent="warning" className={styles.warning}>
              <MessageBarBody>
                <MessageBarTitle>{item.title}</MessageBarTitle>
                {item.detail} {item.href && <Link to={item.href}>{item.actionLabel}</Link>}
              </MessageBarBody>
            </MessageBar>
          );
        }
        return item.kind === "data" ? (
          <ErrorBar
            key={item.id}
            sentence={item.title}
            explanation="The server could not return the workspace’s runs."
            detail={item.detail}
          />
        ) : (
          <ErrorBar key={item.id} sentence={item.title} explanation={item.detail} />
        );
      })}
      {overflow && (
        <p className={styles.more}>
          {overflow.href ? (
            <Link to={overflow.href}>{countedProblems(overflow.label)}</Link>
          ) : (
            countedProblems(overflow.label)
          )}
        </p>
      )}
    </section>
  );
};
