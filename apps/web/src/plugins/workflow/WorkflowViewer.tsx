import { makeStyles, tokens } from "@fluentui/react-components";
import { FlowRegular, NumberSymbolRegular, ShapesRegular } from "@fluentui/react-icons";
import { ErrorBar } from "@molcrafts/ui/react-error";
import { useState } from "react";
import {
  type CountBar,
  CountBars,
  DataTable,
  DialLegend,
  EmptyState,
  EntityPage,
  GaugeSection,
  Instrument,
  InstrumentStrip,
  InventoryCanvas,
  OverviewCanvas,
  OverviewSurface,
  SuccessDial,
  Tally,
} from "@/app/components/entity";
import { countStatuses, type StatusCounts } from "@/app/status/vocabulary";
import type { RendererProps } from "@/app/types";
import type { TaskNodeJson } from "@/components/workflow/task-graph-ir";
import { ui } from "@/lib/ui-tokens";
import { WorkflowGraphViewer } from "@/plugins/workflow/WorkflowGraphViewer";

const useLayoutStyles = makeStyles({
  text: {
    fontSize: tokens.fontSizeBase300,
    lineHeight: tokens.lineHeightBase300,
    color: tokens.colorNeutralForeground1,
  },
  identifier: {
    fontFamily: tokens.fontFamilyMonospace,
    fontSize: tokens.fontSizeBase200,
    lineHeight: tokens.lineHeightBase200,
    color: tokens.colorNeutralForeground2,
  },
  workflowOverviewBodyText: {
    maxWidth: ui.prose.body,
    fontSize: tokens.fontSizeBase300,
    lineHeight: tokens.lineHeightBase300,
    color: tokens.colorNeutralForeground2,
  },
  row: {
    display: "flex",
    minWidth: "0",
    alignItems: "center",
    gap: tokens.spacingHorizontalL,
  },
});

const taskStatusCounts = (tasks: readonly TaskNodeJson[]): StatusCounts =>
  countStatuses(tasks.map((task) => task.status));

const taskTypeCounts = (tasks: readonly TaskNodeJson[]): { type: string; count: number }[] => {
  const counts = new Map<string, number>();
  for (const task of tasks) {
    const type = task.type || "task";
    counts.set(type, (counts.get(type) ?? 0) + 1);
  }
  return [...counts.entries()]
    .map(([type, count]) => ({ type, count }))
    .sort((left, right) => right.count - left.count || left.type.localeCompare(right.type));
};

const TaskTable = ({ tasks }: { tasks: readonly TaskNodeJson[] }): JSX.Element => {
  const layoutStyles = useLayoutStyles();
  return (
    <OverviewSurface>
      <InventoryCanvas>
        <DataTable
          columns={[
            {
              key: "task",
              flexible: true,
              header: "Task",
              cell: (task) => <span className={layoutStyles.text}>{task.label || task.id}</span>,
            },
            {
              key: "type",
              header: "Type",
              cell: (task) => <span className={layoutStyles.identifier}>{task.type}</span>,
            },
          ]}
          data={[...tasks]}
          getRowKey={(task) => task.id}
          getRowLabel={(task) => task.label || task.id}
          empty={<EmptyState title="No tasks yet" />}
        />
      </InventoryCanvas>
    </OverviewSurface>
  );
};

const WorkflowOverviewBody = ({
  tasks,
  summary,
  onOpenTasks,
}: {
  tasks: readonly TaskNodeJson[];
  summary: string | null | undefined;
  onOpenTasks: () => void;
}): JSX.Element => {
  const layoutStyles = useLayoutStyles();

  const statuses = taskStatusCounts(tasks);
  const types = taskTypeCounts(tasks);
  const bars: CountBar[] = types.map((item) => ({
    key: item.type,
    label: item.type,
    value: item.count,
    readout: `${item.count} ${item.count === 1 ? "task" : "tasks"}`,
    tip: `${item.type}: ${item.count} of ${tasks.length} tasks`,
  }));

  if (tasks.length === 0) {
    return (
      <OverviewCanvas>
        <EmptyState title="No tasks yet" />
      </OverviewCanvas>
    );
  }

  return (
    <OverviewCanvas>
      {summary ? <p className={layoutStyles.workflowOverviewBodyText}>{summary}</p> : null}
      <InstrumentStrip label="Workflow gauges">
        {statuses.total > 0 ? (
          <Instrument title="State">
            <span className={layoutStyles.row}>
              <SuccessDial counts={statuses} />
              <DialLegend counts={statuses} unit={["task", "tasks"]} />
            </span>
          </Instrument>
        ) : null}
        <Instrument
          title="Tasks"
          figure={tasks.length}
          caption={
            <Tally
              icon={ShapesRegular}
              value={types.length}
              label={`${types.length} task ${types.length === 1 ? "type" : "types"}`}
            />
          }
          onSelect={onOpenTasks}
          selectLabel={`${tasks.length} tasks. Open the list`}
        />
        <Instrument
          title="Top type"
          figure={types[0]?.type ?? "—"}
          caption={
            types[0] ? (
              <Tally
                icon={NumberSymbolRegular}
                value={`${types[0].count}/${tasks.length}`}
                label={`${types[0].count} of ${tasks.length} tasks`}
              />
            ) : undefined
          }
        />
      </InstrumentStrip>
      <GaugeSection title="Tasks by type">
        <CountBars bars={bars} label="Number of tasks of each type" onPick={onOpenTasks} />
      </GaugeSection>
    </OverviewCanvas>
  );
};

export const WorkflowViewer = (props: RendererProps): JSX.Element => {
  const { selection, snapshot } = props;
  const workflow = snapshot.workflows.find((w) => w.id === selection.objectId);
  const [activeTab, setActiveTab] = useState("graph");

  if (!workflow) {
    return (
      <ErrorBar
        sentence="Workflow not found."
        explanation={`The workspace has no workflow with the identifier ${selection.objectId}.`}
      />
    );
  }

  const tasks = workflow.graph?.task_configs ?? [];

  return (
    <EntityPage
      icon={FlowRegular}
      title={workflow.name}
      activeTab={activeTab}
      onActiveTabChange={setActiveTab}
      tabs={[
        {
          value: "graph",
          label: "Graph",
          content: activeTab === "graph" ? <WorkflowGraphViewer {...props} /> : null,
        },
        {
          value: "overview",
          label: "Overview",
          content: (
            <WorkflowOverviewBody
              tasks={tasks}
              summary={workflow.summary}
              onOpenTasks={() => setActiveTab("tasks")}
            />
          ),
        },
        {
          value: "tasks",
          label: tasks.length > 0 ? `Tasks (${tasks.length})` : "Tasks",
          content: <TaskTable tasks={tasks} />,
        },
      ]}
    />
  );
};
