/**
 * One chart and its header: the name, the latest value or a key, and what the
 * reader can do with it (pin, enlarge). The actions show on hover and focus.
 */

import {
  Body1,
  Body1Strong,
  Dialog,
  DialogBody,
  DialogContent,
  DialogSurface,
  DialogTitle,
  makeStyles,
  mergeClasses,
  tokens,
} from "@fluentui/react-components";
import { ArrowMaximizeRegular, PinFilled, PinOffRegular, PinRegular } from "@fluentui/react-icons";
import { type JSX, type ReactNode, useState } from "react";
import { IconAction } from "@/app/components/entity/view";
import { ui } from "@/lib/ui-tokens";

/** Plot heights, in px as Vega takes them. */
export const CHART_HEIGHT = { grid: 156, full: 300, enlarged: 480 } as const;

const useStyles = makeStyles({
  card: {
    minWidth: 0,
    // The actions take the value's place, so a page at rest shows names and values only.
    "& [data-actions]": { opacity: 0 },
    "&:hover [data-actions], &:focus-within [data-actions]": { opacity: 1 },
    "&:hover [data-value], &:focus-within [data-value]": { opacity: 0 },
  },
  header: {
    display: "flex",
    alignItems: "center",
    columnGap: tokens.spacingHorizontalXS,
    minWidth: 0,
    minHeight: ui.row.small,
  },
  full: { columnGap: tokens.spacingHorizontalM, minHeight: ui.row.regular },
  end: { display: "grid", flexShrink: 0, alignItems: "center", justifyItems: "end" },
  layer: { gridRowStart: 1, gridColumnStart: 1 },
  title: { flexGrow: 1, minWidth: 0, margin: 0 },
  value: { fontVariantNumeric: "tabular-nums", pointerEvents: "none" },
  actions: { display: "flex" },
  dialog: { width: ui.viewport.dialog, maxWidth: ui.measure.workspace },
});

export interface ChartCardProps {
  title: string;
  value?: string;
  /** Beside the title of a full-width chart: which line is which. */
  legend?: ReactNode;
  /** A full-width chart, for a view of few charts. */
  full?: boolean;
  /** Undefined when this chart cannot be pinned. */
  pin?: { pinned: boolean; disabled: boolean; onToggle: () => void };
  /** The plot at a height; drawn again, larger, in the dialog. */
  chart: (height: number, wide: boolean) => ReactNode;
}

export const ChartCard = ({
  title,
  value,
  legend,
  full = false,
  pin,
  chart,
}: ChartCardProps): JSX.Element => {
  const styles = useStyles();
  const [enlarged, setEnlarged] = useState(false);
  const Title = full ? Body1Strong : Body1;
  return (
    <section aria-label={title} className={styles.card}>
      <div className={mergeClasses(styles.header, full && styles.full)}>
        <Title as="h3" truncate wrap={false} block title={title} className={styles.title}>
          {title}
        </Title>
        {legend}
        {pin?.pinned ? <PinFilled aria-hidden /> : null}
        <span className={styles.end}>
          {value ? (
            <Body1 className={mergeClasses(styles.layer, styles.value)} data-value="">
              {value}
            </Body1>
          ) : null}
          <span className={mergeClasses(styles.layer, styles.actions)} data-actions="">
            {pin ? (
              <IconAction
                label={pin.pinned ? `Unpin ${title}` : `Pin ${title}`}
                icon={pin.pinned ? PinOffRegular : PinRegular}
                disabled={pin.disabled}
                onClick={pin.onToggle}
              />
            ) : null}
            <IconAction
              label={`Enlarge ${title}`}
              icon={ArrowMaximizeRegular}
              onClick={() => setEnlarged(true)}
            />
          </span>
        </span>
      </div>
      {chart(full ? CHART_HEIGHT.full : CHART_HEIGHT.grid, full)}
      <Dialog open={enlarged} onOpenChange={(_, data) => setEnlarged(data.open)}>
        <DialogSurface className={styles.dialog}>
          <DialogBody>
            <DialogTitle>{title}</DialogTitle>
            <DialogContent>{enlarged ? chart(CHART_HEIGHT.enlarged, true) : null}</DialogContent>
          </DialogBody>
        </DialogSurface>
      </Dialog>
    </section>
  );
};
