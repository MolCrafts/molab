import { Dropdown, Field, Option } from "@fluentui/react-components";
import { setTextScale, TEXT_SCALES, useTextScale } from "@/lib/ui-scale";
import { setUiTheme, themeChoices, useThemeChoice } from "@/lib/ui-theme";
import type { SettingEntry } from "./settingsModel";

function ColorTheme({ category }: { category?: string }) {
  const theme = useThemeChoice();
  return (
    <Field label={category ? `${category} › Theme` : "Theme"}>
      <Dropdown
        appearance="underline"
        value={themeChoices[theme]}
        selectedOptions={[theme]}
        onOptionSelect={(_, { optionValue }) => {
          if (optionValue === "system" || optionValue === "light" || optionValue === "dark")
            setUiTheme(optionValue);
        }}
      >
        <Option value="system">System</Option>
        <Option value="light">Light</Option>
        <Option value="dark">Dark</Option>
      </Dropdown>
    </Field>
  );
}
function TextSize({ category }: { category?: string }) {
  const active = useTextScale();
  const label = (option: (typeof TEXT_SCALES)[number]) => `${option.label} · ${option.percent}%`;
  return (
    <Field label={category ? `${category} › Text size` : "Text size"}>
      <Dropdown
        appearance="underline"
        value={label(TEXT_SCALES.find((option) => option.id === active) ?? TEXT_SCALES[0])}
        selectedOptions={[active]}
        onOptionSelect={(_, { optionValue }) => {
          if (optionValue) setTextScale(optionValue);
        }}
      >
        {TEXT_SCALES.map((option) => (
          <Option key={option.id} value={option.id}>
            {label(option)}
          </Option>
        ))}
      </Dropdown>
    </Field>
  );
}
export const APPEARANCE_ENTRIES: readonly SettingEntry[] = [
  {
    id: "color-theme",
    title: "Theme",
    description: "Use the system theme or choose light or dark.",
    keywords: ["theme", "dark mode", "light mode"],
    render: (category) => <ColorTheme key="color-theme" category={category} />,
  },
  {
    id: "text-size",
    title: "Text size",
    description: "The base size of text and controls across the workbench.",
    keywords: ["font", "zoom", "scale"],
    render: (category) => <TextSize key="text-size" category={category} />,
  },
];
