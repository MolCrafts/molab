import { describe, expect, it } from "@rstest/core";

import {
  checkStateOf,
  emptyExploreState,
  facetCounts,
  facetsOf,
  filterExplore,
  groupExplore,
  plottedExplore,
  toggleAll,
  toggleFacetValue,
  toggleItem,
} from "./exploreModel";

const run = (field: string, seed: string) => ({
  id: `${field}/${seed}`,
  label: `seed=${seed}`,
  group: field,
  facets: { field_GV_m: field, seed, status: "succeeded" },
});
const RUNS = ["0", "1", "6.1"].flatMap((field) =>
  ["20031", "20032"].map((seed) => run(field, seed)),
);

describe("exploreModel", () => {
  it("derives one facet per key with its values in first-seen order", () => {
    const facets = facetsOf(RUNS, { status: "Status" });
    expect(facets.map((facet) => facet.key)).toEqual(["field_GV_m", "seed", "status"]);
    expect(facets[0]?.values.map((entry) => entry.value)).toEqual(["0", "1", "6.1"]);
    expect(facets[0]?.mono).toBe(true);
    expect(facets[2]).toMatchObject({ label: "Status", mono: false });
    expect(facetCounts(RUNS, "seed")).toEqual({ "20031": 3, "20032": 3 });
  });

  it("filters by switched-off facet values and by the search", () => {
    const off = toggleFacetValue(emptyExploreState(), "field_GV_m", "0");
    expect(filterExplore(RUNS, off).map((item) => item.group)).toEqual(["1", "1", "6.1", "6.1"]);
    expect(toggleFacetValue(off, "field_GV_m", "0").excluded).toEqual({});
    expect(filterExplore(RUNS, { ...emptyExploreState(), query: "20032" })).toHaveLength(3);
  });

  it("reads the search with the level's own matcher when it has one", () => {
    const state = { ...emptyExploreState(), query: "Seed=20031" };
    const exact = (item: { label: string }, query: string): boolean => item.label === query;
    expect(filterExplore(RUNS, state, exact)).toHaveLength(0);
    expect(
      filterExplore(RUNS, { ...state, query: "seed=20031" }, exact).map((item) => item.id),
    ).toEqual(["0/20031", "1/20031", "6.1/20031"]);
  });

  it("never filters an item out by a facet it has no value for", () => {
    const items = [{ id: "a", label: "a", group: "g", facets: {} }];
    expect(
      filterExplore(items, toggleFacetValue(emptyExploreState(), "seed", "20031")),
    ).toHaveLength(1);
  });

  it("plots what is shown and still ticked", () => {
    const state = toggleItem(toggleFacetValue(emptyExploreState(), "seed", "20032"), "1/20031");
    expect(plottedExplore(RUNS, state).map((item) => item.id)).toEqual(["0/20031", "6.1/20031"]);
  });

  it("groups in first-seen order and ticks a group as a whole", () => {
    const groups = groupExplore(RUNS);
    expect(groups.map((entry) => entry.group)).toEqual(["0", "1", "6.1"]);
    const ids = groups[1]?.items.map((item) => item.id) ?? [];
    const one = toggleItem(emptyExploreState(), ids[0] ?? "");
    expect(checkStateOf(ids, one.hidden)).toBe("mixed");
    const all = toggleAll(one, ids);
    expect(checkStateOf(ids, all.hidden)).toBe("on");
    expect(checkStateOf(ids, toggleAll(all, ids).hidden)).toBe("off");
  });
});
