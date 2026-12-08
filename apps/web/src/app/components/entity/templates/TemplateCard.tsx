/** The card both entity templates draw: a heading row with one readout, then a body. */

import { makeStyles, mergeClasses, tokens } from "@fluentui/react-components";
import type { JSX, ReactNode } from "react";
import { DashboardCard } from "../Dashboard";

const useLayoutStyles = makeStyles({
  card: {
    display: "flex",
    minWidth: "0",
    flexDirection: "column",
  },
  body: {
    minHeight: "0",
    minWidth: "0",
    flex: "1",
    paddingInline: tokens.spacingHorizontalM,
    paddingBlock: tokens.spacingVerticalS,
  },
  flush: {
    minHeight: "0",
    minWidth: "0",
    flex: "1",
    padding: "0",
  },
});

export interface TemplateCardProps {
  title: string;
  /** The quiet line beside the title: a count, a range, what the card is grouped by. */
  readout?: ReactNode;
  /** A control at the end of the heading. */
  action?: ReactNode;
  children: ReactNode;
  /** The body owns its own padding (tables, lists with dividers). */
  flush?: boolean;
  className?: string;
}

export const TemplateCard = ({
  title,
  readout,
  action,
  children,
  flush = false,
  className,
}: TemplateCardProps): JSX.Element => {
  const layoutStyles = useLayoutStyles();
  return (
    <DashboardCard
      title={title}
      description={readout ?? undefined}
      action={action}
      className={mergeClasses(layoutStyles.card, className)}
      bodyClassName={flush ? layoutStyles.flush : layoutStyles.body}
    >
      {children}
    </DashboardCard>
  );
};
