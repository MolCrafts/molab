import { afterEach, beforeEach, describe, expect, it } from "@rstest/core";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, screen } from "@testing-library/react";
import { MemoryRouter, useLocation } from "react-router-dom";
import { renderWorkbench } from "@/__fixtures__/renderWorkbench";
import { leftPanelViewFromPath } from "@/app/navigation/sections";
import type { ServeScope, WorkspaceSnapshot } from "@/app/types";
import { createPluginAPI } from "@/plugins/api/create_api";
import { resetContributionRuntimeForTests } from "@/plugins/contribution-runtime";
import { registerCoreNavigation } from "@/plugins/core/navigation";
import { useEditorTabs } from "./useEditorTabs";

const snapshot = (serveScope: ServeScope | null): WorkspaceSnapshot => ({
  workspaces: [
    { key: "ws", label: "ws", isRemote: false, path: null, active: true, unreachable: false },
  ],
  serveScope,
  projects: [],
  experiments: [],
  runs: [],
  assets: [],
  workflows: [],
  workspaceRoot: null,
  consoleEntries: [],
});

const Tabs = ({ scope }: { scope: ServeScope | null }) => {
  const location = useLocation();
  const tabs = useEditorTabs(null, leftPanelViewFromPath(location.pathname), snapshot(scope));
  return (
    <ul aria-label="Open tabs">
      {tabs.state.tabs.map((tab) => (
        <li key={tab.key}>{tab.key}</li>
      ))}
    </ul>
  );
};

const view = (scope: ServeScope | null) => {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, enabled: false } } });
  return renderWorkbench(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={["/"]}>
        <Tabs scope={scope} />
      </MemoryRouter>
    </QueryClientProvider>,
  );
};

const keys = (): string[] =>
  screen.queryAllByRole("listitem").map((item) => item.textContent ?? "");

const PROJECT: ServeScope = { kind: "workspace.project", id: "p1", name: "p" };

describe("useEditorTabs and the served scope", () => {
  beforeEach(() => {
    window.localStorage.clear();
    resetContributionRuntimeForTests();
    registerCoreNavigation(createPluginAPI("core").api);
  });
  afterEach(cleanup);

  it("opens a Dashboard tab where the workspace is served", () => {
    view({ kind: "workspace.root", id: "w", name: "w" });
    expect(keys()).toEqual(["section:dashboard"]);
  });

  // Regression: a project serve sends `/` to the project, so a Dashboard tab
  // there could never open — clicking it landed back on the project.
  it("opens no Dashboard tab where a project is served", () => {
    view(PROJECT);
    expect(keys()).not.toContain("section:dashboard");
  });

  it("drops the Dashboard tab once the scope turns out to be a project", () => {
    const html = view(null);
    expect(keys()).toEqual(["section:dashboard"]);
    html.rerender(
      <QueryClientProvider client={new QueryClient()}>
        <MemoryRouter initialEntries={["/"]}>
          <Tabs scope={PROJECT} />
        </MemoryRouter>
      </QueryClientProvider>,
    );
    expect(keys()).not.toContain("section:dashboard");
  });

  it("drops a stored Dashboard tab a project serve cannot open", () => {
    window.localStorage.setItem(
      "molab.editorTabs.v1:ws",
      JSON.stringify({
        tabs: [{ key: "section:dashboard", path: "/", kind: "section", label: "Dashboard" }],
        activeKey: "section:dashboard",
      }),
    );
    view(PROJECT);
    expect(keys()).not.toContain("section:dashboard");
  });
});
