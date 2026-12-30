import { afterEach, expect, it } from "@rstest/core";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent } from "@testing-library/react";
import { renderWorkbench } from "@/__fixtures__/renderWorkbench";
import { SyncRuleForm } from "./SyncRuleForm";

afterEach(cleanup);
it("offers a path's sync direction, file policy, preview and explicit removal", () => {
  let closed = false;
  const ui = renderWorkbench(
    <QueryClientProvider client={new QueryClient()}>
      <SyncRuleForm
        nodeId="workspace"
        name="Research"
        kind="directory"
        relativePath="research"
        rule={null}
        rulesLoading={false}
        onClose={() => {
          closed = true;
        }}
        onSynced={() => {}}
      />
    </QueryClientProvider>,
  );
  const form = ui.getByRole("form", { name: "Sync Research" });
  expect(ui.getByRole("radio", { name: /Bring here/, checked: true })).toBeDefined();
  expect(ui.getByRole("radio", { name: /Send there/ })).toBeDefined();
  expect(ui.getByRole("radio", { name: /Selected types/ })).toBeDefined();
  expect(ui.getByRole("button", { name: "Preview" })).toBeDefined();
  expect(ui.getByRole("button", { name: "Sync now" })).toBeDefined();
  fireEvent.keyDown(form, { key: "Escape" });
  expect(closed).toBe(true);
});
