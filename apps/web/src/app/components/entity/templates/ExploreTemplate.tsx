// ─────────────────────────────────────────────────────────────────────────────
// The one Explore view a project's Experiments, an experiment's Runs and a
// run's Metrics share: a left panel — search, filters, a grouped and tickable
// list — that decides what the right side draws. A level supplies its items,
// its facets and its plots; the panel, the filtering and the ticking are here
// once.
// ─────────────────────────────────────────────────────────────────────────────

import {
  Button,
  Checkbox,
  Input,
  makeStyles,
  mergeClasses,
  ToggleButton,
  tokens,
} from "@fluentui/react-components";
import { ChevronDownRegular, ChevronRightRegular, FilterRegular } from "@fluentui/react-icons";
import type { JSX, ReactNode } from "react";
import {
  type CheckState,
  checkStateOf,
  type ExploreFacet,
  type ExploreItem,
  type ExploreMatcher,
  type ExploreState,
  emptyExploreState,
  facetCounts,
  filterExplore,
  groupExplore,
  isFacetValueOn,
  plottedExplore,
  toggleAll,
  toggleCollapsed,
  toggleFacetValue,
  toggleItem,
} from "./exploreModel";
import { TemplateCard } from "./TemplateCard";

const useLayoutStyles = makeStyles({
  root: {
    display: "grid",
    height: "100%",
    minHeight: "0",
    gap: tokens.spacingHorizontalL,
    overflow: "auto",
    boxSizing: "border-box",
    padding: tokens.spacingHorizontalL,
    backgroundColor: tokens.colorNeutralBackground1,
    "@media (width >= 64rem)": {
      gridTemplateColumns: "20rem minmax(0, 1fr)",
      overflow: "hidden",
    },
  },
  panel: {
    minHeight: "0",
    "@media (width >= 64rem)": {
      height: "100%",
    },
  },
  panelBody: {
    display: "flex",
    height: "100%",
    minHeight: "0",
    flexDirection: "column",
  },
  filters: {
    display: "grid",
    gap: tokens.spacingVerticalM,
    paddingInline: tokens.spacingHorizontalM,
    paddingBlock: tokens.spacingVerticalS,
  },
  icon: {
    width: "16px",
    height: "16px",
    color: tokens.colorNeutralForeground3,
  },
  fieldset: {
    minWidth: "0",
    margin: "0",
    padding: "0",
    border: "none",
  },
  legend: {
    display: "flex",
    width: "100%",
    alignItems: "center",
    gap: tokens.spacingHorizontalS,
    paddingBottom: tokens.spacingVerticalXS,
    fontSize: tokens.fontSizeBase200,
    lineHeight: tokens.lineHeightBase200,
    color: tokens.colorNeutralForeground2,
  },
  mono: {
    fontFamily: tokens.fontFamilyMonospace,
  },
  push: {
    marginLeft: "auto",
  },
  values: {
    display: "flex",
    flexWrap: "wrap",
    gap: tokens.spacingHorizontalXS,
  },
  value: {
    minWidth: "0",
    gap: tokens.spacingHorizontalXS,
    fontFamily: tokens.fontFamilyMonospace,
    fontWeight: tokens.fontWeightRegular,
  },
  count: {
    fontVariantNumeric: "tabular-nums",
    color: tokens.colorNeutralForeground3,
  },
  swatch: {
    display: "inline-block",
    width: "6px",
    height: "6px",
    flexShrink: "0",
    borderRadius: tokens.borderRadiusCircular,
  },
  listHead: {
    display: "flex",
    minHeight: "2rem",
    flexShrink: "0",
    alignItems: "center",
    gap: tokens.spacingHorizontalS,
    borderTopStyle: "solid",
    borderBottomStyle: "solid",
    borderTopWidth: tokens.strokeWidthThin,
    borderBottomWidth: tokens.strokeWidthThin,
    borderTopColor: tokens.colorNeutralStroke2,
    borderBottomColor: tokens.colorNeutralStroke2,
    backgroundColor: tokens.colorNeutralBackground2,
    paddingInline: tokens.spacingHorizontalS,
    fontSize: tokens.fontSizeBase200,
    lineHeight: tokens.lineHeightBase200,
    color: tokens.colorNeutralForeground2,
  },
  strong: {
    fontFamily: tokens.fontFamilyMonospace,
    color: tokens.colorNeutralForeground1,
  },
  list: {
    minHeight: "0",
    flex: "1",
    overflow: "auto",
    margin: "0",
    padding: "0",
    listStyleType: "none",
  },
  nested: {
    margin: "0",
    padding: "0",
    listStyleType: "none",
  },
  group: {
    borderBottomStyle: "solid",
    borderBottomWidth: tokens.strokeWidthThin,
    borderBottomColor: tokens.colorNeutralStroke2,
  },
  groupRow: {
    display: "flex",
    minHeight: "1.75rem",
    alignItems: "center",
    gap: tokens.spacingHorizontalXS,
    paddingInline: tokens.spacingHorizontalXS,
  },
  fold: {
    minWidth: "0",
    flex: "1",
    justifyContent: "flex-start",
    gap: tokens.spacingHorizontalXS,
    paddingInline: tokens.spacingHorizontalXS,
    fontWeight: tokens.fontWeightRegular,
  },
  groupName: {
    minWidth: "0",
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
    fontFamily: tokens.fontFamilyMonospace,
    fontSize: tokens.fontSizeBase200,
    fontWeight: tokens.fontWeightSemibold,
    color: tokens.colorNeutralForeground1,
  },
  groupCount: {
    marginLeft: "auto",
    flexShrink: "0",
    fontFamily: tokens.fontFamilyMonospace,
    fontSize: tokens.fontSizeBase200,
    color: tokens.colorNeutralForeground2,
  },
  item: {
    display: "flex",
    minHeight: "1.5rem",
    alignItems: "center",
    gap: tokens.spacingHorizontalXS,
    paddingLeft: tokens.spacingHorizontalXXL,
    paddingRight: tokens.spacingHorizontalS,
  },
  itemLabel: {
    minWidth: "0",
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
    fontFamily: tokens.fontFamilyMonospace,
    fontSize: tokens.fontSizeBase200,
    lineHeight: tokens.lineHeightBase200,
    color: tokens.colorNeutralForeground1,
  },
  itemButton: {
    minWidth: "0",
    height: "auto",
    justifyContent: "flex-start",
    paddingInline: "0",
    fontWeight: tokens.fontWeightRegular,
  },
  unticked: {
    color: tokens.colorNeutralForeground3,
  },
  itemValue: {
    marginLeft: "auto",
    flexShrink: "0",
    fontFamily: tokens.fontFamilyMonospace,
    fontSize: tokens.fontSizeBase200,
    fontVariantNumeric: "tabular-nums",
    color: tokens.colorNeutralForeground2,
  },
  none: {
    paddingInline: tokens.spacingHorizontalM,
    paddingBlock: tokens.spacingVerticalS,
    fontSize: tokens.fontSizeBase300,
    color: tokens.colorNeutralForeground2,
  },
  stage: {
    display: "flex",
    minHeight: "0",
    minWidth: "0",
    flexDirection: "column",
    gap: tokens.spacingVerticalS,
    "@media (width >= 64rem)": {
      overflow: "auto",
    },
  },
  stageHead: {
    display: "flex",
    minHeight: "2rem",
    minWidth: "0",
    flexWrap: "wrap",
    alignItems: "center",
    gap: tokens.spacingHorizontalS,
  },
  stageTitle: {
    margin: "0",
    fontSize: tokens.fontSizeBase400,
    lineHeight: tokens.lineHeightBase400,
    fontWeight: tokens.fontWeightSemibold,
    color: tokens.colorNeutralForeground1,
  },
  stageCount: {
    fontSize: tokens.fontSizeBase300,
    lineHeight: tokens.lineHeightBase300,
    color: tokens.colorNeutralForeground2,
  },
  toolbar: {
    display: "flex",
    flexWrap: "wrap",
    alignItems: "center",
    gap: tokens.spacingHorizontalS,
    marginLeft: "auto",
  },
  plots: {
    display: "grid",
    minWidth: "0",
    gap: tokens.spacingHorizontalS,
    "@media (width >= 96rem)": {
      gridTemplateColumns: "repeat(2, minmax(0, 1fr))",
    },
  },
  single: {
    display: "flex",
    minHeight: "0",
    minWidth: "0",
    flex: "1",
    flexDirection: "column",
  },
});

