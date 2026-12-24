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
import type { WorkspaceProblems } from "@/app/dashboard/dashboardModel";
import { ui } from "@/lib/ui-tokens";

const useStyles = makeStyles({
  warning: { maxWidth: ui.measure.article, margin: tokens.spacingHorizontalL },
  more: { marginInline: tokens.spacingHorizontalL },
});

export const DashboardAttention = ({ shown, hidden }: WorkspaceProblems): JSX.Element | null => {
  const styles = useStyles();
  if (!shown.length) return null;
  return (
    <section aria-label="Workspace problems">
      {shown.map((item) => {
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
        return item.id === "runs-unavailable" ? (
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
      {hidden > 0 && (
        <p className={styles.more}>
          <Link to="/settings">
            {hidden} more workspace {hidden === 1 ? "problem" : "problems"}
          </Link>
        </p>
      )}
    </section>
  );
};
