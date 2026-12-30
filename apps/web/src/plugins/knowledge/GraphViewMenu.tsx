import {
  Button,
  Checkbox,
  Field,
  makeStyles,
  mergeClasses,
  Popover,
  PopoverSurface,
  PopoverTrigger,
  Radio,
  Select,
  Tooltip,
  tokens,
} from "@fluentui/react-components";
import {
  ArrowLeftRegular,
  ChevronRightRegular,
  FilterFilled,
  FilterRegular,
} from "@fluentui/react-icons";
import { useState } from "react";
import { plot } from "@/lib/chart-tokens";
import { ui } from "@/lib/ui-tokens";
import { stateWord } from "./documentState";
import {
  arrowKey,
  DEFAULT_GRAPH_VIEW,
  displayArrow,
  type GraphViewState,
  type projectGraphView,
  RELATION_GROUPS,
  RELATION_ROLES,
  roleStyles,
} from "./graph-view";
import { knowledgeClassOf } from "./knowledgeClass";
import { knowledgeClassIcon } from "./knowledgeClassIcon";
import type { ResearchMap } from "./research-map";

const useStyles = makeStyles({
  arrowSwatch: { flexShrink: 0 },
  viewOptions: { width: ui.measure.tile, padding: 0 },
  viewDimension: {
    display: "grid",
    gridTemplateColumns: `1fr auto ${ui.glyph.small}`,
    columnGap: tokens.spacingHorizontalM,
    justifyItems: "start",
    width: "100%",
    maxWidth: "none",
    paddingInline: tokens.spacingHorizontalL,
    "& strong": { fontWeight: tokens.fontWeightRegular },
    "& span": {
      color: tokens.colorNeutralForeground3,
      fontSize: tokens.fontSizeBase200,
      fontWeight: tokens.fontWeightRegular,
    },
  },
  viewFooter: {
    borderTop: `${tokens.strokeWidthThin} solid ${tokens.colorNeutralStroke2}`,
    padding: tokens.spacingHorizontalS,
  },
  viewPageHead: {
    display: "flex",
    alignItems: "center",
    columnGap: tokens.spacingHorizontalS,
    padding: tokens.spacingHorizontalS,
    borderBottom: `${tokens.strokeWidthThin} solid ${tokens.colorNeutralStroke2}`,
  },
  viewPage: {
    display: "flex",
    flexDirection: "column",
    rowGap: tokens.spacingVerticalM,
    paddingBlock: tokens.spacingVerticalM,
    paddingInline: tokens.spacingHorizontalL,
    maxHeight: `min(${ui.viewport.short},${ui.measure.content})`,
    overflow: "auto",
    "& fieldset": { border: 0, padding: 0, margin: 0, minWidth: 0 },
    "& legend": { fontWeight: tokens.fontWeightSemibold },
    "& summary": { cursor: "pointer", marginBottom: tokens.spacingVerticalS },
  },
  viewCheck: {
    "& label": { display: "flex", alignItems: "center", columnGap: tokens.spacingHorizontalS },
    "& small": { color: tokens.colorNeutralForeground3, fontVariantNumeric: "tabular-nums" },
  },
  viewHiddenRow: {
    display: "flex",
    alignItems: "center",
    columnGap: tokens.spacingHorizontalM,
    "& span": { flexGrow: 1, minWidth: 0, overflowWrap: "anywhere" },
  },
  viewHint: { margin: 0, color: tokens.colorNeutralForeground3 },
  individualArrow: {
    "& span": { minWidth: 0, overflowWrap: "anywhere" },
    "& small": { display: "block" },
  },
  viewAnchor: { display: "grid" },
});

/** How a role is drawn on the map. */
export function ArrowSwatch({ role }: { role: string }) {
  const styles = useStyles();

  const style = roleStyles.get(role);
  return (
    <svg
      className={styles.arrowSwatch}
      width={plot.swatch.arrowWidth}
      height={plot.swatch.arrowHeight}
      viewBox="0 0 28 14"
      aria-hidden="true"
      fill="none"
      stroke={style?.color}
      strokeWidth={plot.line.strong}
    >
      <path d="M1 7h24" strokeDasharray={style?.dash} />
      <path d="m20 2 5 5-5 5" />
    </svg>
  );
}

