import {
  MessageBar,
  MessageBarBody,
  MessageBarTitle,
  makeStyles,
  tokens,
} from "@fluentui/react-components";
import type { JSX } from "react";
import { Link } from "react-router-dom";
import type {
  DashboardAttentionItem,
  DashboardAttentionOverflow,
} from "@/app/dashboard/dashboardModel";
import { FailureMessage } from "@/components/FailureMessage";

const useStyles = makeStyles({
  warning: { maxWidth: "45rem", margin: tokens.spacingHorizontalL },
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
        const failedPoll = item.kind === "data";
        return (
          <FailureMessage
            title={item.title}
            key={item.id}
            explanation={
              failedPoll ? "The server could not return the workspace’s runs." : undefined
            }
          >
            {item.detail}
          </FailureMessage>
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
