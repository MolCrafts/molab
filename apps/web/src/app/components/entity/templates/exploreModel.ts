// The state behind the Explore template: which facet values are switched off,
// which items are unticked, which groups are folded. Pure, so a tab can keep
// it in a reducer, the URL or a query cache and the template stays a view.

export interface ExploreItem {
  id: string;
  label: string;
  /** The group the list shows it under: a parameter value, a status, a kind. */
  group: string;
  /** Its value for each facet key. A facet the item has no value for never filters it out. */
  facets: Readonly<Record<string, string>>;
}

export interface ExploreFacet {
  key: string;
  label: string;
  /** The label is an identifier (a parameter name) and reads in monospace. */
  mono?: boolean;
  values: readonly { value: string; label?: string; swatch?: string }[];
}

export interface ExploreState {
  query: string;
  /** Facet key → the values switched off. */
  excluded: Readonly<Record<string, readonly string[]>>;
  /** Item ids unticked in the list: filtered in, but not plotted. */
  hidden: readonly string[];
  /** Groups folded in the list. */
  collapsed: readonly string[];
}

export type CheckState = "on" | "off" | "mixed";

export const emptyExploreState = (): ExploreState => ({
  query: "",
  excluded: {},
  hidden: [],
  collapsed: [],
});

const toggled = (list: readonly string[], value: string): string[] =>
  list.includes(value) ? list.filter((entry) => entry !== value) : [...list, value];

export const isFacetValueOn = (state: ExploreState, key: string, value: string): boolean =>
  !(state.excluded[key] ?? []).includes(value);

export const toggleFacetValue = (state: ExploreState, key: string, value: string): ExploreState => {
  const next = toggled(state.excluded[key] ?? [], value);
  const excluded = { ...state.excluded };
  if (next.length === 0) delete excluded[key];
  else excluded[key] = next;
  return { ...state, excluded };
};

export const toggleItem = (state: ExploreState, id: string): ExploreState => ({
  ...state,
  hidden: toggled(state.hidden, id),
});

export const toggleCollapsed = (state: ExploreState, group: string): ExploreState => ({
  ...state,
  collapsed: toggled(state.collapsed, group),
});

/** How a level reads its search: the item and the query as typed. */
export type ExploreMatcher<T extends ExploreItem> = (item: T, query: string) => boolean;

/** Whether the search and the facets let the item through. */
export const matchesExplore = <T extends ExploreItem>(
  item: T,
  state: ExploreState,
  match?: ExploreMatcher<T>,
): boolean => {
  const query = state.query.trim().toLowerCase();
  if (query && match) {
    if (!match(item, state.query.trim())) return false;
  } else if (query) {
    const haystack = [item.label, item.group, ...Object.values(item.facets)]
      .join("\u0000")
      .toLowerCase();
    if (!haystack.includes(query)) return false;
  }
  return Object.entries(state.excluded).every(([key, values]) => {
    const own = item.facets[key];
    return own === undefined || !values.includes(own);
  });
};

/** The items the list shows. */
export const filterExplore = <T extends ExploreItem>(
  items: readonly T[],
  state: ExploreState,
  match?: ExploreMatcher<T>,
): T[] => items.filter((item) => matchesExplore(item, state, match));

/** The items the plots draw: shown in the list and still ticked. */
export const plottedExplore = <T extends ExploreItem>(
  items: readonly T[],
  state: ExploreState,
  match?: ExploreMatcher<T>,
): T[] => filterExplore(items, state, match).filter((item) => !state.hidden.includes(item.id));

/** The list's groups, in first-seen order. */
export const groupExplore = <T extends ExploreItem>(
  items: readonly T[],
): { group: string; items: T[] }[] => {
  const groups = new Map<string, T[]>();
  for (const item of items) {
    const members = groups.get(item.group);
    if (members) members.push(item);
    else groups.set(item.group, [item]);
  }
  return [...groups].map(([group, members]) => ({ group, items: members }));
};

export const checkStateOf = (ids: readonly string[], hidden: readonly string[]): CheckState => {
  const off = ids.filter((id) => hidden.includes(id)).length;
  if (off === 0) return "on";
  return off === ids.length ? "off" : "mixed";
};

/** Tick every item of the set unless all are ticked already, then untick them all. */
export const toggleAll = (state: ExploreState, ids: readonly string[]): ExploreState => {
  const rest = state.hidden.filter((id) => !ids.includes(id));
  return {
    ...state,
    hidden: checkStateOf(ids, state.hidden) === "on" ? [...rest, ...ids] : rest,
  };
};

/** How many of the items carry each value of a facet, before any filter. */
export const facetCounts = (
  items: readonly ExploreItem[],
  key: string,
): Readonly<Record<string, number>> => {
  const counts: Record<string, number> = {};
  for (const item of items) {
    const value = item.facets[key];
    if (value !== undefined) counts[value] = (counts[value] ?? 0) + 1;
  }
  return counts;
};

/** Facets derived from the items: one per key, its values in first-seen order. */
export const facetsOf = (
  items: readonly ExploreItem[],
  labels: Readonly<Record<string, string>> = {},
): ExploreFacet[] => {
  const facets = new Map<string, string[]>();
  for (const item of items) {
    for (const [key, value] of Object.entries(item.facets)) {
      const values = facets.get(key);
      if (!values) facets.set(key, [value]);
      else if (!values.includes(value)) values.push(value);
    }
  }
  return [...facets].map(([key, values]) => ({
    key,
    label: labels[key] ?? key,
    mono: labels[key] === undefined,
    values: values.map((value) => ({ value })),
  }));
};
