import { makeStyles, mergeClasses, shorthands, tokens } from "@fluentui/react-components";
import { ui } from "@/lib/ui-tokens";

// ─────────────────────────────────────────────────────────────────────────────
// Unit meter — one mark per item, so "3 running, 1 queued" is seen as four
// marks before it is read as a number, and each mark names the item it is.
// A mark may carry a level (elapsed time against a typical duration); a dashed
// reference rule then shows where "typical" sits, so the overdue mark stands
// above it. Drawn by Vega: hover names the item, click opens it. Marks past the
// capacity fold into a "+N".
// ─────────────────────────────────────────────────────────────────────────────

import { type JSX, type ReactNode, useMemo } from "react";

import type { ChartGroupId } from "@/app/status/vocabulary";

import { useStatusColors } from "../InstrumentChart";
import { UNIT_HEIGHT, UNIT_STEP, unitSpec } from "./vega/instrumentSpecs";
import { OverviewChart } from "./vega/OverviewChart";

const useLayoutStyles = makeStyles({
  row: {
    display: "flex",
    minWidth: "0",
    alignItems: "center",
    gap: tokens.spacingHorizontalS,
  },
  detail: {
    height: ui.row.regular,
    minWidth: ui.row.regular,
    flex: "1",
    borderRadius: tokens.borderRadiusMedium,
    ...shorthands.borderStyle("dashed"),
    ...shorthands.borderWidth(ui.marker.hairline),
    ...shorthands.borderColor(tokens.colorNeutralStroke2),
  },
  caption: {
    flexShrink: "0",
    fontSize: tokens.fontSizeBase200,
    lineHeight: tokens.lineHeightBase200,
    color: tokens.colorNeutralForeground2,
  },
  content: {
    minWidth: "0",
  },
  unitMeterRow: {
    display: "flex",
    minWidth: "0",
    alignItems: "flex-end",
    gap: tokens.spacingHorizontalS,
  },
  identifier: {
    paddingBottom: tokens.spacingVerticalXS,
    fontFamily: tokens.fontFamilyMonospace,
    fontSize: tokens.fontSizeBase200,
    lineHeight: tokens.lineHeightBase200,
    fontVariantNumeric: "tabular-nums",
    color: tokens.colorNeutralForeground2,
  },
  unitMeterCaption: {
    marginTop: tokens.spacingVerticalXS,
    fontSize: tokens.fontSizeBase200,
    lineHeight: tokens.lineHeightBase200,
    color: tokens.colorNeutralForeground2,
  },
});

export interface UnitMark {
  key: string;
  status: ChartGroupId;
  /** What this one item is: its name and its age. */
  title: string;
  /** Filled share of the slot, 0..1. Omit for a full mark. */
  level?: number;
  /** Waiting work is drawn as an outline. */
  outline?: boolean;
}

interface UnitMeterProps {
  marks: readonly UnitMark[];
  /** Whole-meter description for assistive tech. */
  label: string;
  /** Height share (0..1) of the "typical" rule across levelled marks. */
  reference?: number;
  /** Under the meter: what the marks are ordered by, or what the rule means — a symbol, ideally. */
  note?: ReactNode;
  onPick?: (key: string) => void;
  /** Marks drawn before the rest fold into "+N". */
  capacity?: number;
  /** What an empty meter says, beside a dashed track. */
  emptyLabel: string;
  className?: string;
}

const clamp01 = (value: number): number => Math.min(1, Math.max(0, value));

export const UnitMeter = ({
  marks,
  label,
  reference,
  note,
  onPick,
  capacity = 18,
  emptyLabel,
  className,
}: UnitMeterProps): JSX.Element => {
  const layoutStyles = useLayoutStyles();

  const colors = useStatusColors();
  const shown = useMemo(() => marks.slice(0, capacity), [marks, capacity]);
  const folded = marks.length - shown.length;
  const ref = reference === undefined ? null : clamp01(reference);
  const data = useMemo(
    () => ({
      units: shown.map((mark, order) => ({
        key: mark.key,
        order,
        level: mark.level === undefined ? 1 : Math.max(0.08, clamp01(mark.level)),
        levelled: mark.level !== undefined,
        outline: Boolean(mark.outline),
        color: colors[mark.status],
        tip: mark.title,
      })),
    }),
    [shown, colors],
  );

  if (marks.length === 0) {
    return (
      <div className={mergeClasses(layoutStyles.row, className)}>
        <span aria-hidden className={layoutStyles.detail} />
        <span className={layoutStyles.caption}>{emptyLabel}</span>
      </div>
    );
  }

  return (
    <div className={mergeClasses(layoutStyles.content, className)}>
      <div className={layoutStyles.unitMeterRow}>
        <OverviewChart
          label={label}
          spec={(palette) => unitSpec(palette, ref)}
          specKey={`units:${ref}`}
          data={data}
          width={shown.length * UNIT_STEP}
          height={UNIT_HEIGHT}
          onPick={onPick}
        />
        {folded > 0 ? <span className={layoutStyles.identifier}>+{folded}</span> : null}
      </div>
      {note ? <div className={layoutStyles.unitMeterCaption}>{note}</div> : null}
    </div>
  );
};
