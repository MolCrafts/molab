import { describe, expect, it } from "@rstest/core";
import { filterPicks, groupByScope, parseSort, sortParam } from "./runsPageModel";
import type { WorkspaceRunRow } from "./types";
import { workspaceFacts, workspaceRunKey } from "./workspaceFacts";

const run = (id: string, projectId: string, experimentId: string): WorkspaceRunRow => ({
  id,
  name: id,
  workspaceKey: "ws",
  path: id,
  projectId,
  projectName: `Project ${projectId}`,
  experimentId,
  experimentName: experimentId.replace(/^\w-/, ""),
  definitionHash: "h",
  experimentRevisionId: "rev",
  inputs: [],
  targetHint: null,
  statusSummary: { total: 0, active: 0, notStarted: true, byStatus: {} },
  parameters: {},
  createdAt: "2026-12-01T00:00:00Z",
  executions: [],
});

const rows = [run("1", "p", "p-size"), run("2", "q", "q-size"), run("3", "p", "p-dt")];
const byKey = new Map(rows.map((row) => [workspaceRunKey(row), row]));
const facts = workspaceFacts(rows, 0);
const shape = (by: "Experiment" | "Project") =>
  groupByScope(facts, by, (fact) => byKey.get(fact.id)).map(({ title, facts: members }) => [
    title,
    members.map((fact) => fact.run.id),
  ]);

describe("grouping every run", () => {
  it("keeps experiments of one name in two projects apart", () => {
    expect(shape("Experiment")).toEqual([
      ["dt", ["3"]],
      ["Project p / size", ["1"]],
      ["Project q / size", ["2"]],
    ]);
    expect(shape("Project")).toEqual([
      ["Project p", ["1", "3"]],
      ["Project q", ["2"]],
    ]);
  });
});

describe("the sort in the URL", () => {
  it("reads back what it wrote, for keys that hold a colon", () => {
    const sort = { id: "param:lr", desc: false };
    expect(parseSort(sortParam(sort))).toEqual(sort);
    expect(parseSort("nonsense")).toEqual({ id: "started", desc: true });
  });
});

describe("the picks of the filter view", () => {
  it("are named, and each can be dropped alone", () => {
    const filters = { status: ["failed"], projectId: ["p"], finished: "24h" as const };
    const picks = filterPicks(filters, rows);
    expect(picks.map((pick) => pick.label)).toEqual(["Failed", "Project p", "Last 24 hours"]);
    expect(picks[1]?.remove(filters)).toEqual({ status: ["failed"], finished: "24h" });
  });
});
