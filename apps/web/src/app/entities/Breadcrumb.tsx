import { makeStyles, mergeClasses, tokens } from "@fluentui/react-components";
// Breadcrumb row (L00): 22px under the editor tabs — project › experiment ›
// run › attempt. Ancestors are links and the current page is plain text.
// Driven by ``buildTrail`` from the active editor; it lives once in the shell.

import { ChevronRightRegular } from "@fluentui/react-icons";
import { Fragment, type JSX } from "react";
import { Link } from "react-router-dom";
import type { BreadcrumbItem } from "@/app/types";
import { embedded, workbenchUrl } from "@/lib/mount";

const useLayoutStyles = makeStyles({
  breadcrumb: {
    boxSizing: "content-box",
    display: "flex",
    height: "1.375rem",
    minWidth: "0",
    flex: "none",
    alignItems: "center",
    gap: tokens.spacingHorizontalXXS,
    overflow: "hidden",
    backgroundColor: tokens.colorNeutralBackground1,
    paddingInline: tokens.spacingHorizontalXXL,
    paddingTop: "4px",
    fontSize: tokens.fontSizeBase200,
    lineHeight: tokens.lineHeightBase200,
    color: tokens.colorNeutralForeground2,
  },
  label: {
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
  },
  icon: {
    width: "0.875rem",
    height: "0.875rem",
    flex: "none",
    opacity: 0.6,
  },
  link: {
    color: tokens.colorBrandForegroundLink,
    textDecorationLine: "none",
    display: "flex",
    minWidth: "0",
    alignItems: "center",
    gap: "4px",
    borderRadius: tokens.borderRadiusMedium,
    paddingInline: "4px",
    "&:hover": {
      textDecorationLine: "underline",
      backgroundColor: tokens.colorNeutralBackground1Hover,
      color: tokens.colorNeutralForeground1,
    },
    "&:focus-visible": {
      outlineStyle: "solid",
      outline: "2px solid var(--colorStrokeFocus2)",
    },
  },
  row: {
    display: "flex",
    minWidth: "0",
    alignItems: "center",
    gap: "4px",
    paddingInline: "4px",
  },
  text: {
    color: tokens.colorNeutralForeground1,
  },
});

interface BreadcrumbProps {
  items: BreadcrumbItem[];
}

export const Breadcrumb = ({ items }: BreadcrumbProps): JSX.Element | null => {
  const layoutStyles = useLayoutStyles();

  // One crumb still shows: a project page reads "distil-mace-les" (frame p-ov).
  if (items.length === 0) return null;
  return (
    <nav aria-label="Breadcrumb" className={layoutStyles.breadcrumb}>
      {items.map((item, index) => {
        const isLast = index === items.length - 1;
        const body = <span className={layoutStyles.label}>{item.label}</span>;
        return (
          <Fragment key={`${item.kind}:${item.label}`}>
            {index > 0 && <ChevronRightRegular className={layoutStyles.icon} aria-hidden />}
            {item.to && !isLast ? (
              embedded ? (
                <a
                  href={workbenchUrl(item.to)}
                  target="_blank"
                  rel="noopener"
                  className={layoutStyles.link}
                >
                  {body}
                </a>
              ) : (
                <Link to={item.to} title={item.label} className={layoutStyles.link}>
                  {body}
                </Link>
              )
            ) : (
              <span
                title={item.label}
                aria-current={isLast ? "page" : undefined}
                className={mergeClasses(layoutStyles.row, isLast && layoutStyles.text)}
              >
                {body}
              </span>
            )}
          </Fragment>
        );
      })}
    </nav>
  );
};
