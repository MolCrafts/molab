import {
  Field,
  makeStyles,
  Radio,
  RadioGroup,
  Select,
  Slider,
  SpinButton,
  Subtitle2,
  Switch,
  tokens,
} from "@fluentui/react-components";
import type { JSX } from "react";
import { ui } from "@/lib/ui-tokens";
import type { MolplotStyle, XAxis, YAxis } from "./panel-data";
import type { ScalarNotation } from "./scalar-format";

const useLayoutStyles = makeStyles({
  smoothing: {
    minWidth: "0",
    flex: "1",
  },
  spikeThresholdInSigma: {
    width: ui.row.spacious,
    fontFamily: tokens.fontFamilyMonospace,
  },
});

const ALL_TASKS = "\u0000all";

const RAW_OPTIONS = [
  { value: "show", label: "Show" },
  { value: "hide", label: "Hide" },
] as const;
const X_OPTIONS: readonly { value: XAxis; label: string }[] = [
  { value: "step", label: "Step" },
  { value: "time", label: "Time" },
];
const Y_OPTIONS: readonly { value: YAxis; label: string }[] = [
  // Log for RMSE, MAE and loss; linear for the rest.
  { value: "auto", label: "Auto" },
  { value: "linear", label: "Linear" },
  { value: "log", label: "Log" },
];
const NOTATIONS: readonly { value: ScalarNotation; label: string }[] = [
  { value: "auto", label: "Auto" },
  { value: "scientific", label: "Scientific" },
  { value: "decimal", label: "Decimal" },
];

interface StyleProps {
  style: MolplotStyle;
  onChange: (patch: Partial<MolplotStyle>) => void;
  /** Tasks the records name; the Data group shows only when there are some. */
  tasks: readonly string[];
  /** Some series measured a wall clock, so a Time axis can draw it. */
  timed: boolean;
}

const LinesGroup = ({ style, onChange }: StyleProps): JSX.Element => {
  const layoutStyles = useLayoutStyles();
  return (
    <section>
      <Subtitle2 as="h3" block>
        Lines
      </Subtitle2>
      <Field label="Smoothing" hint={style.smoothing.toFixed(2)}>
        <Slider
          min={0}
          max={0.99}
          input={{ step: 0.01 }}
          className={layoutStyles.smoothing}
          value={style.smoothing}
          onChange={(_, { value }) => onChange({ smoothing: value })}
          aria-label="Smoothing"
        />
      </Field>
      <Field label="Raw">
        <RadioGroup
          layout="horizontal"
          aria-label="Raw"
          value={style.raw ? "show" : "hide"}
          onChange={(_, data) => onChange({ raw: data.value === "show" })}
        >
          {RAW_OPTIONS.map((option) => (
            <Radio key={option.value} value={option.value} label={option.label} />
          ))}
        </RadioGroup>
      </Field>
      <Field label="Spike filter">
        <Switch
          aria-label={"Spike filter"}
          checked={style.spikeFilter}
          onChange={(_, data) => onChange({ spikeFilter: data.checked })}
        />
      </Field>
      {style.spikeFilter ? (
        <Field label="Spike threshold (σ)">
          <SpinButton
            appearance="underline"
            aria-label="Spike threshold in sigma"
            value={style.spikeSigma}
            min={2}
            max={8}
            step={0.5}
            onChange={(_, data) => {
              const value = data.value ?? Number(data.displayValue);
              if (Number.isFinite(value))
                onChange({ spikeSigma: Math.min(8, Math.max(2, Math.round(value * 2) / 2)) });
            }}
            className={layoutStyles.spikeThresholdInSigma}
          />
        </Field>
      ) : null}
    </section>
  );
};

const AxesGroup = ({ style, onChange, timed }: StyleProps): JSX.Element => (
  <section>
    <Subtitle2 as="h3" block>
      Axes
    </Subtitle2>
    {timed ? (
      <Field label="X">
        <RadioGroup
          layout="horizontal"
          aria-label="X axis"
          value={style.x}
          onChange={(_, data) => onChange({ x: data.value as XAxis })}
        >
          {X_OPTIONS.map((option) => (
            <Radio key={option.value} value={option.value} label={option.label} />
          ))}
        </RadioGroup>
      </Field>
    ) : null}
    <Field label="Y">
      <RadioGroup
        layout="horizontal"
        aria-label="Y axis"
        value={style.y}
        onChange={(_, data) => onChange({ y: data.value as YAxis })}
      >
        {Y_OPTIONS.map((option) => (
          <Radio key={option.value} value={option.value} label={option.label} />
        ))}
      </RadioGroup>
    </Field>
  </section>
);

const NumbersGroup = ({ style, onChange }: StyleProps): JSX.Element => {
  const layoutStyles = useLayoutStyles();
  return (
    <section>
      <Subtitle2 as="h3" block>
        Numbers
      </Subtitle2>
      <Field label="Notation">
        <Select
          appearance="underline"
          value={style.notation}
          aria-label="Notation"
          className={layoutStyles.smoothing}
          onChange={(_, { value }) => onChange({ notation: value as ScalarNotation })}
        >
          {NOTATIONS.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </Select>
      </Field>
      <Field label="Digits" hint={String(style.digits)}>
        <Slider
          min={1}
          max={8}
          step={1}
          className={layoutStyles.smoothing}
          value={style.digits}
          onChange={(_, { value }) => onChange({ digits: value })}
          aria-label="Significant digits"
        />
      </Field>
    </section>
  );
};

const DataGroup = ({ style, onChange, tasks }: StyleProps): JSX.Element => {
  const layoutStyles = useLayoutStyles();
  return (
    <section>
      <Subtitle2 as="h3" block>
        Data
      </Subtitle2>
      <Field label="Task">
        <Select
          appearance="underline"
          value={style.task ?? ALL_TASKS}
          aria-label="Task"
          className={layoutStyles.smoothing}
          onChange={(_, { value }) => onChange({ task: value === ALL_TASKS ? null : value })}
        >
          <option value={ALL_TASKS}>All tasks</option>
          {tasks.map((task) => (
            <option key={task} value={task}>
              {task}
            </option>
          ))}
        </Select>
      </Field>
    </section>
  );
};

/** The Style panel's content. */
export const MolplotStylePanel = (props: StyleProps): JSX.Element => (
  <>
    <LinesGroup {...props} />
    <AxesGroup {...props} />
    <NumbersGroup {...props} />
    {props.tasks.length > 0 ? <DataGroup {...props} /> : null}
  </>
);
