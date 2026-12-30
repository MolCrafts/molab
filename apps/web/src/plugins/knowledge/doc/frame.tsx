import { makeStyles, mergeClasses, shorthands, tokens } from "@fluentui/react-components";
import { ui } from "@/lib/ui-tokens";

/**
 * The shared chrome of a `<molab-…>` component (L10): a white box with a
 * hairline border on the page tint, an optional footer line, and the states
 * every component shares (loading, a reference that does not resolve, a bad
 * attribute). Components never invent their own box.
 */

import type { JSX, ReactNode } from "react";

const useLayoutStyles = makeStyles({
  scrollArea: {
    overflow: "hidden",
    borderRadius: tokens.borderRadiusMedium,
    ...shorthands.borderStyle("solid"),
    ...shorthands.borderWidth(ui.marker.hairline),
    ...shorthands.borderColor(tokens.colorNeutralStroke2),
    backgroundColor: tokens.colorNeutralBackground1,
    fontSize: tokens.fontSizeBase300,
    lineHeight: tokens.lineHeightBase300,
  },
  row: {
    display: "flex",
    height: ui.row.compact,
    alignItems: "center",
    gap: tokens.spacingHorizontalS,
    borderTopStyle: "solid",
    borderTopWidth: ui.marker.hairline,
    ...shorthands.borderColor(tokens.colorNeutralStroke2),
    paddingInline: tokens.spacingHorizontalM,
    fontSize: tokens.fontSizeBase200,
    lineHeight: tokens.lineHeightBase200,
    color: tokens.colorNeutralForeground2,
  },
  componentNoticeRow: {
    display: "flex",
    alignItems: "center",
    gap: tokens.spacingHorizontalS,
    borderRadius: tokens.borderRadiusMedium,
    ...shorthands.borderStyle("dashed"),
    ...shorthands.borderWidth(ui.marker.hairline),
    ...shorthands.borderColor(tokens.colorNeutralStroke2),
    paddingInline: tokens.spacingHorizontalM,
    paddingBlock: tokens.spacingVerticalS,
    fontSize: tokens.fontSizeBase200,
    lineHeight: tokens.lineHeightBase200,
    color: tokens.colorNeutralForeground2,
  },
  identifier: {
    fontFamily: tokens.fontFamilyMonospace,
  },
});

export const ComponentFrame = ({
  children,
  footer,
  className,
  label,
}: {
  children: ReactNode;
  /** A muted line under the content (source, "live", an ↗). */
  footer?: ReactNode;
  className?: string;
  /** Accessible name of the block. */
  label?: string;
}): JSX.Element => {
  const layoutStyles = useLayoutStyles();
  return (
    <section aria-label={label} className={mergeClasses(layoutStyles.scrollArea, className)}>
      {children}
      {footer ? <div className={layoutStyles.row}>{footer}</div> : null}
    </section>
  );
};

/** A component that cannot draw: its name and why, in one muted line. */
export const ComponentNotice = ({
  name,
  children,
}: {
  name: string;
  children: ReactNode;
}): JSX.Element => {
  const layoutStyles = useLayoutStyles();
  return (
    <div role="note" className={layoutStyles.componentNoticeRow}>
      <span className={layoutStyles.identifier}>&lt;{name}&gt;</span>
      <span>{children}</span>
    </div>
  );
};

/** Loading placeholder sized like one row. */
export const ComponentLoading = ({ name }: { name: string }): JSX.Element => (
  <ComponentNotice name={name}>Loading…</ComponentNotice>
);
