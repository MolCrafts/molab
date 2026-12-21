import {
  Button,
  Checkbox,
  Field,
  mergeClasses,
  Popover,
  PopoverSurface,
  PopoverTrigger,
  Radio,
  Select,
  Tooltip,
} from "@fluentui/react-components";
import { ArrowLeftRegular, ChevronDownRegular, ChevronRightRegular } from "@fluentui/react-icons";
import { useState } from "react";
import { plot } from "@/lib/chart-tokens";
import { ui } from "@/lib/ui-tokens";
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
import { knowledgeClassIcon, mapClassColor } from "./knowledgeClassIcon";
import type { ResearchMap } from "./research-map";
import { reasoningLabel } from "./research-ui";
import { useResearchStyles } from "./researchStyles";

function ArrowSwatch({ role }: { role: string }) {
  const mapStyles = useResearchStyles();

  const style = roleStyles.get(role);
  return (
    <svg
      className={mapStyles.arrowSwatch}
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
  const mapStyles = useResearchStyles();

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
      open={open}
      onOpenChange={(_, { open: value }) => {
        setOpen(value);
        if (value) setPage("root");
      }}
    >
      <PopoverTrigger disableButtonEnhancement>
        <Button
          type="button"
          className={mapStyles.mapMenuTrigger}
          aria-label={changed ? "Map filters · modified" : "Map filters"}
        >
          Filters {changed && <i className={mapStyles.viewModified} aria-hidden="true" />}
          <ChevronDownRegular fontSize={ui.icon.tiny} aria-hidden="true" />
        </Button>
      </PopoverTrigger>
      <PopoverSurface
        className={mergeClasses(mapStyles.mapMenu, mapStyles.viewOptions)}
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
                  className={mapStyles.viewDimension}
                  onClick={() => setPage(key)}
                >
                  <strong>{title}</strong>
                  <span>{summary}</span>
                  <ChevronRightRegular fontSize={ui.icon.small} aria-hidden="true" />
                </Button>
              ))}
            </nav>
            <div className={mapStyles.viewFooter}>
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
            <div className={mapStyles.viewPageHead}>
              <Tooltip content="Back to filters" relationship="label">
                <Button type="button" aria-label="Back to filters" onClick={() => setPage("root")}>
                  <ArrowLeftRegular fontSize={ui.icon.regular} aria-hidden="true" />
                </Button>
              </Tooltip>
              <strong>{label}</strong>
            </div>
            <div className={mapStyles.viewPage}>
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
                        <div className={mapStyles.viewCheck} key={cls}>
                          <Checkbox
                            label={{
                              children: (
                                <>
                                  <Icon
                                    fontSize={ui.icon.regular}
                                    color={mapClassColor(cls)}
                                    aria-hidden
                                  />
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
                            const node = map.nodes.find(
                              (node) => node.cls === cls && node.state === state,
                            );
                            return (
                              <div key={state} className={mapStyles.viewCheck}>
                                <Checkbox
                                  label={{
                                    children: (
                                      <>
                                        <span>
                                          {node ? (reasoningLabel(node) ?? state) : state}
                                        </span>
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
                          <div className={mapStyles.viewHiddenRow} key={node.id}>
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
                    <p className={mapStyles.viewHint}>
                      The focus anchor stays visible, including when its type or state is hidden.
                    </p>
                  )}
                </>
              )}
              {page === "relations" && (
                <>
                  <Field label={<>Show relations</>} className={mapStyles.viewField}>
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
                          <div className={mapStyles.viewCheck}>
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
                          <div key={role.value} className={mapStyles.viewCheck}>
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
                          className={mergeClasses(mapStyles.viewCheck, mapStyles.individualArrow)}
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
                    <div className={mapStyles.viewCheck}>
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
                    <div className={mapStyles.viewCheck}>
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
                      <div className={mapStyles.viewAnchor}>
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
                      <Field label={<>Direction</>} className={mapStyles.viewField}>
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
                      <Field label={<>Depth</>} className={mapStyles.viewField}>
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
                      <p className={mapStyles.viewHint}>
                        Follows the enabled relations. Previewing another document keeps this anchor
                        fixed.
                      </p>
                    </>
                  ) : (
                    <p className={mapStyles.viewHint}>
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