export interface ExploreTemplateProps<T extends ExploreItem> {
  /** What the items are: ["run", "runs"]. */
  noun: readonly [string, string];
  items: readonly T[];
  facets: readonly ExploreFacet[];
  state: ExploreState;
  onStateChange: (next: ExploreState) => void;
  /** How the search reads an item. Defaults to a substring of its label, group and facets. */
  match?: ExploreMatcher<T>;
  /** Level-specific filters under the search (a parameter and its value). */
  filters?: ReactNode;
  /** What the list is grouped by: "field_GV_m", "status", "kind". */
  groupLabel: string;
  /** Heading of the list's value column. */
  valueLabel?: string;
  /** The item's cell in the value column. */
  renderValue?: (item: T) => ReactNode;
  /** The colour an item has in the plots, so the list is their legend. */
  swatchOf?: (item: T) => string | undefined;
  /** Opens the item (its own page). */
  onOpen?: (item: T) => void;
  /** Heading of the right side. */
  stageTitle?: string;
  /** Controls above the plots: axis, colour, a view switch. */
  toolbar?: ReactNode;
  /** The right side fills the column with one body (a table) instead of a grid of plots. */
  single?: boolean;
  /** The plots, given exactly the items the panel leaves ticked, then every item it shows. */
  children: (plotted: readonly T[], shown: readonly T[]) => ReactNode;
}

