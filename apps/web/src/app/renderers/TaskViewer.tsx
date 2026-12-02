import { Badge, Button, makeStyles, shorthands, Tooltip, tokens } from "@fluentui/react-components";
import { ArrowDownRegular, ArrowRightRegular, ArrowUpRegular } from "@fluentui/react-icons";
import { useMemo } from "react";
import { PropertyList } from "@/app/components/entity";
import { usePreview } from "@/app/preview/PreviewContext";
import type { ScopedRendererProps, TaskSelection } from "@/app/types";

const useLayoutStyles = makeStyles({
  content: {
    paddingInline: tokens.spacingHorizontalM,
    paddingBlock: tokens.spacingVerticalM,
  },
  h3: {
    marginBottom: tokens.spacingVerticalS,
    fontSize: tokens.fontSizeBase200,
    lineHeight: tokens.lineHeightBase200,
    fontWeight: tokens.fontWeightMedium,
    color: tokens.colorNeutralForeground2,
  },
  caption: {
    fontSize: tokens.fontSizeBase200,
    lineHeight: tokens.lineHeightBase200,
    color: tokens.colorNeutralForeground2,
  },
  taskChipsContent: {
    minWidth: "0",
    "& > :not(:last-child)": {
      borderBottomStyle: "solid",
      borderTopStyle: "solid",
      borderTopWidth: "1px",
      borderBottomWidth: "1px",
      ...shorthands.borderColor("color-mix(in oklab, var(--colorNeutralStroke2) 60%, transparent)"),
    },
  },
  row: {
    display: "flex",
    minWidth: "0",
    alignItems: "center",
    gap: tokens.spacingHorizontalS,
    paddingBlock: "4px",
  },
  identifier: {
    minWidth: "0",
    flex: "1",
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
    fontFamily: tokens.fontFamilyMonospace,
    fontSize: tokens.fontSizeBase200,
    lineHeight: tokens.lineHeightBase200,
    color: tokens.colorNeutralForeground1,
  },
  icon: {
    width: "0.875rem",
    height: "0.875rem",
  },
  column: {
    display: "flex",
    height: "100%",
    flexDirection: "column",
    backgroundColor: tokens.colorNeutralBackground1,
  },
  taskViewerRow: {
    display: "flex",
    alignItems: "center",
    justifyContent: "space-between",
    gap: tokens.spacingHorizontalS,
    borderBottomStyle: "solid",
    borderBottomWidth: "1px",
    ...shorthands.borderColor("color-mix(in oklab, var(--colorNeutralStroke2) 70%, transparent)"),
    backgroundColor: "color-mix(in oklab, var(--colorNeutralBackground3) 20%, transparent)",
    paddingInline: tokens.spacingHorizontalM,
    paddingBlock: tokens.spacingVerticalS,
  },
  h2: {
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
    fontSize: tokens.fontSizeBase200,
    lineHeight: tokens.lineHeightBase200,
    fontWeight: tokens.fontWeightMedium,
    color: tokens.colorNeutralForeground2,
  },
  scrollArea: {
    flex: "1",
    "& > :not(:last-child)": {
      borderBottomStyle: "solid",
      borderTopStyle: "solid",
      borderTopWidth: "1px",
      borderBottomWidth: "1px",
      ...shorthands.borderColor("color-mix(in oklab, var(--colorNeutralStroke2) 50%, transparent)"),
    },
    overflow: "auto",
  },
  taskViewerIdentifier: {
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
    fontFamily: tokens.fontFamilyMonospace,
    fontSize: tokens.fontSizeBase400,
    lineHeight: tokens.lineHeightBase400,
    fontWeight: tokens.fontWeightSemibold,
    color: tokens.colorNeutralForeground1,
  },
  taskViewerIdentifier2: {
    marginTop: "4px",
    fontFamily: tokens.fontFamilyMonospace,
    fontSize: tokens.fontSizeBase200,
    lineHeight: tokens.lineHeightBase200,
    color: tokens.colorNeutralForeground2,
  },
  pre: {
    maxHeight: "320px",
    overflow: "auto",
    borderRadius: tokens.borderRadiusMedium,
    ...shorthands.borderStyle("solid"),
    ...shorthands.borderWidth("1px"),
    ...shorthands.borderColor("color-mix(in oklab, var(--colorNeutralStroke2) 60%, transparent)"),
    backgroundColor: "color-mix(in oklab, var(--colorNeutralBackground3) 30%, transparent)",
    padding: tokens.spacingHorizontalM,
    fontFamily: tokens.fontFamilyMonospace,
    fontSize: tokens.fontSizeBase200,
    lineHeight: tokens.lineHeightBase300,
    color: tokens.colorNeutralForeground1,
  },
  taskViewerCaption: {
    fontSize: tokens.fontSizeBase200,
    lineHeight: tokens.lineHeightBase200,
    fontStyle: "italic",
    color: tokens.colorNeutralForeground2,
  },
  taskViewerRow3: {
    display: "flex",
    alignItems: "center",
    gap: tokens.spacingHorizontalS,
  },
  taskViewerIcon: {
    height: "12px",
    width: "12px",
    flex: "none",
    color: tokens.colorNeutralForeground2,
  },
});

