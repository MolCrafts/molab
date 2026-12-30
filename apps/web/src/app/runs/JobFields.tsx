/** The resource options of a scheduler job as fields, two to a row. */

import { makeStyles, tokens } from "@fluentui/react-components";
import type { JSX } from "react";
import { ParameterField } from "@/components/workbench";
import { RESOURCE_FIELDS, type ResourceOptions } from "./jobOptions";

const useStyles = makeStyles({
  fields: {
    display: "grid",
    gridTemplateColumns: "repeat(2, minmax(0, 1fr))",
    columnGap: tokens.spacingHorizontalL,
    rowGap: tokens.spacingVerticalS,
  },
});

export const JobFields = ({
  value,
  onChange,
  disabled,
}: {
  value: ResourceOptions;
  onChange: (next: ResourceOptions) => void;
  disabled?: boolean;
}): JSX.Element => (
  <div className={useStyles().fields}>
    {RESOURCE_FIELDS.map((field) => (
      <ParameterField
        key={field.name}
        field={field}
        value={value[field.name]}
        disabled={disabled}
        onChange={(next) => onChange({ ...value, [field.name]: next })}
      />
    ))}
  </div>
);
