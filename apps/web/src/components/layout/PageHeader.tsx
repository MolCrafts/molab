import { makeStyles, mergeClasses, tokens } from "@fluentui/react-components";
/**
 * Page header — one title and one action cluster for a work surface.
 *
 * Domain-free block. Products decide the icon, title, and actions; this block
 * keeps title hierarchy and toolbar geometry consistent without adding cards.
 */

import type { ComponentType, JSX, ReactNode } from "react";

const useLayoutStyles = makeStyles({
  header: {
    backgroundColor: tokens.colorNeutralBackground1,
  },
  row: {
    display: "flex",
    minHeight: "32px",
    minWidth: "0",
    alignItems: "center",
    gap: tokens.spacingHorizontalS,
    paddingInline: tokens.spacingHorizontalS,
    paddingBlock: "4px",
  },
  text: {
    display: "none",
    width: "28px",
    height: "28px",
    flex: "none",
    alignItems: "center",
    justifyContent: "center",
    color: tokens.colorNeutralForeground2,
    "@media (width >= 40rem)": {
      display: "flex",
    },
  },
  icon: {
    width: "1rem",
    height: "1rem",
  },
  pageHeaderRow: {
    display: "flex",
    minWidth: "0",
    flex: "1",
    flexWrap: "wrap",
    alignItems: "center",
    gap: tokens.spacingHorizontalS,
  },
  h1: {
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
    fontSize: tokens.fontSizeBase300,
    lineHeight: tokens.lineHeightBase300,
    fontWeight: tokens.fontWeightMedium,
    color: tokens.colorNeutralForeground1,
  },
  pageHeaderRow2: {
    display: "flex",
    flex: "none",
    alignItems: "center",
    gap: tokens.spacingHorizontalXXS,
  },
});

export interface PageHeaderProps {
  icon?: ComponentType<{ className?: string }>;
  title: string;
  titleTooltip?: string;
  /** Sits immediately after the title (tags, a badge). */
  afterTitle?: ReactNode;
  actions?: ReactNode;
  className?: string;
}

export function PageHeader({
  icon: Icon,
  title,
  titleTooltip,
  afterTitle,
  actions,
  className,
}: PageHeaderProps): JSX.Element {
  const layoutStyles = useLayoutStyles();

  return (
    <header className={mergeClasses(layoutStyles.header, className)} data-slot="page-header">
      <div className={layoutStyles.row}>
        {Icon ? (
          <div className={layoutStyles.text}>
            <Icon className={layoutStyles.icon} aria-hidden />
          </div>
        ) : null}
        <div className={layoutStyles.pageHeaderRow}>
          <h1 className={layoutStyles.h1} title={titleTooltip ?? title}>
            {title}
          </h1>
          {afterTitle}
        </div>
        {actions ? <div className={layoutStyles.pageHeaderRow2}>{actions}</div> : null}
      </div>
    </header>
  );
}
