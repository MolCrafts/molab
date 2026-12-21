import { makeStyles, mergeClasses, shorthands, tokens } from "@fluentui/react-components";
import { ui } from "@/lib/ui-tokens";

// ─────────────────────────────────────────────────────────────────────────────
// The frame every overview gauge sits in. Not a card: a hairline rule above, a
// label on the rule, and a right-aligned readout carrying the one number the
// gauge is for. Composition — uneven columns, rows of different height — is
// the page's job; the frame stays out of the way so it can.
// ─────────────────────────────────────────────────────────────────────────────

import { type JSX, type ReactNode, useId } from "react";

const useLayoutStyles = makeStyles({
  section: {
    minWidth: "0",
    borderTopStyle: "solid",
    borderTopWidth: ui.marker.hairline,
    ...shorthands.borderColor(tokens.colorNeutralStroke2),
  },
  header: {
    display: "flex",
    minWidth: "0",
    alignItems: "baseline",
    gap: tokens.spacingHorizontalM,
    paddingTop: tokens.spacingVerticalS,
    paddingBottom: tokens.spacingVerticalS,
  },
  h3: {
    flexShrink: "0",
    fontSize: tokens.fontSizeBase200,
    lineHeight: tokens.lineHeightBase200,
    fontWeight: tokens.fontWeightMedium,
    color: tokens.colorNeutralForeground1,
  },
  caption: {
    marginLeft: "auto",
    minWidth: "0",
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
    textAlign: "right",
    fontSize: tokens.fontSizeBase200,
    lineHeight: tokens.lineHeightBase200,
    color: tokens.colorNeutralForeground2,
  },
  identifier: {
    fontFamily: tokens.fontFamilyMonospace,
    fontVariantNumeric: "tabular-nums",
    color: tokens.colorNeutralForeground1,
  },
});

interface GaugeProps {
  title: string;
  /** The number this gauge exists for, already phrased: "median 48m". */
  readout?: ReactNode;
  children: ReactNode;
  className?: string;
}

export const Gauge = ({ title, readout, children, className }: GaugeProps): JSX.Element => {
  const layoutStyles = useLayoutStyles();

  const headingId = useId();
  return (
    <section aria-labelledby={headingId} className={mergeClasses(layoutStyles.section, className)}>
      <header className={layoutStyles.header}>
        <h3 id={headingId} className={layoutStyles.h3}>
          {title}
        </h3>
        {readout != null ? <p className={layoutStyles.caption}>{readout}</p> : null}
      </header>
      {children}
    </section>
  );
};

/** A numeral inside a readout sentence. */
export const Figure = ({
  children,
  className,
}: {
  children: ReactNode;
  className?: string;
}): JSX.Element => {
  const layoutStyles = useLayoutStyles();
  return <span className={mergeClasses(layoutStyles.identifier, className)}>{children}</span>;
};
