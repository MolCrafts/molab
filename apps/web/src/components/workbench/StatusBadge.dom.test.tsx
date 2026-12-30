import { describe, expect, it } from "@rstest/core";
import { act, fireEvent } from "@testing-library/react";
import { renderWorkbench } from "@/__fixtures__/renderWorkbench";
import { ProblemIcon, StatusBadge, StatusIcon } from "./StatusBadge";

describe("StatusBadge and StatusIcon", () => {
  it("names the glyph by its word and shows the meaning on hover", async () => {
    const html = renderWorkbench(<StatusIcon status="stopped" />);
    const glyph = html.getByRole("img", { name: "Stopped" });
    await act(async () => {
      fireEvent.pointerEnter(glyph);
      fireEvent.mouseEnter(glyph);
      await new Promise((resolve) => setTimeout(resolve, 400));
    });
    expect(document.body.textContent).toContain(
      "Reached its step limit before the stop rule was met: not converged.",
    );
  });

  it("reads an attempt: a ZombieRun failure is Interrupted", () => {
    const html = renderWorkbench(
      <StatusBadge of={{ status: "failed", error: { type: "ZombieRun", message: "gone" } }} />,
    );
    expect(html.container.textContent).toContain("Interrupted");
    expect(html.container.textContent).not.toContain("Failed");
  });

  it("draws Problem as its own glyph, not a run state", () => {
    const html = renderWorkbench(<ProblemIcon detail="Permission denied." />);
    expect(html.getByRole("img", { name: "Problem" })).toBeDefined();
  });
});
