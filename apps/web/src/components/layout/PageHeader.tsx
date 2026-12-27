import { Caption1, Link, makeStyles, Subtitle1, tokens } from "@fluentui/react-components";
import { Fragment, type JSX, type ReactNode } from "react";
import { useHref, useLinkClickHandler } from "react-router-dom";
import type { BreadcrumbItem } from "@/app/types";
import { embedded, workbenchUrl } from "@/lib/mount";
import { ui } from "@/lib/ui-tokens";

/** A page's title row: its ancestors as links, the title, its status, its main action. */

const useStyles = makeStyles({
  header: {
    display: "flex",
    alignItems: "center",
    columnGap: tokens.spacingHorizontalM,
    flexShrink: 0,
    minWidth: 0,
    minHeight: ui.row.regular,
    paddingTop: tokens.spacingVerticalM,
    paddingInline: tokens.spacingHorizontalXXL,
  },
  crumb: {
    flexShrink: 1,
    minWidth: 0,
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
  },
  separator: { color: tokens.colorNeutralForeground3 },
  title: {
    margin: 0,
    minWidth: 0,
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
  },
  grow: { flexGrow: 1 },
});

export interface PageHeaderProps {
  title: string;
  titleTooltip?: string;
  trail?: readonly BreadcrumbItem[];
  status?: ReactNode;
  primary?: ReactNode;
}

const AncestorLink = ({ label, to }: { label: string; to: string }): JSX.Element => {
  const styles = useStyles();
  const href = useHref(to);
  const follow = useLinkClickHandler<HTMLAnchorElement>(to);
  // The embedded page has no ancestors of its own: they open in the workbench.
  const target = embedded
    ? { href: workbenchUrl(to), target: "_blank", rel: "noopener" }
    : { href, onClick: follow };
  return (
    <Link as="a" appearance="subtle" className={styles.crumb} {...target}>
      {label}
    </Link>
  );
};

const Crumb = ({ item }: { item: BreadcrumbItem }): JSX.Element =>
  item.to ? <AncestorLink label={item.label} to={item.to} /> : <span>{item.label}</span>;

export function PageHeader({
  title,
  titleTooltip,
  trail = [],
  status,
  primary,
}: PageHeaderProps): JSX.Element {
  const styles = useStyles();
  return (
    <header className={styles.header} data-slot="page-header">
      {trail.map((item) => (
        <Fragment key={`${item.kind}:${item.label}`}>
          <Crumb item={item} />
          <Caption1 aria-hidden className={styles.separator}>
            /
          </Caption1>
        </Fragment>
      ))}
      <Subtitle1 as="h1" className={styles.title} title={titleTooltip ?? title}>
        {title}
      </Subtitle1>
      {status}
      <span className={styles.grow} />
      {primary}
    </header>
  );
}
