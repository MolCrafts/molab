import { webDarkTheme, webLightTheme } from "@fluentui/react-components";
import { expect, it } from "@rstest/core";
import { scaleTheme, TEXT_SCALES } from "./ui-scale";

for (const { id, percent } of TEXT_SCALES) {
  it(`C4.3 scales both type ramps to ${percent}%`, () => {
    for (const theme of [webLightTheme, webDarkTheme]) {
      const result = scaleTheme(theme, id);
      for (const [name, value] of Object.entries(theme)) {
        expect(result[name as keyof typeof theme]).toBe(
          /^(fontSize|lineHeight)(Base|Hero)\d+$/.test(name)
            ? `${(Number.parseFloat(String(value)) * percent) / 100}px`
            : value,
        );
      }
    }
  });
}
