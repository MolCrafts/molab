/**
 * The body of every Metrics tab: groups that open and close, each a grid of
 * equal charts. No chart is promoted; the ones the reader pinned repeat in a
 * first group. A closed group draws nothing, so a run with hundreds of series
 * opens as fast as one with ten.
 */

import {
  Accordion,
  AccordionHeader,
  AccordionItem,
  AccordionPanel,
  Body1Strong,
  makeStyles,
  tokens,
} from "@fluentui/react-components";
import { PinRegular } from "@fluentui/react-icons";
import { type JSX, type ReactNode, useMemo, useState } from "react";
import { EmptyState } from "@/app/components/entity/EmptyState";
import { Muted } from "@/app/components/entity/view";
import { ui } from "@/lib/ui-tokens";
import { ChartCard } from "@/plugins/molplot/ChartCard";
import { panelTitleOf } from "@/plugins/molplot/MolplotPanels";
import { type MolplotStyle, panelValue } from "@/plugins/molplot/panel-data";
import { SeriesChart } from "@/plugins/molplot/SeriesChart";
import { findCharts, type MetricChart, type MetricGroup } from "./metricGroups";
import type { PinnedMetrics } from "./usePinnedMetrics";

const PINNED = "\u0000pinned";
/** Groups open at first, beside the pinned one: about a screen of charts. */
const OPEN_GROUPS = 3;

const useStyles = makeStyles({
  // The chevron sits on the page inset; Fluent's header brings its own padding.
  sections: { paddingInline: tokens.spacingHorizontalM, paddingBottom: tokens.spacingVerticalXXL },
  heading: { display: "flex", alignItems: "center", columnGap: tokens.spacingHorizontalS },
  grid: {
    display: "grid",
    gridTemplateColumns: `repeat(auto-fill, minmax(min(100%, ${ui.measure.small}), 1fr))`,
    columnGap: tokens.spacingHorizontalXXXL,
    rowGap: tokens.spacingVerticalS,
  },
  none: { paddingInline: tokens.spacingHorizontalXXL, paddingBlock: tokens.spacingVerticalXL },
});

export interface MetricSection extends MetricGroup {
  icon: JSX.Element;
}

const Section = ({
  id,
  icon,
  title,
  count,
  note,
  children,
}: {
  id: string;
  icon: JSX.Element;
  title: string;
  count: number;
  note?: string;
  children: ReactNode;
}): JSX.Element => {
  const styles = useStyles();
  return (
    <AccordionItem value={id}>
      <AccordionHeader as="h2" icon={icon}>
        <span className={styles.heading}>
          <Body1Strong>{title}</Body1Strong>
          <Muted>{count}</Muted>
          {note ? <Muted>{note}</Muted> : null}
        </span>
      </AccordionHeader>
      <AccordionPanel>
        <div className={styles.grid}>{children}</div>
      </AccordionPanel>
    </AccordionItem>
  );
};

export const MetricSections = ({
  groups,
  find,
  style,
  pins,
  latest = false,
  figures,
}: {
  groups: readonly MetricSection[];
  /** Text of Filter metrics. */
  find: string;
  style: MolplotStyle;
  pins: PinnedMetrics;
  /** Name each chart's latest value: one run has one, several runs do not. */
  latest?: boolean;
  /** Charts that are not series: a run's own figures, in a last group. */
  figures?: { icon: JSX.Element; count: number; content: ReactNode };
}): JSX.Element => {
  const styles = useStyles();
  const [chosen, setChosen] = useState<readonly string[] | null>(null);
  const found = useMemo(() => findCharts(groups, find), [groups, find]);
  const pinned = found.flatMap((group) => group.charts).filter((chart) => pins.has(chart.metric));
  const showFigures = figures && figures.count > 0 && find.trim() === "";
  const first = [PINNED, ...found.slice(0, OPEN_GROUPS).map((group) => group.id)];
  const open = find.trim() ? [PINNED, ...found.map((group) => group.id)] : (chosen ?? first);

  if (found.length === 0 && !showFigures)
    return (
      <div className={styles.none}>
        <EmptyState density="compact" title={`No metric matches “${find.trim()}”`} />
      </div>
    );

  const card = (chart: MetricChart, title: string): JSX.Element => (
    <ChartCard
      key={chart.id}
      title={title}
      value={latest ? panelValue(chart.panel, style) : undefined}
      pin={{
        pinned: pins.has(chart.metric),
        disabled: pins.disabled,
        onToggle: () => pins.toggle(chart.metric),
      }}
      chart={(height, wide) => (
        <SeriesChart
          label={title}
          panel={chart.panel}
          style={style}
          height={height}
          wide={wide}
          axes={chart.axes}
        />
      )}
    />
  );
  return (
    <Accordion
      multiple
      collapsible
      className={styles.sections}
      openItems={[...open]}
      onToggle={(_, data) => setChosen(data.openItems as string[])}
    >
      {pinned.length > 0 ? (
        <Section id={PINNED} icon={<PinRegular />} title="Pinned" count={pinned.length}>
          {/* Two tasks can record one quantity: a pinned chart says whose it is. */}
          {pinned.map((chart) =>
            card(
              chart,
              chart.title === chart.panel.title ? chart.metric : `${chart.metric} · ${chart.title}`,
            ),
          )}
        </Section>
      ) : null}
      {found.map((group) => (
        <Section
          key={group.id}
          id={group.id}
          icon={group.icon}
          title={group.title}
          count={group.charts.length}
          note={group.note}
        >
          {group.charts.map((chart) =>
            card(
              chart,
              chart.title === chart.panel.title ? panelTitleOf(chart.panel) : chart.title,
            ),
          )}
        </Section>
      ))}
      {showFigures ? (
        <Section id={"\u0000figures"} icon={figures.icon} title="Figures" count={figures.count}>
          {figures.content}
        </Section>
      ) : null}
    </Accordion>
  );
};
