import { makeStyles, mergeClasses, shorthands, tokens } from "@fluentui/react-components";

import type { ReactNode } from "react";

import { DashboardCard } from "./Dashboard";

const useLayoutStyles = makeStyles({
  scrollArea: {
    flex: "1",
    overflow: "auto",
  },
  grid: {
    display: "grid",
    minHeight: "100%",
    columnGap: tokens.spacingHorizontalL,
    rowGap: tokens.spacingVerticalL,
    padding: tokens.spacingHorizontalL,
  },
  content: {
    "@media (width >= 80rem)": {
      gridTemplateColumns: "var(--molab-overview-grid-columns)",
    },
  },
  overviewPageContent: {
    minWidth: "0",
    "& > :not(:last-child)": {
      marginBlockEnd: tokens.spacingVerticalL,
    },
  },
  aside: {
    minWidth: "0",
    "& > :not(:last-child)": {
      marginBlockEnd: tokens.spacingVerticalL,
    },
    borderTopStyle: "solid",
    borderTopWidth: "1px",
    ...shorthands.borderColor("color-mix(in oklab, var(--colorNeutralStroke2) 60%, transparent)"),
    paddingTop: tokens.spacingVerticalL,
    "@media (width >= 80rem)": {
      borderLeftStyle: "solid",
      borderLeftWidth: "1px",
      borderTopStyle: "solid",
      borderTopWidth: "0",
      paddingLeft: tokens.spacingHorizontalL,
      paddingTop: "0",
    },
  },
  text: {
    marginBottom: tokens.spacingVerticalM,
    maxWidth: "42rem",
    fontSize: tokens.fontSizeBase300,
    lineHeight: tokens.lineHeightBase300,
    color: tokens.colorNeutralForeground2,
  },
  overviewHighlightContent: {
    borderLeftStyle: "solid",
    borderLeftWidth: "1px",
    ...shorthands.borderColor("color-mix(in oklab, var(--colorNeutralStroke2) 70%, transparent)"),
    paddingBlock: "4px",
    paddingLeft: tokens.spacingHorizontalM,
  },
  caption: {
    fontSize: tokens.fontSizeBase200,
    lineHeight: tokens.lineHeightBase200,
    color: tokens.colorNeutralForeground2,
  },
  overviewHighlightText: {
    marginTop: "4px",
    minWidth: "0",
    overflowWrap: "break-word",
    fontSize: tokens.fontSizeBase600,
    lineHeight: tokens.lineHeightBase600,
    fontWeight: tokens.fontWeightSemibold,
    letterSpacing: "-0.02em",
    color: tokens.colorNeutralForeground1,
  },
  overviewHighlightCaption: {
    marginTop: "4px",
    fontSize: tokens.fontSizeBase200,
    lineHeight: "20px",
    color: tokens.colorNeutralForeground2,
  },
  overviewHighlightGridGrid: {
    display: "grid",
    columnGap: tokens.spacingHorizontalL,
    rowGap: tokens.spacingVerticalM,
    "@media (width >= 40rem)": {
      gridTemplateColumns: "repeat(2, minmax(0, 1fr))",
    },
    "@media (width >= 80rem)": {
      gridTemplateColumns: "repeat(1, minmax(0, 1fr))",
    },
  },
});

interface OverviewPageProps {
  children: ReactNode;
  aside?: ReactNode;
  className?: string;
}

export const OverviewPage = ({ children, aside, className }: OverviewPageProps): JSX.Element => {
  const layoutStyles = useLayoutStyles();

  return (
    <div className={mergeClasses(layoutStyles.scrollArea, className)}>
      <div className={mergeClasses(layoutStyles.grid, Boolean(aside) && layoutStyles.content)}>
        <div className={layoutStyles.overviewPageContent}>{children}</div>
        {aside && <aside className={layoutStyles.aside}>{aside}</aside>}
      </div>
    </div>
  );
};

interface OverviewSectionProps {
  title: string;
  description?: ReactNode;
  children: ReactNode;
  className?: string;
}

/** Section on an overview. Renders `DashboardCard` so every tab shares one block. */
export const OverviewSection = ({
  title,
  description,
  children,
  className,
}: OverviewSectionProps): JSX.Element => {
  const layoutStyles = useLayoutStyles();
  return (
    <DashboardCard title={title} className={className}>
      {description ? <p className={layoutStyles.text}>{description}</p> : null}
      {children}
    </DashboardCard>
  );
};

interface OverviewHighlightProps {
  label: string;
  value: ReactNode;
  detail?: ReactNode;
}

export const OverviewHighlight = ({
  label,
  value,
  detail,
}: OverviewHighlightProps): JSX.Element => {
  const layoutStyles = useLayoutStyles();

  return (
    <div className={layoutStyles.overviewHighlightContent}>
      <div className={layoutStyles.caption}>{label}</div>
      <div className={layoutStyles.overviewHighlightText}>{value}</div>
      {detail && <div className={layoutStyles.overviewHighlightCaption}>{detail}</div>}
    </div>
  );
};

interface OverviewHighlightGridProps {
  children: ReactNode;
}

export const OverviewHighlightGrid = ({ children }: OverviewHighlightGridProps): JSX.Element => {
  const layoutStyles = useLayoutStyles();

  return <div className={layoutStyles.overviewHighlightGridGrid}>{children}</div>;
};
