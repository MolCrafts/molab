import { makeStyles, ToggleButton, tokens } from "@fluentui/react-components";
import type { JSX } from "react";

const useLayoutStyles = makeStyles({
  fieldset: {
    display: "flex",
    flexWrap: "wrap",
    alignItems: "center",
    gap: tokens.spacingHorizontalXXS,
  },
});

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
    <fieldset aria-label={label} className={layoutStyles.fieldset}>
      {choices.map((choice) => (
        <ToggleButton
          size="small"
          appearance="subtle"
          key={choice.value}
          type="button"
          checked={choice.value === value}
          onClick={() => onChange(choice.value)}
        >
          {choice.label}
        </ToggleButton>
      ))}
    </fieldset>
  );
};
