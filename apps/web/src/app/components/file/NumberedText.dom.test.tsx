import { afterEach, describe, expect, it } from "@rstest/core";
import { cleanup } from "@testing-library/react";
import { renderWorkbench } from "@/__fixtures__/renderWorkbench";
import { MAX_LINES, NumberedText, textLines } from "./NumberedText";

describe("NumberedText", () => {
  it("numbers lines and marks error lines", () => {
    const html = renderWorkbench(
      <NumberedText text={"step 1\nslurmstepd: error: task exited\n"} />,
    );
    expect(html.getAllByRole("listitem")).toHaveLength(2);
    expect(html.getByRole("listitem", { name: "Line 2, error" }).textContent).toContain(
      "slurmstepd: error",
    );
  });

  it("shows the tail of a long file with its true line numbers", () => {
    const text = Array.from({ length: MAX_LINES + 10 }, (_, i) => `line ${i + 1}`).join("\n");
    const html = renderWorkbench(<NumberedText text={text} />);
    expect(html.container.textContent).toContain("Lines 1–10 are not shown");
    expect(html.getByRole("listitem", { name: `Line ${MAX_LINES + 10}` })).toBeDefined();
    expect(html.queryByRole("listitem", { name: "Line 10" })).toBeNull();
  });

  it("drops only the empty line after a final newline", () => {
    expect(textLines("a\nb\n")).toEqual(["a", "b"]);
    expect(textLines("a\n\n")).toEqual(["a", ""]);
  });
});

afterEach(cleanup);
