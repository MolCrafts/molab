import { createCSSRuleFromTheme, type Theme } from "@fluentui/react-components";
import { useLayoutEffect } from "react";

export function useDocumentTheme(theme: Theme) {
  useLayoutEffect(() => {
    const sheet = new CSSStyleSheet();
    sheet.replaceSync(createCSSRuleFromTheme("body", theme));
    document.adoptedStyleSheets = [...document.adoptedStyleSheets, sheet];
    return () => {
      document.adoptedStyleSheets = document.adoptedStyleSheets.filter((item) => item !== sheet);
    };
  }, [theme]);
}
