/**
 * The frame every molplot surface has: settings on the left, plot on the right.
 *
 * A chart is never only a chart — it is the plot plus the handful of choices
 * that decide what it is showing (axis, smoothing, how replicas combine). Each
 * surface that grew one of these grew its own copy of the same aside: 240px,
 * a title row, a close button, and a rail with the mirror icon when folded.
 * Two of them drifting apart is a tax on whoever moves between the single-run
 * metrics view and the cross-run comparison, since they are the same act of
 * looking at a curve.
 *
 * So the frame is a component and the surfaces contribute content: `settings`
 * is what the aside holds, `settingsFooter` is what stays pinned under it
 * (counts, sources), and the children are the plot. Open state is
 * controlled-optional: a surface that opens the panel on some other event (a
 * card being selected) drives it, and one that does not just says how it
 * starts.
 */
import {
  Button,
  makeStyles,
  mergeClasses,
  shorthands,
  Tooltip,
  tokens,
} from "@fluentui/react-components";
import { PanelLeftContractRegular, PanelLeftExpandRegular } from "@fluentui/react-icons";
import { type JSX, type ReactNode, useState } from "react";
import { ui } from "@/lib/ui-tokens";

const useLayoutStyles = makeStyles({
  row: {
    display: "flex",
    minHeight: "0",
    flex: "1",
    overflow: "hidden",
    backgroundColor: tokens.colorNeutralBackground1,
  },
  aside: {
    display: "flex",
    width: ui.measure.small,
    flexShrink: "0",
    flexDirection: "column",
    gap: tokens.spacingHorizontalL,
    overflowY: "auto",
    borderRightStyle: "solid",
    borderRightWidth: ui.marker.hairline,
    ...shorthands.borderColor(tokens.colorNeutralStroke2),
    backgroundColor: tokens.colorNeutralBackground1,
    paddingInline: tokens.spacingHorizontalL,
    paddingBlock: tokens.spacingVerticalL,
  },
  chartWorkbenchRow: {
    display: "flex",
    alignItems: "center",
    justifyContent: "space-between",
    gap: tokens.spacingHorizontalS,
  },
  label: {
    minWidth: "0",
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
    fontSize: tokens.fontSizeBase400,
    lineHeight: tokens.lineHeightBase400,
    fontWeight: tokens.fontWeightMedium,
    color: tokens.colorNeutralForeground1,
  },
  icon: {
    width: ui.glyph.regular,
    height: ui.glyph.regular,
  },
  column: {
    marginTop: "auto",
    display: "flex",
    flexDirection: "column",
    gap: tokens.spacingHorizontalXS,
    borderTopStyle: "solid",
    borderTopWidth: ui.marker.hairline,
    ...shorthands.borderColor(tokens.colorNeutralStroke2),
    paddingTop: tokens.spacingVerticalM,
    fontSize: tokens.fontSizeBase200,
    lineHeight: tokens.lineHeightBase200,
    color: tokens.colorNeutralForeground2,
  },
  chartWorkbenchColumn: {
    display: "flex",
    width: ui.row.large,
    flexShrink: "0",
    flexDirection: "column",
    alignItems: "center",
    borderRightStyle: "solid",
    borderRightWidth: ui.marker.hairline,
    ...shorthands.borderColor(tokens.colorNeutralStroke2),
    backgroundColor: tokens.colorNeutralBackground1,
    paddingTop: tokens.spacingVerticalM,
  },
  chartWorkbenchColumn2: {
    display: "flex",
    minHeight: "0",
    minWidth: "0",
    flex: "1",
    flexDirection: "column",
    overflow: "hidden",
  },
});

export interface ChartWorkbenchProps {
  /** Controls for what the plot shows. */
  settings: ReactNode;
  /** Pinned below the controls — what was read, how much of it. */
  settingsFooter?: ReactNode;
  /** Heading of the settings aside. */
  settingsTitle?: string;
  /** Uncontrolled initial state. Ignored when `open` is given. */
  defaultOpen?: boolean;
  /** Controlled state, for a surface that opens the panel from elsewhere. */
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  /** The plot, and anything that belongs to it (a legend, a caption). */
  children: ReactNode;
  className?: string;
}

export const ChartWorkbench = ({
  settings,
  settingsFooter,
  settingsTitle = "Display",
  defaultOpen = false,
  open,
  onOpenChange,
  children,
  className,
}: ChartWorkbenchProps): JSX.Element => {
  const layoutStyles = useLayoutStyles();

  const [uncontrolled, setUncontrolled] = useState(defaultOpen);
  const isOpen = open ?? uncontrolled;
  const setOpen = (next: boolean): void => {
    setUncontrolled(next);
    onOpenChange?.(next);
  };

  return (
    <div className={mergeClasses(layoutStyles.row, className)}>
      {isOpen ? (
        <aside className={layoutStyles.aside}>
          <div className={layoutStyles.chartWorkbenchRow}>
            <span className={layoutStyles.label}>{settingsTitle}</span>
            <Tooltip content="Hide display settings" relationship="label">
              <Button
                onClick={() => setOpen(false)}
                appearance="subtle"
                size="small"
                aria-label="Hide display settings"
                icon={<PanelLeftContractRegular className={layoutStyles.icon} />}
              />
            </Tooltip>
          </div>
          {settings}
          {settingsFooter ? <div className={layoutStyles.column}>{settingsFooter}</div> : null}
        </aside>
      ) : (
        <div className={layoutStyles.chartWorkbenchColumn}>
          <Tooltip content="Show display settings" relationship="label">
            <Button
              onClick={() => setOpen(true)}
              appearance="subtle"
              size="small"
              aria-label="Show display settings"
              icon={<PanelLeftExpandRegular className={layoutStyles.icon} />}
            />
          </Tooltip>
        </div>
      )}
      <div className={layoutStyles.chartWorkbenchColumn2}>{children}</div>
    </div>
  );
};
