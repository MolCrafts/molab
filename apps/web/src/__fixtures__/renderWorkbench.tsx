import { FluentProvider, webLightTheme } from "@fluentui/react-components";
import { render } from "@testing-library/react";
import type { ReactNode } from "react";

// jsdom has no layout engine. Browser tests exercise observer-driven reflow.
if (typeof window.ResizeObserver === "undefined") {
  window.ResizeObserver = class {
    observe() {}
    unobserve() {}
    disconnect() {}
  };
}

export const renderWorkbench = (element: ReactNode) =>
  render(<FluentProvider theme={webLightTheme}>{element}</FluentProvider>);
