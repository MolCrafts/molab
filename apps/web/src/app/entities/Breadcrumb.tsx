import { makeStyles, mergeClasses, tokens } from "@fluentui/react-components";
import { ui } from "@/lib/ui-tokens";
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
    height: ui.row.dense,
    minWidth: "0",
    flex: "none",
    alignItems: "center",
    gap: tokens.spacingHorizontalXXS,
    overflow: "hidden",
    backgroundColor: tokens.colorNeutralBackground1,
    paddingInline: tokens.spacingHorizontalXXL,
    paddingTop: tokens.spacingVerticalXS,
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
    width: ui.glyph.small,
    height: ui.glyph.small,
    flex: "none",
    opacity: ui.opacity.muted,
  },
  link: {
    color: tokens.colorBrandForegroundLink,
    textDecorationLine: "none",
    display: "flex",
    minWidth: "0",
    alignItems: "center",
    gap: tokens.spacingHorizontalXS,
    borderRadius: tokens.borderRadiusMedium,
    paddingInline: tokens.spacingHorizontalXS,
    "&:hover": {
      textDecorationLine: "underline",
      backgroundColor: tokens.colorNeutralBackground1Hover,
      color: tokens.colorNeutralForeground1,
    },
    "&:focus-visible": {
      outlineStyle: "solid",
      outline: `${ui.marker.rule} solid var(--colorStrokeFocus2)`,
    },
  },
  row: {
    display: "flex",
    minWidth: "0",
    alignItems: "center",
    gap: tokens.spacingHorizontalXS,
    paddingInline: tokens.spacingHorizontalXS,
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
