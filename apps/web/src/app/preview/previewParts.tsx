import { makeStyles, mergeClasses, tokens } from "@fluentui/react-components";
import { StatusIcon } from "@/components/workbench/StatusBadge";
import { ui } from "@/lib/ui-tokens";
/** Level 2 / Level 3 pieces every Preview body is built from (L12). */

import type { JSX, ReactNode } from "react";

import { CHART_GROUPS, type StatusCounts } from "@/app/status/vocabulary";

const useLayoutStyles = makeStyles({
  row: {
    display: "flex",
    minWidth: "0",
    alignItems: "center",
    gap: tokens.spacingHorizontalS,
    fontSize: tokens.fontSizeBase500,
    lineHeight: tokens.lineHeightBase500,
    fontWeight: tokens.fontWeightSemibold,
  },
  label: {
    minWidth: "0",
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
    color: tokens.colorNeutralForeground1,
  },
  text: {
    marginLeft: "auto",
    flex: "none",
    fontSize: tokens.fontSizeBase300,
    lineHeight: tokens.lineHeightBase300,
    fontWeight: tokens.fontWeightRegular,
    fontVariantNumeric: "tabular-nums",
    color: tokens.colorNeutralForeground2,
  },
  previewEvidenceText: {
    overflow: "hidden",
    display: "-webkit-box",
    WebkitBoxOrient: "vertical",
    WebkitLineClamp: "2",
    overflowWrap: "break-word",
    paddingLeft: tokens.spacingHorizontalXXL,
    fontSize: tokens.fontSizeBase300,
    lineHeight: tokens.lineHeightBase300,
    color: tokens.colorNeutralForeground2,
  },
  ul: {
    display: "flex",
    flexWrap: "wrap",
    columnGap: tokens.spacingHorizontalM,
    rowGap: tokens.spacingVerticalXS,
    paddingLeft: tokens.spacingHorizontalXXL,
    fontSize: tokens.fontSizeBase200,
    lineHeight: tokens.lineHeightBase200,
    color: tokens.colorNeutralForeground2,
  },
  li: {
    display: "flex",
    alignItems: "center",
    gap: tokens.spacingHorizontalXS,
  },
  previewRowLi: {
    display: "flex",
    height: ui.row.compact,
    minWidth: "0",
    alignItems: "center",
    gap: tokens.spacingHorizontalS,
  },
  previewRowLabel: {
    minWidth: "0",
    flex: "1",
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
  },
  previewRowText: {
    flex: "none",
    fontVariantNumeric: "tabular-nums",
    color: tokens.colorNeutralForeground2,
  },
});

/**
 * The verdict line: glyph · status word · what it is about · the figure at the
 * right. A container passes `word={null}` and says its own line instead.
 */
export const PreviewVerdict = ({
  status,
  subject,
  right,
}: {
  /** Any status word (the vocabulary words and colours it), or none. */
  status: string | "none";
  subject?: ReactNode;
  right?: ReactNode;
}): JSX.Element => {
  const layoutStyles = useLayoutStyles();
  return (
    // Icon OR text (retrofit R3): the glyph carries the status; the subject says what.
    <div className={layoutStyles.row}>
      {status !== "none" ? <StatusIcon status={status} /> : null}
      {subject ? <span className={layoutStyles.label}>{subject}</span> : null}
      {right ? <span className={layoutStyles.text}>{right}</span> : null}
    </div>
  );
};

/** Level 3: the one line of evidence, under the verdict's text column. */
export const PreviewEvidence = ({ children }: { children: ReactNode }): JSX.Element => {
  const layoutStyles = useLayoutStyles();
  return <p className={layoutStyles.previewEvidenceText}>{children}</p>;
};

/** Words that name the bar's colours — a key, not a tally (counts are in the tooltip). */
export const StatusWords = ({ counts }: { counts: StatusCounts }): JSX.Element => {
  const layoutStyles = useLayoutStyles();
  return (
    <ul className={layoutStyles.ul}>
      {CHART_GROUPS.filter((group) => counts[group.id] > 0).map((group) => (
        <li key={group.id} className={layoutStyles.li}>
          <StatusIcon status={group.id} />
          {group.label.toLowerCase()}
        </li>
      ))}
    </ul>
  );
};

/** A list row inside a Preview: glyph, a re-targeting name, a quiet figure. */
export const PreviewRow = ({
  status,
  children,
  figure,
  className,
}: {
  status?: string;
  children: ReactNode;
  figure?: ReactNode;
  className?: string;
}): JSX.Element => {
  const layoutStyles = useLayoutStyles();
  return (
    <li className={mergeClasses(layoutStyles.previewRowLi, className)}>
      {status ? <StatusIcon status={status} /> : null}
      <span className={layoutStyles.previewRowLabel}>{children}</span>
      {figure ? <span className={layoutStyles.previewRowText}>{figure}</span> : null}
    </li>
  );
};