/** One compact popover, two levels. Each page edits only its own dimension. */
export function GraphViewMenu({
  map,
  view,
  projection,
  selected,
  onChange,
}: {
  map: ResearchMap;
  view: GraphViewState;
  projection: ReturnType<typeof projectGraphView>;
  selected: string;
  onChange: (next: GraphViewState) => void;
}) {
  const styles = useStyles();

  const [open, setOpen] = useState(false);
  const [page, setPage] = useState<"root" | "nodes" | "relations" | "scope">("root");
  const classes = [...new Set(map.nodes.map((node) => node.cls))].sort();
  const titles = new Map(map.nodes.map((node) => [node.id, node.title]));
  const selectedNode = map.nodes.find((node) => node.id === selected);
  const focus = view.focus;
  const anchor = map.nodes.find((node) => node.id === focus?.anchor);
  const stateful = classes.flatMap((cls) => {
    const nodes = map.nodes.filter((node) => node.cls === cls && node.state);
    return nodes.length
      ? [{ cls, states: [...new Set(nodes.map((node) => node.state ?? ""))] }]
      : [];
  });
  const hiddenByNode = [...projection.hidden.values()].filter((reasons) =>
    reasons.some((reason) => reason !== "scope"),
  ).length;
  const manual = map.nodes.filter((node) => view.hiddenNodes.includes(node.id));
  const roleSet = view.roles ?? RELATION_ROLES;
  const preset =
    view.roles === null
      ? "all"
      : (["lineage", "evidence", "citations"].find((_name, index) => {
          const roles = RELATION_GROUPS[index].roles.map((role) => role.value);
          return roles.length === roleSet.length && roles.every((role) => roleSet.includes(role));
        }) ?? "custom");
  const changed =
    view.hiddenClasses.length > 0 ||
    Object.values(view.hiddenStates).some((states) => states.length > 0) ||
    view.hiddenNodes.length > 0 ||
    view.hiddenArrows.length > 0 ||
    view.roles !== null ||
    view.focus !== null;
  const toggleRoles = (roles: readonly string[], checked: boolean) => {
    const next = new Set(view.roles ?? RELATION_ROLES);
    for (const role of roles) {
      if (checked) next.add(role);
      else next.delete(role);
    }
    onChange({ ...view, roles: RELATION_ROLES.every((role) => next.has(role)) ? null : [...next] });
  };
  const label = { root: "Filters", nodes: "Nodes", relations: "Arrows", scope: "Scope" }[page];
  return (
    <Popover
      positioning="below-start"
      open={open}
      onOpenChange={(_, { open: value }) => {
        setOpen(value);
        if (value) setPage("root");
      }}
    >
      <PopoverTrigger disableButtonEnhancement>
        <Button
          type="button"
          size="small"
          appearance="subtle"
          icon={changed ? <FilterFilled /> : <FilterRegular />}
          aria-label={changed ? "Filters, modified" : "Filters"}
        >
          Filters
        </Button>
      </PopoverTrigger>
      <PopoverSurface
        className={styles.viewOptions}
        aria-label="Graph view"
        data-graph-controls="true"
        onKeyDown={(event) => {
          if (event.key === "Escape" && page !== "root") {
            event.preventDefault();
            setPage("root");
          }
        }}
      >
        {page === "root" ? (
          <>
            <nav aria-label="View dimensions">
              {(
                [
                  ["nodes", "Nodes", hiddenByNode ? `${hiddenByNode} hidden` : "All visible"],
                  [
                    "relations",
                    "Arrows",
                    view.hiddenArrows.length
                      ? `${view.hiddenArrows.length} individually hidden`
                      : {
                          all: "All",
                          lineage: "Workflow",
                          evidence: "Evidence",
                          citations: "Citations",
                          custom: "Custom",
                        }[preset],
                  ],
                  [
                    "scope",
                    "Scope",
                    anchor
                      ? `Focused · ${view.focus?.depth === "all" ? "all hops" : `${view.focus?.depth} hop${view.focus?.depth === 1 ? "" : "s"}`}`
                      : "Project graph",
                  ],
                ] as const
              ).map(([key, title, summary]) => (
                <Button
                  key={key}
                  type="button"
                  appearance="subtle"
                  className={styles.viewDimension}
                  onClick={() => setPage(key)}
                >
                  <strong>{title}</strong>
                  <span>{summary}</span>
                  <ChevronRightRegular fontSize={ui.icon.small} aria-hidden="true" />
                </Button>
              ))}
            </nav>
            <div className={styles.viewFooter}>
              <Button
                type="button"
                appearance="transparent"
                disabled={!changed}
                onClick={() => onChange(DEFAULT_GRAPH_VIEW)}
              >
                Restore default view
              </Button>
            </div>
          </>
        ) : (
          <>
            <div className={styles.viewPageHead}>
              <Tooltip content="Back to filters" relationship="label">
                <Button
                  type="button"
                  appearance="subtle"
                  size="small"
                  aria-label="Back to filters"
                  onClick={() => setPage("root")}
                >
                  <ArrowLeftRegular fontSize={ui.icon.regular} aria-hidden="true" />
                </Button>
              </Tooltip>
              <strong>{label}</strong>
            </div>
            <div className={styles.viewPage}>
              {page === "nodes" && (
                <>
                  <fieldset>
                    <legend>Document types</legend>
                    <Button
                      type="button"
                      appearance="transparent"
                      onClick={() => onChange({ ...view, hiddenClasses: [] })}
                    >
                      Show all types
                    </Button>
                    {classes.map((cls) => {
                      const Icon = knowledgeClassIcon(knowledgeClassOf({ cls }));
                      return (
                        <div className={styles.viewCheck} key={cls}>
                          <Checkbox
                            label={{
                              children: (
                                <>
                                  <Icon fontSize={ui.icon.regular} aria-hidden />
                                  <span>{cls}</span>
                                  <small>
                                    {map.nodes.filter((node) => node.cls === cls).length}
                                  </small>
                                </>
                              ),
                            }}
                            checked={!view.hiddenClasses.includes(cls)}
                            onChange={(event) =>
                              onChange({
                                ...view,
                                hiddenClasses: event.target.checked
                                  ? view.hiddenClasses.filter((value) => value !== cls)
                                  : [...view.hiddenClasses, cls],
                              })
                            }
                          />
                        </div>
                      );
                    })}
                  </fieldset>
                  {stateful.length > 0 && (
                    <details>
                      <summary>Filter by state</summary>
                      {stateful.map(({ cls, states }) => (
                        <fieldset key={cls}>
                          <legend>{cls}</legend>
                          {states.map((state) => {
                            return (
                              <div key={state} className={styles.viewCheck}>
                                <Checkbox
                                  label={{
                                    children: (
                                      <>
                                        <span>{stateWord(state)}</span>
                                      </>
                                    ),
                                  }}
                                  checked={!view.hiddenStates[cls]?.includes(state)}
                                  onChange={(event) =>
                                    onChange({
                                      ...view,
                                      hiddenStates: {
                                        ...view.hiddenStates,
                                        [cls]: event.target.checked
                                          ? (view.hiddenStates[cls] ?? []).filter(
                                              (value) => value !== state,
                                            )
                                          : [...(view.hiddenStates[cls] ?? []), state],
                                      },
                                    })
                                  }
                                />
                              </div>
                            );
                          })}
                        </fieldset>
                      ))}
                    </details>
                  )}
                  <details>
                    <summary>Hidden documents · {manual.length}</summary>
                    {manual.length ? (
                      <>
                        <Button
                          type="button"
                          appearance="transparent"
                          onClick={() => onChange({ ...view, hiddenNodes: [] })}
                        >
                          Restore all hidden documents
                        </Button>
                        {manual.map((node) => (
                          <div className={styles.viewHiddenRow} key={node.id}>
                            <span title={node.id}>{node.title}</span>
                            <Button
                              type="button"
                              appearance="transparent"
                              aria-label={`Restore ${node.title}`}
                              onClick={() =>
                                onChange({
                                  ...view,
                                  hiddenNodes: view.hiddenNodes.filter((id) => id !== node.id),
                                })
                              }
                            >
                              Restore
                            </Button>
                          </div>
                        ))}
                      </>
                    ) : (
                      <p>No individually hidden documents. Right-click a node to hide it.</p>
                    )}
                  </details>
                  {anchor && (
                    <p className={styles.viewHint}>
                      The focus anchor stays visible, including when its type or state is hidden.
                    </p>
                  )}
                </>
              )}
              {page === "relations" && (
                <>
                  <Field label={<>Show relations</>}>
                    <Select
                      appearance="underline"
                      aria-label="Relation preset"
                      value={preset}
                      onChange={(event) => {
                        const value = event.target.value;
                        if (value !== "custom")
                          onChange({
                            ...view,
                            roles:
                              value === "all"
                                ? null
                                : RELATION_GROUPS[
                                    ["lineage", "evidence", "citations"].indexOf(value)
                                  ].roles.map((role) => role.value),
                          });
                      }}
                    >
                      <option value="all">All relations</option>
                      <option value="lineage">Workflow only</option>
                      <option value="evidence">Evidence only</option>
                      <option value="citations">Citations only</option>
                      <option value="custom" disabled>
                        Custom
                      </option>
                    </Select>
                  </Field>
                  {RELATION_GROUPS.map((group) => {
                    const checked = group.roles.filter((role) =>
                      roleSet.includes(role.value),
                    ).length;
                    return (
                      <fieldset key={group.label}>
                        <legend>
                          <div className={styles.viewCheck}>
                            <Checkbox
                              label={{
                                children: (
                                  <>
                                    <strong>{group.label}</strong>
                                  </>
                                ),
                              }}
                              aria-label={`All ${group.label} relations`}
                              checked={checked === group.roles.length}
                              ref={(element) => {
                                if (element)
                                  element.indeterminate =
                                    checked > 0 && checked < group.roles.length;
                              }}
                              onChange={(event) =>
                                toggleRoles(
                                  group.roles.map((role) => role.value),
                                  event.target.checked,
                                )
                              }
                            />
                          </div>
                        </legend>
                        {group.roles.map((role) => (
                          <div key={role.value} className={styles.viewCheck}>
                            <Checkbox
                              label={{
                                children: (
                                  <>
                                    <ArrowSwatch role={role.value} />
                                    <span>{role.label}</span>
                                  </>
                                ),
                              }}
                              checked={roleSet.includes(role.value)}
                              onChange={(event) => toggleRoles([role.value], event.target.checked)}
                            />
                          </div>
                        ))}
                      </fieldset>
                    );
                  })}
                  <details>
                    <summary>Individual arrows · {map.edges.length}</summary>
                    {map.edges.map((edge) => {
                      const key = arrowKey(edge);
                      const { from, to } = displayArrow(edge);
                      return (
                        <div
                          className={mergeClasses(styles.viewCheck, styles.individualArrow)}
                          key={key}
                        >
                          <Checkbox
                            label={{
                              children: (
                                <>
                                  <ArrowSwatch role={edge.role} />
                                  <span>
                                    {titles.get(from)} → {titles.get(to)}
                                    <small>{roleStyles.get(edge.role)?.label ?? edge.role}</small>
                                  </span>
                                </>
                              ),
                            }}
                            checked={!view.hiddenArrows.includes(key)}
                            onChange={(event) =>
                              onChange({
                                ...view,
                                hiddenArrows: event.target.checked
                                  ? view.hiddenArrows.filter((id) => id !== key)
                                  : [...view.hiddenArrows, key],
                              })
                            }
                          />
                        </div>
                      );
                    })}
                  </details>
                </>
              )}
              {page === "scope" && (
                <>
                  <fieldset>
                    <legend>Visible area</legend>
                    <div className={styles.viewCheck}>
                      <Radio
                        label={{
                          children: (
                            <>
                              <span>Project graph</span>
                            </>
                          ),
                        }}
                        name="graph-scope"
                        checked={!anchor}
                        onChange={() => onChange({ ...view, focus: null })}
                      />
                    </div>
                    <div className={styles.viewCheck}>
                      <Radio
                        label={{
                          children: (
                            <>
                              <span>Focus on a document</span>
                            </>
                          ),
                        }}
                        name="graph-scope"
                        checked={Boolean(anchor)}
                        disabled={!anchor && !selectedNode}
                        onChange={() => {
                          if (selectedNode)
                            onChange({
                              ...view,
                              focus: { anchor: selectedNode.id, direction: "both", depth: 1 },
                            });
                        }}
                      />
                    </div>
                  </fieldset>
                  {anchor && focus ? (
                    <>
                      <div className={styles.viewAnchor}>
                        <span>Anchor</span>
                        <strong>{anchor.title}</strong>
                      </div>
                      {selectedNode && selectedNode.id !== anchor.id && (
                        <Button
                          type="button"
                          appearance="transparent"
                          onClick={() =>
                            onChange({
                              ...view,
                              focus: { ...focus, anchor: selectedNode.id },
                            })
                          }
                        >
                          Use selected document as anchor
                        </Button>
                      )}
                      <Field label={<>Direction</>}>
                        <Select
                          appearance="underline"
                          aria-label="Focus direction"
                          value={view.focus?.direction}
                          onChange={(event) =>
                            onChange({
                              ...view,
                              focus: {
                                ...focus,
                                direction: event.target.value as NonNullable<
                                  GraphViewState["focus"]
                                >["direction"],
                              },
                            })
                          }
                        >
                          <option value="both">Both directions</option>
                          <option value="incoming">Incoming arrows</option>
                          <option value="outgoing">Outgoing arrows</option>
                        </Select>
                      </Field>
                      <Field label={<>Depth</>}>
                        <Select
                          appearance="underline"
                          aria-label="Focus depth"
                          value={view.focus?.depth}
                          onChange={(event) =>
                            onChange({
                              ...view,
                              focus: {
                                ...focus,
                                depth:
                                  event.target.value === "all"
                                    ? "all"
                                    : (Number(event.target.value) as 1 | 2),
                              },
                            })
                          }
                        >
                          <option value="1">1 hop</option>
                          <option value="2">2 hops</option>
                          <option value="all">All hops</option>
                        </Select>
                      </Field>
                      <p className={styles.viewHint}>
                        Follows the enabled relations. Previewing another document keeps this anchor
                        fixed.
                      </p>
                    </>
                  ) : (
                    <p className={styles.viewHint}>
                      Select a document, then focus here. You can also right-click a node and choose
                      “Focus here”.
                    </p>
                  )}
                </>
              )}
            </div>
          </>
        )}
      </PopoverSurface>
    </Popover>
  );
}
