import { createCSSRuleFromTheme, type Theme } from "@fluentui/react-components";
import { useLayoutEffect } from "react";
import { statusCssVariables } from "@/app/status/vocabulary";
import type { UiTheme } from "./ui-theme";

/** molab's own variables (status glyph ink) beside Fluent's, for one theme. */
const molabRule = (mode: UiTheme): string =>
  `body { ${Object.entries(statusCssVariables(mode))
    .map(([name, value]) => `${name}: ${value};`)
    .join(" ")} }`;

/**
 * Install the theme's variables on the body. With `mode`, molab's status ink
 * too; a host that knows no mode (VS Code) keeps the Fluent-token fallbacks.
 */
export function useDocumentTheme(theme: Theme, mode?: UiTheme) {
  useLayoutEffect(() => {
    const sheet = new CSSStyleSheet();
    const own = mode ? `\n${molabRule(mode)}` : "";
    sheet.replaceSync(`${createCSSRuleFromTheme("body", theme)}${own}`);
    document.adoptedStyleSheets = [...document.adoptedStyleSheets, sheet];
    return () => {
      document.adoptedStyleSheets = document.adoptedStyleSheets.filter((item) => item !== sheet);
    };
  }, [theme, mode]);
}
