import { afterEach, describe, expect, it } from "@rstest/core";
import { cleanup } from "@testing-library/react";
import { renderWorkbench } from "@/__fixtures__/renderWorkbench";

import { DurationRange } from "./DurationRange";
import { spanScale } from "./scale";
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
    expect(html.getByRole("figure", { name: /Fastest 1m.*median 3m.*slowest 1h/ })).toBeDefined();
  });

  it("draws nothing for an empty sample", () => {
    expect(renderWorkbench(<DurationRange seconds={[]} />).queryByRole("figure")).toBeNull();
  });
});

describe("spanScale domain", () => {
  it("pads a linear axis around the sample and a log axis by decades", () => {
    const linear = spanScale([600, 1200]);
    expect(linear.log).toBe(false);
    expect(linear.domain[0]).toBeLessThan(600);
    expect(linear.domain[1]).toBeGreaterThan(1200);
    const log = spanScale([4, 21600]);
    expect(log.log).toBe(true);
    expect(log.domain[0]).toBeLessThan(4);
    expect(log.domain[1]).toBeGreaterThan(21600);
  });
});

afterEach(cleanup);
