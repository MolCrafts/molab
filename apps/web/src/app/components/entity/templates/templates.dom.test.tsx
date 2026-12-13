import { afterEach, describe, expect, it } from "@rstest/core";
import { cleanup, fireEvent, screen, within } from "@testing-library/react";
import { useState } from "react";
import { renderWorkbench } from "@/__fixtures__/renderWorkbench";

import { ExploreTemplate } from "./ExploreTemplate";
import { type ExploreState, emptyExploreState, toggleFacetValue, toggleItem } from "./exploreModel";
import { OverviewTemplate, type OverviewTemplateProps } from "./OverviewTemplate";

afterEach(cleanup);

const overview = (children: string, extra: Partial<OverviewTemplateProps> = {}) =>
  renderWorkbench(
    <OverviewTemplate
      label={`${children} overview`}
      lead={<p>verdict</p>}
      tiles={[
        { key: "status", label: "Status", value: "Succeeded", status: "succeeded" },
        { key: "progress", label: "Progress", value: "3 of 3", unit: children },
      ]}
      status={{ readout: `3 ${children}`, children: <i>dial</i> }}
      structure={{ children: <i>structure</i> }}
      timeline={{ children: <i>timeline</i> }}
      list={{ title: children, children: <i>rows</i> }}
      attention={[]}
      definition={{ rows: [{ key: "workflow", label: "Workflow", value: "a → b" }] }}
      {...extra}
    />,
  );

describe("OverviewTemplate", () => {
  it("draws the same regions in the same order at every level", () => {
    for (const level of ["experiments", "runs", "tasks"]) {
      overview(level);
      const page = screen.getByRole("region", { name: `${level} overview` });
      const headings = within(page)
        .getAllByRole("heading")
        .map((heading) => heading.textContent);
      expect(headings).toEqual([
        "Status",
        "Structure",
        "Timeline",
        level,
        "Needs attention",
        "Definition",
      ]);
      expect(within(page).getByRole("list", { name: "Headline" }).textContent).toContain(
        "Progress",
      );
      cleanup();
    }
  });

  it("says so when nothing needs attention, and lists what does", () => {
    overview("runs");
    expect(screen.getByText("Nothing needs attention")).toBeTruthy();
    cleanup();
    let opened = "";
    overview("runs", {
      attention: [
        {
          key: "r",
          title: "seed=20031",
          reason: "e01 cancelled, e02 succeeded",
          onSelect: () => {
            opened = "r";
          },
        },
      ],
    });
    expect(screen.getByRole("region", { name: "Needs attention" }).textContent).toContain("1 item");
    fireEvent.click(screen.getByRole("button", { name: /seed=20031/ }));
    expect(opened).toBe("r");
  });

  it("keeps the lead and the tiles and replaces the rest when nothing has run", () => {
    overview("runs", { empty: <p>Start a run</p> });
    expect(screen.getByText("verdict")).toBeTruthy();
    expect(screen.getByText("Progress")).toBeTruthy();
    expect(screen.getByText("Start a run")).toBeTruthy();
    expect(screen.queryByRole("region", { name: "Needs attention" })).toBeNull();
  });
});

describe("ExploreTemplate", () => {
  const items = ["20031", "20032", "20033"].map((seed) => ({
    id: seed,
    label: `seed=${seed}`,
    group: "6.1",
    facets: { seed },
  }));

  const Explore = ({ initial = emptyExploreState() }: { initial?: ExploreState }) => {
    const [state, setState] = useState(initial);
    return (
      <ExploreTemplate
        noun={["run", "runs"]}
        items={items}
        facets={[
          {
            key: "seed",
            label: "seed",
            mono: true,
            values: items.map((item) => ({ value: item.id })),
          },
        ]}
        state={state}
        onStateChange={setState}
        groupLabel="field_GV_m"
      >
        {(plotted) => <output>{plotted.map((item) => item.id).join(",")}</output>}
      </ExploreTemplate>
    );
  };

  it("hands the plots every item until the panel says otherwise", () => {
    renderWorkbench(<Explore />);
    expect(screen.getByText("3 of 3 shown")).toBeTruthy();
    expect(screen.getByRole("status").textContent).toBe("20031,20032,20033");
  });

  it("drops filtered and unticked items from the plots", () => {
    renderWorkbench(
      <Explore
        initial={toggleItem(toggleFacetValue(emptyExploreState(), "seed", "20031"), "20033")}
      />,
    );
    expect(screen.getByText("2 of 3 shown")).toBeTruthy();
    expect(screen.getByRole("status").textContent).toBe("20032");
    expect(screen.getByText("2 of 3 values")).toBeTruthy();
  });

  it("filters by the search and unticks from the list", () => {
    renderWorkbench(<Explore />);
    fireEvent.click(screen.getByRole("checkbox", { name: "Plot seed=20032" }));
    expect(screen.getByRole("status").textContent).toBe("20031,20033");
    fireEvent.change(screen.getByRole("searchbox", { name: "Filter runs" }), {
      target: { value: "20033" },
    });
    expect(screen.getByText("1 of 3 shown")).toBeTruthy();
    expect(screen.getByRole("status").textContent).toBe("20033");
    fireEvent.click(screen.getByRole("button", { name: "Reset" }));
    expect(screen.getByRole("status").textContent).toBe("20031,20032,20033");
  });
});
