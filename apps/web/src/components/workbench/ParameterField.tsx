import { Checkbox, Field, Input, Select } from "@fluentui/react-components";
import type { JSX } from "react";
export interface ParameterFieldDescriptor {
  name: string;
  label?: string;
  description?: string;
  unit?: string;
  required?: boolean;
  type: "number" | "integer" | "text" | "boolean" | "enum";
  default: unknown;
  options?: (string | number)[];
}

export interface ParameterFieldProps {
  field: ParameterFieldDescriptor;
  value: unknown;
  onChange: (value: unknown) => void;
  error?: string | null;
  disabled?: boolean;
  className?: string;
}

export const ParameterField = ({
  field,
  value,
  onChange,
  error,
  disabled,
  className,
}: ParameterFieldProps): JSX.Element => {
  const words = field.name.replace(/_/g, " ");
  const name = field.label ?? words.charAt(0).toUpperCase() + words.slice(1);
  const label = field.unit ? `${name} (${field.unit})` : name;
  return (
    <Field
      className={className}
      label={field.type === "boolean" ? undefined : label}
      required={field.required}
      validationMessage={error ?? undefined}
      hint={field.description}
    >
      {field.type === "enum" ? (
        <Select
          appearance="underline"
          value={String(value ?? "")}
          disabled={disabled}
          onChange={(_, data) =>
            onChange(field.options?.find((option) => String(option) === data.value) ?? data.value)
          }
        >
          {(value === null || value === undefined || value === "") && <option value="" />}
          {field.options?.map((option) => (
            <option key={String(option)} value={String(option)}>
              {String(option)}
            </option>
          ))}
        </Select>
      ) : field.type === "boolean" ? (
        <Checkbox
          label={label}
          disabled={disabled}
          checked={Boolean(value)}
          onChange={(_, data) => onChange(Boolean(data.checked))}
        />
      ) : (
        <Input
          appearance="underline"
          type={field.type === "text" ? "text" : "number"}
          step={field.type === "integer" ? 1 : "any"}
          disabled={disabled}
          value={String(value ?? "")}
          onChange={(event) => {
            const raw = event.target.value;
            if (field.type === "number" || field.type === "integer") {
              if (raw === "" || raw === "-") {
                onChange(raw);
                return;
              }
              const n = field.type === "integer" ? Number.parseInt(raw, 10) : Number(raw);
              onChange(Number.isNaN(n) ? raw : n);
              return;
            }
            onChange(raw);
          }}
        />
      )}
    </Field>
  );
};
