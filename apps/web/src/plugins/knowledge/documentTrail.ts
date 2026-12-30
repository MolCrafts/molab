import { entityPath } from "@/app/entities/paths";
import { runLabel } from "@/app/runs/runTitle";
import type { BreadcrumbItem, RendererSnapshot, WorkspaceSnapshot } from "@/app/types";
import { hostLabel } from "./hostLabel";

/** Where a document lives, as links: its project, experiment and run. */
export const documentTrail = (snapshot: RendererSnapshot, hostPath: string): BreadcrumbItem[] => {
  const run = snapshot.runs.find((row) => row.path === hostPath);
  const experiment = snapshot.experiments.find((row) =>
    run ? row.id === run.experimentId : row.path === hostPath,
  );
  const projectId = run?.projectId ?? experiment?.projectId;
  const project = snapshot.projects.find((row) =>
    projectId ? row.id === projectId : row.path === hostPath,
  );
  const item = (
    kind: "project" | "experiment" | "run",
    id: string,
    label: string,
  ): BreadcrumbItem => ({
    kind,
    label,
    to: entityPath({ kind, id }, snapshot as WorkspaceSnapshot) ?? undefined,
  });
  const trail = [
    ...(project ? [item("project", project.id, project.name)] : []),
    ...(experiment ? [item("experiment", experiment.id, experiment.name)] : []),
    ...(run ? [item("run", run.id, runLabel(run))] : []),
  ];
  // The workspace, or an entity this snapshot has not loaded: its name alone.
  return trail.length > 0 ? trail : [{ kind: "knowledge", label: hostLabel(snapshot, hostPath) }];
};
