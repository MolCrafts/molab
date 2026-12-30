/** MolPlot's settings: Lines, Axes, Numbers, and the task when the records name some. */

import type { JSX } from "react";
import { PaneSection } from "@/app/components/entity/view";
import { PickField, SliderField, SwitchField } from "@/components/run/SettingFields";
import type { MolplotStyle, XAxis, YAxis } from "./panel-data";
import type { ScalarNotation } from "./scalar-format";

const ALL_TASKS = "\u0000all";

const X_OPTIONS: readonly { value: XAxis; label: string }[] = [
  { value: "step", label: "Step" },
  { value: "time", label: "Time" },
];
const Y_OPTIONS: readonly { value: YAxis; label: string }[] = [
  // Log for RMSE, MAE and loss; linear for the rest.
  { value: "auto", label: "Automatic" },
  { value: "linear", label: "Linear" },
  { value: "log", label: "Log" },
];
const NOTATIONS: readonly { value: ScalarNotation; label: string }[] = [
  { value: "auto", label: "Automatic" },
  { value: "scientific", label: "Scientific" },
  { value: "decimal", label: "Decimal" },
];

interface FieldProps {
  style: MolplotStyle;
  onChange: (patch: Partial<MolplotStyle>) => void;
}

/** How lines are drawn; the Metrics tabs' Chart settings show these too. */
export const LineFields = ({ style, onChange }: FieldProps): JSX.Element => (
  <>
    <SliderField
      label="Smoothing"
      min={0}
      max={0.99}
      step={0.01}
      value={style.smoothing}
      onChange={(smoothing) => onChange({ smoothing })}
    />
    <SwitchField label="Raw values" checked={style.raw} onChange={(raw) => onChange({ raw })} />
    <SwitchField
      label="Spike filter"
      checked={style.spikeFilter}
      onChange={(spikeFilter) => onChange({ spikeFilter })}
    />
  </>
);

export const YAxisField = ({ style, onChange }: FieldProps): JSX.Element => (
  <PickField label="Y" value={style.y} options={Y_OPTIONS} onChange={(y) => onChange({ y })} />
);

export const MolplotStylePanel = ({
  style,
  onChange,
  tasks,
  timed,
}: FieldProps & {
  tasks: readonly string[];
  /** Some series measured a wall clock, so a Time axis can draw it. */
  timed: boolean;
}): JSX.Element => (
  <>
    <PaneSection title="Lines">
      <LineFields style={style} onChange={onChange} />
      {style.spikeFilter ? (
        <SliderField
          label="Threshold (σ)"
          min={2}
          max={8}
          step={0.5}
          value={style.spikeSigma}
          onChange={(spikeSigma) => onChange({ spikeSigma })}
        />
      ) : null}
    </PaneSection>
    <PaneSection title="Axes">
      <PickField
        label="X"
        value={style.x}
        options={X_OPTIONS}
        disabled={!timed}
        onChange={(x) => onChange({ x })}
      />
      <YAxisField style={style} onChange={onChange} />
    </PaneSection>
    <PaneSection title="Numbers">
      <PickField
        label="Notation"
        value={style.notation}
        options={NOTATIONS}
        onChange={(notation) => onChange({ notation })}
      />
      <SliderField
        label="Digits"
        min={1}
        max={8}
        step={1}
        value={style.digits}
        onChange={(digits) => onChange({ digits })}
      />
    </PaneSection>
    {tasks.length > 0 ? (
      <PaneSection title="Data">
        <PickField
          label="Task"
          value={style.task ?? ALL_TASKS}
          options={[
            { value: ALL_TASKS, label: "All tasks" },
            ...tasks.map((task) => ({ value: task, label: task })),
          ]}
          onChange={(task) => onChange({ task: task === ALL_TASKS ? null : task })}
        />
      </PaneSection>
    ) : null}
  </>
);