/**
 * TaskViewer — the right-inspector panel shown when a workflow-graph node is
 * clicked. It renders *in place* over the current run page (the graph stays in
 * the center); it is never a standalone navigable page. Shows the task's
 * identity, its place in the DAG (upstream → this → downstream, each clickable
 * to re-pin the inspector), and the run assets it produced.
 */
const formatConfigValue = (value: unknown): string => {
  if (value === null || value === undefined) return "—";
  if (Array.isArray(value)) return value.join(", ");
  if (typeof value === "object") return JSON.stringify(value);
  return String(value);
};

const Section = ({
  title,
  children,
}: {
  title: string;
  children: React.ReactNode;
}): JSX.Element => {
  const layoutStyles = useLayoutStyles();
  return (
    <div className={layoutStyles.content}>
      <h3 className={layoutStyles.h3}>{title}</h3>
      {children}
    </div>
  );
};

const TaskChips = ({
  ids,
  runId,
  onInspect,
}: {
  ids: string[];
  runId: string;
  onInspect: (id: string, runId: string) => void;
}): JSX.Element => {
  const layoutStyles = useLayoutStyles();
  return ids.length === 0 ? (
    <span className={layoutStyles.caption}>none</span>
  ) : (
    <div className={layoutStyles.taskChipsContent}>
      {ids.map((id) => (
        <div key={id} className={layoutStyles.row}>
          <span className={layoutStyles.identifier}>{id}</span>
          <Tooltip content={`Preview task ${id}`} relationship="label">
            <Button
              onClick={() => onInspect(id, runId)}
              appearance="subtle"
              size="small"
              aria-label={`Preview task ${id}`}
              icon={<ArrowRightRegular className={layoutStyles.icon} />}
            />
          </Tooltip>
        </div>
      ))}
    </div>
  );
};

export const TaskViewer = ({
  selection,
  snapshot,
}: ScopedRendererProps<"runs" | "workflows" | "experiments">): JSX.Element | null => {
  const layoutStyles = useLayoutStyles();

  const preview = usePreview();

  const task = selection.objectType === "task" ? (selection as TaskSelection) : null;
  const runId = task?.runId ?? "";
  const taskId = task?.taskId ?? "";

  const run = useMemo(() => snapshot.runs.find((r) => r.id === runId), [snapshot.runs, runId]);
  const workflow = useMemo(() => {
    // From a run page, scope to the run's experiment; in a compiled preview
    // (no run) resolve the owning workflow by which graph contains the node.
    if (run) return snapshot.workflows.find((w) => w.experimentId === run.experimentId) ?? null;
    return (
      snapshot.workflows.find((w) => w.graph?.task_configs.some((n) => n.id === taskId)) ?? null
    );
  }, [snapshot.workflows, run, taskId]);
  const node = workflow?.graph?.task_configs.find((n) => n.id === taskId) ?? null;
  const links = workflow?.graph?.links ?? [];
  const upstream = links.filter((e) => e.to === taskId).map((e) => e.from);
  // An edge previews the neighbouring task (L12); the breadcrumb leads back.
  const inspectTask = (id: string, owner: string): void => {
    if (run) {
      preview.preview({
        kind: "task",
        runId: owner,
        projectId: run.projectId,
        experimentId: run.experimentId,
        taskId: id,
      });
      return;
    }
    const experiment = workflow
      ? snapshot.experiments.find((item) => item.id === workflow.experimentId)
      : undefined;
    if (experiment)
      preview.preview({
        kind: "node",
        projectId: experiment.projectId,
        experimentId: experiment.id,
        taskId: id,
      });
  };
  const downstream = links.filter((e) => e.from === taskId).map((e) => e.to);

  if (!task) return null;

  return (
    <div className={layoutStyles.column}>
      <div className={layoutStyles.taskViewerRow}>
        <h2 className={layoutStyles.h2}>Task</h2>
        {node?.type && (
          <Badge appearance="tint" color="informative">
            {node.type}
          </Badge>
        )}
      </div>

      <div className={layoutStyles.scrollArea}>
        <Section title="Identity">
          <p className={layoutStyles.taskViewerIdentifier}>{taskId}</p>
          <p className={layoutStyles.taskViewerIdentifier2}>[{node?.label ?? node?.type ?? "—"}]</p>
        </Section>

        {node?.source ? (
          <Section title="Source">
            <pre className={layoutStyles.pre}>
              <code>{node.source}</code>
            </pre>
          </Section>
        ) : (
          <Section title="Source">
            <p className={layoutStyles.taskViewerCaption}>No source captured for this node.</p>
          </Section>
        )}

        {node?.config && Object.keys(node.config).length > 0 && (
          <Section title="Inputs">
            <PropertyList
              monoLabels
              entries={Object.entries(node.config).map(([label, value]) => ({
                label,
                value: formatConfigValue(value),
              }))}
            />
          </Section>
        )}

        <Section title="Upstream">
          <div className={layoutStyles.taskViewerRow3}>
            <ArrowUpRegular className={layoutStyles.taskViewerIcon} />
            <TaskChips ids={upstream} runId={runId} onInspect={inspectTask} />
          </div>
        </Section>

        <Section title="Downstream">
          <div className={layoutStyles.taskViewerRow3}>
            <ArrowDownRegular className={layoutStyles.taskViewerIcon} />
            <TaskChips ids={downstream} runId={runId} onInspect={inspectTask} />
          </div>
        </Section>
      </div>
    </div>
  );
};
