/** Toolbar parts the three Metrics tabs share: find, narrow the runs, chart settings, a colour key. */

import {
  Button,
  Checkbox,
  makeStyles,
  Popover,
  PopoverSurface,
  PopoverTrigger,
  SearchBox,
  Tooltip,
  tokens,
} from "@fluentui/react-components";
import {
  FilterFilled,
  FilterRegular,
  type FluentIcon,
  SettingsRegular,
} from "@fluentui/react-icons";
import type { JSX, ReactNode } from "react";
import { Muted } from "@/app/components/entity/view";
import { PickField } from "@/components/run/SettingFields";
import { ui } from "@/lib/ui-tokens";
import { ChartLegend } from "@/plugins/molplot/ChartLegend";
import {
  type ColorGroup,
  type ParameterRun,
  parameterValues,
  type RunNarrowing,
  varyingParameters,
} from "./runParameters";

const useStyles = makeStyles({
  find: { width: ui.column.wide, minWidth: ui.column.readout },
  popover: { display: "grid", width: ui.measure.narrow, rowGap: tokens.spacingVerticalXS },
  values: {
    display: "grid",
    justifyItems: "start",
    maxHeight: ui.measure.medium,
    overflow: "auto",
  },
  ramp: { display: "flex", alignItems: "center", columnGap: tokens.spacingHorizontalSNudge },
  swatches: { display: "flex" },
  swatch: { width: ui.marker.large, height: ui.marker.large },
});

export const FindMetrics = ({
  value,
  onChange,
}: {
  value: string;
  onChange: (value: string) => void;
}): JSX.Element => (
  <SearchBox
    appearance="underline"
    size="small"
    aria-label="Filter metrics"
    placeholder="Filter metrics"
    className={useStyles().find}
    value={value}
    onChange={(_, data) => onChange(data.value)}
  />
);

const BarPopover = ({
  label,
  icon: Icon,
  children,
}: {
  label: string;
  icon: FluentIcon;
  children: ReactNode;
}): JSX.Element => (
  <Popover positioning="below-end">
    <PopoverTrigger disableButtonEnhancement>
      <Tooltip content={label} relationship="label">
        <Button size="small" appearance="subtle" icon={<Icon />} />
      </Tooltip>
    </PopoverTrigger>
    <PopoverSurface aria-label={label} className={useStyles().popover}>
      {children}
    </PopoverSurface>
  </Popover>
);

export const ChartSettings = ({ children }: { children: ReactNode }): JSX.Element => (
  <BarPopover label="Chart settings" icon={SettingsRegular}>
    {children}
  </BarPopover>
);

/** Narrow the runs to some values of one parameter. */
export const RunFilter = ({
  runs,
  narrowing,
  onChange,
}: {
  runs: readonly ParameterRun[];
  narrowing: RunNarrowing | null;
  onChange: (narrowing: RunNarrowing | null) => void;
}): JSX.Element => {
  const styles = useStyles();
  const parameters = varyingParameters(runs);
  const parameter = narrowing?.parameter ?? parameters[0];
  const values = parameter ? parameterValues(runs, parameter) : [];
  const chosen = narrowing?.values ?? values;
  const toggle = (value: string): void => {
    if (!parameter) return;
    const next = values.filter((item) => chosen.includes(item) !== (item === value));
    onChange(next.length === values.length ? null : { parameter, values: next });
  };
  return (
    <BarPopover label="Filter runs" icon={narrowing ? FilterFilled : FilterRegular}>
      {parameter ? (
        <>
          <PickField
            label="Parameter"
            value={parameter}
            options={parameters.map((key) => ({ value: key, label: key }))}
            onChange={(key) => onChange({ parameter: key, values: parameterValues(runs, key) })}
          />
          <div className={styles.values}>
            {values.map((value) => (
              <Checkbox
                key={value}
                label={value}
                checked={chosen.includes(value)}
                onChange={() => toggle(value)}
              />
            ))}
          </div>
          <Button size="small" disabled={!narrowing} onClick={() => onChange(null)}>
            Show all runs
          </Button>
        </>
      ) : (
        <Muted>These runs have the same parameters.</Muted>
      )}
    </BarPopover>
  );
};

/** Swatches a ramp shows at most; the ends are always among them. */
const RAMP_SWATCHES = 8;
/** Names a toolbar has room for; the chart's tooltip names every line. */
const KEY_NAMES = 6;

/** What the colours mean: a ramp from low to high, or one name per colour. */
export const ColorKey = ({
  groups,
  ordered,
}: {
  groups: readonly ColorGroup[];
  ordered: boolean;
}): JSX.Element | null => {
  const styles = useStyles();
  if (groups.length < 2) return null;
  if (!ordered)
    return (
      <>
        <ChartLegend
          placement="inline"
          series={groups
            .slice(0, KEY_NAMES)
            .map(({ value, label, color, dash }) => ({ id: value, label, color, dash }))}
        />
        {groups.length > KEY_NAMES ? <Muted>+{groups.length - KEY_NAMES}</Muted> : null}
      </>
    );
  const count = Math.min(RAMP_SWATCHES, groups.length);
  const shown = Array.from(
    { length: count },
    (_, index) => groups[Math.round((index * (groups.length - 1)) / (count - 1))] as ColorGroup,
  );
  return (
    <span className={styles.ramp}>
      <Muted>{groups[0]?.label}</Muted>
      <span className={styles.swatches} aria-hidden>
        {shown.map((group) => (
          <span
            key={group.value}
            className={styles.swatch}
            style={{ backgroundColor: group.color }}
          />
        ))}
      </span>
      <Muted>{groups.at(-1)?.label}</Muted>
    </span>
  );
};