const Swatch = ({ color }: { color: string }): JSX.Element => {
  const layoutStyles = useLayoutStyles();
  return <span aria-hidden className={layoutStyles.swatch} style={{ backgroundColor: color }} />;
};

const Tick = ({
  state,
  label,
  onChange,
}: {
  state: CheckState;
  label: string;
  onChange: () => void;
}): JSX.Element => (
  <Checkbox
    size="medium"
    aria-label={label}
    checked={state === "on" ? true : state === "mixed" ? "mixed" : false}
    onChange={onChange}
  />
);

const titleCase = (word: string): string => word.charAt(0).toUpperCase() + word.slice(1);

export const ExploreTemplate = <T extends ExploreItem>({
  noun,
  items,
  facets,
  state,
  onStateChange,
  match,
  filters,
  groupLabel,
  valueLabel,
  renderValue,
  swatchOf,
  onOpen,
  stageTitle = "Compare",
  toolbar,
  single = false,
  children,
}: ExploreTemplateProps<T>): JSX.Element => {
  const layoutStyles = useLayoutStyles();
  const shown = filterExplore(items, state, match);
  const plotted = plottedExplore(items, state, match);
  const groups = groupExplore(shown);
  const shownIds = shown.map((item) => item.id);
  const plural = titleCase(noun[1]);
  const counted = (count: number): string => `${count} ${count === 1 ? noun[0] : noun[1]}`;

  return (
    <section aria-label={`Explore ${noun[1]}`} className={layoutStyles.root}>
      <TemplateCard
        title={plural}
        readout={`${shown.length} of ${items.length} shown`}
        action={
          <Button
            appearance="subtle"
            size="small"
            onClick={() => onStateChange(emptyExploreState())}
          >
            Reset
          </Button>
        }
        flush
        className={layoutStyles.panel}
      >
        <div className={layoutStyles.panelBody}>
          <div className={layoutStyles.filters}>
            <Input
              appearance="underline"
              type="search"
              aria-label={`Filter ${noun[1]}`}
              placeholder="Filter"
              value={state.query}
              onChange={(_, data) => onStateChange({ ...state, query: data.value })}
              contentBefore={<FilterRegular aria-hidden className={layoutStyles.icon} />}
            />
            {filters}
            {facets.map((facet) => {
              const counts = facetCounts(items, facet.key);
              const on = facet.values.filter((entry) =>
                isFacetValueOn(state, facet.key, entry.value),
              ).length;
              return (
                <fieldset key={facet.key} className={layoutStyles.fieldset}>
                  <legend className={layoutStyles.legend}>
                    <span className={facet.mono ? layoutStyles.mono : undefined}>
                      {facet.label}
                    </span>
                    <span className={layoutStyles.push}>
                      {on} of {facet.values.length} values
                    </span>
                  </legend>
                  <div className={layoutStyles.values}>
                    {facet.values.map((entry) => (
                      <ToggleButton
                        key={entry.value}
                        size="small"
                        appearance="subtle"
                        checked={isFacetValueOn(state, facet.key, entry.value)}
                        onClick={() =>
                          onStateChange(toggleFacetValue(state, facet.key, entry.value))
                        }
                        className={layoutStyles.value}
                      >
                        {entry.swatch ? <Swatch color={entry.swatch} /> : null}
                        {entry.label ?? entry.value}
                        <span className={layoutStyles.count}>{counts[entry.value] ?? 0}</span>
                      </ToggleButton>
                    ))}
                  </div>
                </fieldset>
              );
            })}
          </div>
          <div className={layoutStyles.listHead}>
            <Tick
              state={checkStateOf(shownIds, state.hidden)}
              label={`Plot every shown ${noun[0]}`}
              onChange={() => onStateChange(toggleAll(state, shownIds))}
            />
            <span>Grouped by</span>
            <span className={layoutStyles.strong}>{groupLabel}</span>
            {valueLabel ? (
              <span className={mergeClasses(layoutStyles.push, layoutStyles.mono)}>
                {valueLabel}
              </span>
            ) : null}
          </div>
          <ul aria-label={plural} className={layoutStyles.list}>
            {groups.map(({ group, items: members }) => {
              const ids = members.map((item) => item.id);
              const folded = state.collapsed.includes(group);
              const Fold = folded ? ChevronRightRegular : ChevronDownRegular;
              return (
                <li key={group} className={layoutStyles.group}>
                  <div className={layoutStyles.groupRow}>
                    <Tick
                      state={checkStateOf(ids, state.hidden)}
                      label={`Plot ${groupLabel} = ${group}`}
                      onChange={() => onStateChange(toggleAll(state, ids))}
                    />
                    <Button
                      appearance="transparent"
                      size="small"
                      aria-expanded={!folded}
                      icon={<Fold aria-hidden />}
                      onClick={() => onStateChange(toggleCollapsed(state, group))}
                      className={layoutStyles.fold}
                    >
                      <span className={layoutStyles.groupName}>
                        {groupLabel} = {group}
                      </span>
                      <span className={layoutStyles.groupCount}>{counted(members.length)}</span>
                    </Button>
                  </div>
                  {folded ? null : (
                    <ul className={layoutStyles.nested}>
                      {members.map((item) => {
                        const ticked = !state.hidden.includes(item.id);
                        const swatch = swatchOf?.(item);
                        const labelClass = mergeClasses(
                          layoutStyles.itemLabel,
                          !ticked && layoutStyles.unticked,
                        );
                        return (
                          <li key={item.id} className={layoutStyles.item}>
                            <Tick
                              state={ticked ? "on" : "off"}
                              label={`Plot ${item.label}`}
                              onChange={() => onStateChange(toggleItem(state, item.id))}
                            />
                            {swatch && ticked ? <Swatch color={swatch} /> : null}
                            {onOpen ? (
                              <Button
                                appearance="transparent"
                                size="small"
                                onClick={() => onOpen(item)}
                                className={mergeClasses(layoutStyles.itemButton, labelClass)}
                              >
                                {item.label}
                              </Button>
                            ) : (
                              <span className={labelClass}>{item.label}</span>
                            )}
                            {renderValue ? (
                              <span className={layoutStyles.itemValue}>{renderValue(item)}</span>
                            ) : null}
                          </li>
                        );
                      })}
                    </ul>
                  )}
                </li>
              );
            })}
            {groups.length === 0 ? (
              <li className={layoutStyles.none}>No {noun[1]} match these filters</li>
            ) : null}
          </ul>
        </div>
      </TemplateCard>
      <div className={layoutStyles.stage}>
        <header className={layoutStyles.stageHead}>
          <h2 className={layoutStyles.stageTitle}>{stageTitle}</h2>
          <p className={layoutStyles.stageCount}>
            {single ? `${counted(shown.length)} shown` : `${counted(plotted.length)} ticked`}
          </p>
          {toolbar != null ? <div className={layoutStyles.toolbar}>{toolbar}</div> : null}
        </header>
        <div className={single ? layoutStyles.single : layoutStyles.plots}>
          {children(plotted, shown)}
        </div>
      </div>
    </section>
  );
};
