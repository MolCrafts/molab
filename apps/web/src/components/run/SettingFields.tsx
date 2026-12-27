/** Rows of a settings column: a label beside one small Fluent control. */

import {
  Caption1,
  Dropdown,
  Field,
  makeStyles,
  Option,
  Slider,
  Switch,
} from "@fluentui/react-components";
import type { JSX } from "react";
import { ui } from "@/lib/ui-tokens";

const useStyles = makeStyles({
  // "Spike filter" on one line, the control in what remains.
  field: {
    gridTemplateColumns: `minmax(max-content, ${ui.ratio.field}) 1fr`,
    alignItems: "center",
    minHeight: ui.row.regular,
  },
  switch: { justifySelf: "end" },
  dropdown: { minWidth: 0, width: "100%" },
  slider: { display: "flex", alignItems: "center", minWidth: 0 },
  track: { flexGrow: 1, minWidth: 0 },
  value: { fontVariantNumeric: "tabular-nums" },
});

export const PickField = <Value extends string>({
  label,
  value,
  options,
  disabled,
  onChange,
}: {
  label: string;
  value: Value;
  options: readonly { value: Value; label: string }[];
  disabled?: boolean;
  onChange: (value: Value) => void;
}): JSX.Element => {
  const styles = useStyles();
  return (
    <Field className={styles.field} orientation="horizontal" size="small" label={label}>
      <Dropdown
        appearance="underline"
        size="small"
        className={styles.dropdown}
        disabled={disabled}
        value={options.find((option) => option.value === value)?.label ?? value}
        selectedOptions={[value]}
        onOptionSelect={(_, data) => {
          const next = options.find((option) => option.value === data.optionValue);
          if (next) onChange(next.value);
        }}
      >
        {options.map((option) => (
          <Option key={option.value} value={option.value}>
            {option.label}
          </Option>
        ))}
      </Dropdown>
    </Field>
  );
};

export const SwitchField = ({
  label,
  checked,
  onChange,
}: {
  label: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
}): JSX.Element => {
  const styles = useStyles();
  return (
    <Field className={styles.field} orientation="horizontal" size="small" label={label}>
      <Switch
        className={styles.switch}
        checked={checked}
        onChange={(_, data) => onChange(data.checked)}
      />
    </Field>
  );
};

export const SliderField = ({
  label,
  value,
  min,
  max,
  step,
  onChange,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  onChange: (value: number) => void;
}): JSX.Element => {
  const styles = useStyles();
  return (
    <Field className={styles.field} orientation="horizontal" size="small" label={label}>
      <div className={styles.slider}>
        <Slider
          size="small"
          aria-label={label}
          className={styles.track}
          min={min}
          max={max}
          input={{ step }}
          value={value}
          onChange={(_, data) => onChange(data.value)}
        />
        <Caption1 className={styles.value}>{value}</Caption1>
      </div>
    </Field>
  );
};
