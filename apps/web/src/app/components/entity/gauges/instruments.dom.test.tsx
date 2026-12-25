import { afterEach, describe, expect, it } from "@rstest/core";
import { cleanup } from "@testing-library/react";
import { renderWorkbench } from "@/__fixtures__/renderWorkbench";

import { DurationRange } from "./DurationRange";
import { UnitMeter } from "./UnitMeter";

describe("UnitMeter", () => {
  it("says what an empty meter means", () => {
    const html = renderWorkbench(<UnitMeter emptyLabel="All clear" label="none" marks={[]} />);
    expect(html.getByText("All clear")).toBeDefined();
  });

  it("folds marks past capacity into +N and prints its note", () => {
    const marks = Array.from({ length: 5 }, (_, index) => ({
      key: `run-${index}`,
      status: "failed" as const,
      title: `run ${index}`,
    }));
    const html = renderWorkbench(
      <UnitMeter
        emptyLabel="Idle"
        label="5 failed"
        capacity={3}
        marks={marks}
        note="newest first"
      />,
    );
    expect(html.getByText("+2")).toBeDefined();
    expect(html.getByText("newest first")).toBeDefined();
  });
});

describe("DurationRange", () => {
  it("names the spread for assistive tech, not just the median", () => {
    const html = renderWorkbench(<DurationRange seconds={[60, 120, 180, 240, 3600]} />);
    expect(
      html.getByRole("figure", { name: /Fastest 1 m.*median 3 m.*slowest 1 h/ }),
    ).toBeDefined();
  });

  it("draws nothing for an empty sample", () => {
    expect(renderWorkbench(<DurationRange seconds={[]} />).queryByRole("figure")).toBeNull();
  });
});

afterEach(cleanup);
