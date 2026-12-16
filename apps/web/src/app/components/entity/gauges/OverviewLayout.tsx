import { Button, makeStyles, mergeClasses, shorthands, tokens } from "@fluentui/react-components";

// ─────────────────────────────────────────────────────────────────────────────
// The frame every Overview tab shares: a canvas with a generous margin, one
// centred column with air between its sections, and a section heading that is
// a name on a hairline plus the one readout the section exists for. Air is the
// separator; nothing here draws a box.
// ─────────────────────────────────────────────────────────────────────────────

import { AutosumRegular } from "@fluentui/react-icons";
import type { JSX, ReactNode } from "react";
import { FINISHED_GROUPS, type StatusCounts } from "@/app/status/vocabulary";

import { DashboardCanvas, OverviewSurface } from "../Dashboard";
import { StatusTally, Tally } from "./Glyph";

const useLayoutStyles = makeStyles({
  compact: { paddingInline: tokens.spacingHorizontalL, paddingBlock: tokens.spacingVerticalS },
  dashboardCanvas: {
    boxSizing: "border-box",
    marginInline: 0,
    paddingInline: tokens.spacingHorizontalXXL,
    paddingBlock: tokens.spacingVerticalXL,
  },
  content: {
    width: "100%",
    maxWidth: "1120px",
    display: "grid",
    gap: tokens.spacingVerticalXXL,
    "@media (min-width: 120rem)": { maxWidth: "none" },
  },
  section: {
    minWidth: "0",
  },
  header: {
    display: "flex",
    minWidth: "0",
    flexWrap: "wrap",
    alignItems: "baseline",
    columnGap: tokens.spacingHorizontalM,
    rowGap: "4px",
    borderBottomStyle: "solid",
    borderBottomWidth: "1px",
    ...shorthands.borderColor("color-mix(in oklab, var(--colorNeutralStroke2) 70%, transparent)"),
    paddingBottom: tokens.spacingVerticalS,
  },
  h2: {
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
    fontSize: tokens.fontSizeBase200,
    lineHeight: tokens.lineHeightBase200,
    color: tokens.colorNeutralForeground2,
  },
  gaugeSectionContent: {
    paddingTop: tokens.spacingVerticalL,
  },
  column: {
    display: "flex",
    minWidth: "0",
    flexDirection: "column",
    gap: tokens.spacingHorizontalS,
    fontSize: tokens.fontSizeBase200,
    lineHeight: tokens.lineHeightBase200,
  },
  tally: {
    borderTopStyle: "solid",
    borderTopWidth: "1px",
    ...shorthands.borderColor("color-mix(in oklab, var(--colorNeutralStroke2) 70%, transparent)"),
    paddingTop: "4px",
    color: tokens.colorNeutralForeground2,
  },
  fieldset: {
    display: "flex",
    flexWrap: "wrap",
    alignItems: "center",
    gap: tokens.spacingHorizontalXXS,
  },
  row: {
    display: "inline-flex",
    height: "1.375rem",
    alignItems: "center",
    borderRadius: tokens.borderRadiusMedium,
    paddingInline: tokens.spacingHorizontalS,
    fontSize: tokens.fontSizeBase200,
    lineHeight: tokens.lineHeightBase200,
    color: tokens.colorNeutralForeground2,
  },
  button: {
    "&:hover": {
      backgroundColor: tokens.colorNeutralBackground1Hover,
      color: tokens.colorNeutralForeground1,
    },
  },
  choiceToggleButton: {
    "&:focus-visible": {
      outlineStyle: "solid",
      outline: "2px solid var(--colorStrokeFocus2)",
    },
  },
  text: {
    backgroundColor: tokens.colorNeutralBackground1Hover,
    color: tokens.colorNeutralForeground1,
  },
});

/** An Overview tab body: the scrolling surface, its margin, and the centred column. */
export const OverviewCanvas = ({
  children,
  compact,
}: {
  children: ReactNode;
  compact?: boolean;
}): JSX.Element => {
  const layoutStyles = useLayoutStyles();
  return (
    <OverviewSurface>
      <DashboardCanvas
        className={mergeClasses(layoutStyles.dashboardCanvas, compact && layoutStyles.compact)}
      >
        <OverviewColumn>{children}</OverviewColumn>
      </DashboardCanvas>
    </OverviewSurface>
  );
};

export const OverviewColumn = ({
  children,
  className,
}: {
  children: ReactNode;
  className?: string;
}): JSX.Element => {
  const layoutStyles = useLayoutStyles();
  return <div className={mergeClasses(layoutStyles.content, className)}>{children}</div>;
};

/** A chart's own heading: a name on a hairline, then the one readout it exists for. */
export const GaugeSection = ({
  title,
  readout,
  control,
  children,
}: {
  title: string;
  readout?: ReactNode;
  /** A small control beside the title, such as a choice of grouping. */
  control?: ReactNode;
  children: ReactNode;
}): JSX.Element => {
  const layoutStyles = useLayoutStyles();
  return (
    <section aria-label={title} className={layoutStyles.section}>
      <header className={layoutStyles.header}>
        <h2 className={layoutStyles.h2}>{title}</h2>
        {control}
        {readout != null ? <p className={layoutStyles.caption}>{readout}</p> : null}
      </header>
      <div className={layoutStyles.gaugeSectionContent}>{children}</div>
    </section>
  );
};

/** The success dial's key: each finished outcome as its icon and count, then Σ the basis. */
export const DialLegend = ({
  counts,
  unit = ["execution", "executions"],
  partial = false,
}: {
  counts: StatusCounts;
  unit?: readonly [string, string];
  partial?: boolean;
}): JSX.Element => {
  const layoutStyles = useLayoutStyles();

  const finished = FINISHED_GROUPS.reduce((sum, id) => sum + counts[id], 0);
  const noun = finished === 1 ? unit[0] : unit[1];
  return (
    <div className={layoutStyles.column}>
      {FINISHED_GROUPS.map((id) => (
        <StatusTally key={id} status={id} count={counts[id]} unit={unit[1]} />
      ))}
      {partial && (
        <Tally
          icon={AutosumRegular}
          value={`${finished}+`}
          label={`${finished} finished ${noun}, loaded so far`}
          className={layoutStyles.tally}
        />
      )}
    </div>
  );
};

/** A pressed-button choice for a section's control slot. */
export const ChoiceToggle = <Value extends string>({
  label,
  value,
  choices,
  onChange,
}: {
  label: string;
  value: Value;
  choices: readonly { value: Value; label: string }[];
  onChange: (next: Value) => void;
}): JSX.Element => {
  const layoutStyles = useLayoutStyles();
  return (
    // VS Code toggles: 22px, sans 12px words, the pressed one washed (L06 owner
    // feedback: the mono micro-text segment read "好丑").
    <fieldset aria-label={label} className={layoutStyles.fieldset}>
      {choices.map((choice) => (
        <Button
          appearance="transparent"
          key={choice.value}
          type="button"
          aria-pressed={choice.value === value}
          onClick={() => onChange(choice.value)}
          className={mergeClasses(
            layoutStyles.row,
            layoutStyles.button,
            layoutStyles.choiceToggleButton,
            choice.value === value && layoutStyles.text,
          )}
        >
          {choice.label}
        </Button>
      ))}
    </fieldset>
  );
};
