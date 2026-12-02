import { afterEach, expect, it } from "@rstest/core";
import { cleanup } from "@testing-library/react";
import { renderWorkbench } from "@/__fixtures__/renderWorkbench";
import { WorkbenchOperationState } from "./WorkbenchOperationState";

afterEach(cleanup);

it("C5.6 C8.4 announces which operation is loading", () => {
  const loading = renderWorkbench(
    <WorkbenchOperationState kind="loading" title="Reading nodes" skeletonRows={3} />,
  );
  expect(loading.getByRole("status").textContent).toContain("Reading nodes");
});
