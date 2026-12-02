import { afterEach, expect, it } from "@rstest/core";
import { cleanup, fireEvent } from "@testing-library/react";
import { renderWorkbench } from "@/__fixtures__/renderWorkbench";
import { FailureMessage } from "@/components/FailureMessage";
import { WorkbenchOperationState } from "./WorkbenchOperationState";

afterEach(cleanup);

it("C5.6 C8.4 announces loading and discloses technical detail on failure", () => {
  const loading = renderWorkbench(
    <WorkbenchOperationState kind="loading" title="Reading nodes" skeletonRows={3} />,
  );
  expect(loading.getByRole("status").textContent).toContain("Reading nodes");
  loading.unmount();

  const failure = renderWorkbench(
    <FailureMessage title="Nodes unavailable" explanation="Connection lost" />,
  );
  const disclosure = failure.getByRole("button", { name: "Details" });
  expect(disclosure.getAttribute("aria-expanded")).toBe("false");
  fireEvent.click(disclosure);
  expect(failure.getByRole("region", { name: "Error details" }).textContent).toContain(
    "Connection lost",
  );
});
