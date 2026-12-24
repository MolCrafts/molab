import { beforeEach, describe, expect, it } from "@rstest/core";
import { strFromU8, unzipSync } from "fflate";
import { getResponse } from "msw";
import type { ExecutionOutputsResponse } from "../../../src/api/generated/models/ExecutionOutputsResponse";
import type { ExecutionResponse } from "../../../src/api/generated/models/ExecutionResponse";
import type { ManagedAssetResponse } from "../../../src/api/generated/models/ManagedAssetResponse";
import type { RunResponse } from "../../../src/api/generated/models/RunResponse";
import {
  getAllProjects,
  getExperimentsByProject,
  getFile,
  getRunsByExperiment,
  resetDatabase,
} from "../../db";
import { DISTIL_PROJECT } from "../../db/distilMaceLesData";
import { handlers } from "../index";

Reflect.set(globalThis, "location", new URL("http://localhost/"));
const request = async (path: string, init?: RequestInit): Promise<Response> => {
  const response = await getResponse(handlers, new Request(`http://localhost/api${path}`, init));
  if (!response) throw new Error(`No mock response for ${path}`);
  return response;
};
const json = async <T>(path: string): Promise<T> => {
  const response = await request(path);
  expect(response.status).toBe(200);
  return response.json() as Promise<T>;
};
const post = (data: unknown): RequestInit => ({
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify(data),
});
const base = "/projects/protein-folding/experiments/exp-001/runs/run-001";
const attempt = `${base}/executions/exec-run-001-01`;

describe("offline showcase contracts", () => {
  beforeEach(() => resetDatabase());

  it("exposes every seeded run and attempt through the current API, including explicit workspace reads", async () => {
    for (const project of getAllProjects()) {
      for (const exp of getExperimentsByProject(project.id)) {
        const path = `/projects/${project.id}/experiments/${exp.id}`;
        const runs = await json<RunResponse[]>(`${path}/runs`);
        expect(runs).toHaveLength(getRunsByExperiment(exp.id).length);
        for (const run of runs) {
          const executions = await json<ExecutionResponse[]>(`${path}/runs/${run.id}/executions`);
          expect(executions).toEqual(run.executions);
          expect(run.statusSummary.total).toBe(executions.length);
          for (const execution of executions) {
            const outputs = await json<ExecutionOutputsResponse>(
              `${path}/runs/${run.id}/executions/${execution.id}/outputs`,
            );
            expect(outputs.executionId).toBe(execution.id);
            for (const asset of outputs.assets ?? []) {
              const content = await request(
                `${path}/runs/${run.id}/executions/${execution.id}/assets/${asset.id}/content`,
              );
              // distil-mace-les lists the lab's products at their real size; only 6852861's
              // figure carries bytes, so the others answer 404.
              if (project.id === DISTIL_PROJECT.id && content.status === 404) continue;
              expect((await content.arrayBuffer()).byteLength).toBe(asset.size);
            }
          }
        }
      }
    }
    const flat = await json(`${attempt}/files`);
    expect(await json(`/workspaces/feature-showcase${attempt}/files`)).toEqual(flat);
    expect((await request(`/workspaces/not-served${attempt}/files`)).status).toBe(501);
  });

  it("reads a journal, failed evidence, raw plots and multi-frame structures without fallback data", async () => {
    const journal = await json<{ workflow: { task_configs: Array<{ status: string }> } }>(
      `${attempt}/workflow`,
    );
    expect(journal.workflow.task_configs.every((t) => t.status === "completed")).toBe(true);
    const outputs = await json<ExecutionOutputsResponse>(
      "/projects/protein-folding/experiments/exp-001/runs/run-003/executions/exec-run-003-01/outputs",
    );
    expect(outputs.stderr).toContain("CUDA out of memory");
    expect(outputs.evidence?.some((e) => e.path === "traceback.txt")).toBe(true);
    const xyz = await json<{ content: string; size: number }>(
      `${attempt}/file/text?path=out/trajectory.xyz`,
    );
    expect(xyz.content.match(/frame /g)).toHaveLength(12);
    expect(new TextEncoder().encode(xyz.content).byteLength).toBe(xyz.size);
    const plot = await json<{ content: string }>(
      `${attempt}/file/text?path=out/observables/energy.mlp.vl.json`,
    );
    expect(JSON.parse(plot.content).data.values).toHaveLength(51);
    expect((await request(`${attempt}/file/text?path=../../secret`)).status).toBe(403);
    expect((await request(`${attempt}/file/text?path=missing.txt`)).status).toBe(404);
  });

  it("round-trips binary uploads and exports valid ZIPs containing the same files", async () => {
    const bytes = new Uint8Array([0, 255, 128, 65, 0, 13]);
    expect(
      (
        await request("/workspace/file/upload?path=uploads/example.bin", {
          method: "POST",
          body: bytes,
        })
      ).status,
    ).toBe(201);
    const downloaded = await request("/workspace/file/blob?path=uploads/example.bin");
    expect(new Uint8Array(await downloaded.arrayBuffer())).toEqual(bytes);
    const files = await json<{ children: Array<{ path: string }> }>(
      "/workspace/files?path=uploads",
    );
    expect(files.children.map((f) => f.path)).toContain("/uploads/example.bin");
    const archive = unzipSync(
      new Uint8Array(await (await request(`${base}/export`)).arrayBuffer()),
    );
    expect(JSON.parse(strFromU8(archive["run.json"])).id).toBe("run-001");
    expect(strFromU8(archive["executions/exec-run-001-01/out/trajectory.xyz"])).toContain(
      "frame 12",
    );
  });

  it("creates and cancels a retry while keeping dashboard attempts consistent", async () => {
    const response = await request(
      `${base}/executions`,
      post({ mode: "rerun", basedOnExecutionId: "exec-run-001-01", target: "laptop" }),
    );
    expect(response.status).toBe(201);
    const execution = (await response.json()) as ExecutionResponse;
    expect(execution.mode).toBe("rerun");
    expect((await request(`${base}/executions/${execution.id}/cancel`, post({}))).status).toBe(200);
    const run = await json<RunResponse>(base);
    expect(run.executions?.find((e) => e.id === execution.id)?.status).toBe("cancelled");
    expect(run.statusSummary.byStatus).toEqual({ succeeded: 1, cancelled: 1 });
    const dashboard = await json<{
      runs: Array<{ id: string; executions: Array<{ executionId: string; status: string }> }>;
    }>("/workspace/runs");
    expect(
      dashboard.runs
        .find((r) => r.id === "run-001")
        ?.executions.find((e) => e.executionId === execution.id)?.status,
    ).toBe("cancelled");
    expect((await request(`${base}/executions/${execution.id}/cancel`, post({}))).status).toBe(409);
  });

  it("serves one asset record and the bytes an attempt registered", async () => {
    const asset = await json<ManagedAssetResponse>("/projects/protein-folding/assets/asset-003");
    expect(asset.ref).toBe("molab:asset/asset-003");
    expect(asset.originKind).toBe("execution");
    expect(asset.runId).toBe("run-001");
    const outputs = await json<ExecutionOutputsResponse>(`${attempt}/outputs`);
    const metrics = outputs.assets?.find((item) => item.id.endsWith("-metrics"));
    expect(metrics?.originKind).toBe("execution");
    expect(metrics?.ref.startsWith("molab:asset/")).toBe(true);
    const content = await request(`${attempt}/assets/${metrics?.id}/content`);
    expect((await content.json()).plddt_mean).toBe(87.4);
  });

  it("covers knowledge classes, search, harvest, task registry and notebook export", async () => {
    const knowledge = await json<{ notes: Array<{ cls: string }> }>("/knowledge");
    expect(new Set(knowledge.notes.map((n) => n.cls))).toEqual(
      new Set([
        "Note",
        "Finding",
        "Observation",
        "Report",
        "Plan",
        "Literature",
        "Hypothesis",
        "Goal",
        "Decision",
        "Roadmap",
        "Milestone",
        "Todo",
        "Manuscript",
      ]),
    );
    const search = await json<{ hits: unknown[] }>("/knowledge/search?q=energy");
    expect(search.hits.length).toBeGreaterThan(0);
    const harvested = await request(
      `${base}/harvest`,
      post({ narrative: "Stable baseline", name: "contract-harvest" }),
    );
    expect(harvested.status).toBe(201);
    const doc = (await harvested.json()) as { path: string };
    const note = await json<{ body: string }>(
      `/knowledge/note?path=${encodeURIComponent(doc.path)}`,
    );
    expect(note.body).toContain("Stable baseline");
    const archive = unzipSync(
      new Uint8Array(await (await request("/knowledge/export")).arrayBuffer()),
    );
    expect(archive[doc.path]).toBeDefined();
    const registry = await json<{ total: number; taskTypes: Array<{ slug: string }> }>("/tasks");
    expect(registry.total).toBeGreaterThan(0);
    for (const task of registry.taskTypes)
      expect((await request(`/tasks/${task.slug}`)).status).toBe(200);
  });

  it("keeps CRUD counts and filesystem branches consistent", async () => {
    const deleted = await request("/projects/nve-drift/experiments/exp-nve", { method: "DELETE" });
    expect(deleted.status).toBe(200);
    expect(getRunsByExperiment("exp-nve")).toHaveLength(0);
    const project = await json<{ experimentCount: number }>("/projects/nve-drift");
    expect(project.experimentCount).toBe(1);
    expect((await request("/projects/nve-drift/experiments/exp-nve/runs/md-001")).status).toBe(404);
    const listing = await json<{ children: Array<{ name: string }> }>(
      "/workspace/files?path=projects/nve-drift/experiments",
    );
    expect(listing.children.map((n) => n.name)).toEqual(["thermostat-validation"]);
    expect(
      (
        await request("/workspace/file/upload?path=uploads/note.txt", {
          method: "POST",
          body: "Uploaded text",
        })
      ).status,
    ).toBe(201);
    expect((await json<{ content: string }>("/workspace/file?path=uploads/note.txt")).content).toBe(
      "Uploaded text",
    );
  });

  it("links queue jobs to the same executions and exposes logs and history", async () => {
    const queue = await json<{
      jobs: Array<{ jobId: string; runId: string; executionId: string }>;
    }>("/plugins/molq/jobs");
    expect(queue.jobs.length).toBeGreaterThan(0);
    for (const job of queue.jobs) {
      const detail = await json<{ metadata: { run_id: string } }>(
        `/plugins/molq/jobs/${job.jobId}`,
      );
      expect(detail.metadata.run_id).toBe(job.runId);
    }
    expect(
      await (await request(`/plugins/molq/jobs/${queue.jobs[0].jobId}/logs`)).text(),
    ).toContain("data:");
    const history = await json<unknown[]>("/history");
    expect(history.length).toBeGreaterThan(10);
  });

  it("carries distil-mace-les as the lab has it, plus the two state examples beside it", async () => {
    const project = DISTIL_PROJECT.id;
    const experiments = getExperimentsByProject(project);
    expect(experiments).toHaveLength(8);
    const runs = experiments.flatMap((exp) => getRunsByExperiment(exp.id));
    expect(runs).toHaveLength(29);
    const shown = (run: Pick<RunResponse, "executions">) => run.executions?.at(-1)?.displayStatus;
    const counts = Object.fromEntries(
      ["succeeded", "stopped", "cancelled", "interrupted", "failed"].map((status) => [
        status,
        runs.filter((run) => shown(run) === status).length,
      ]),
    );
    expect(counts).toEqual({ succeeded: 18, stopped: 5, cancelled: 3, interrupted: 2, failed: 1 });
    expect(runs.filter((run) => run.supersededBy)).toHaveLength(3);
    // 6852861 (stopped): its logs, metrics with units and wall clocks, and its figure's bytes.
    const peo = experiments.find((exp) => exp.name === "peo-gen0");
    const stopped = runs.find((run) => run.id === "01a283a3-fe59-75f7-b469-71646efab807");
    const path = `/projects/${project}/experiments/${peo?.id}/runs/${stopped?.id}/executions/e02`;
    const outputs = await json<ExecutionOutputsResponse>(`${path}/outputs`);
    const [figure] = outputs.assets ?? [];
    expect(figure?.title).toBe("peo_dp25_n4-teacher-md-and-training.png");
    const bytes = await request(`${path}/assets/${figure?.id}/content`);
    expect((await bytes.arrayBuffer()).byteLength).toBe(figure?.size);
    const states = getExperimentsByProject("state-examples").flatMap((exp) =>
      getRunsByExperiment(exp.id),
    );
    expect(states.map(shown).sort()).toEqual(["queued", "running"]);
    // Each example reads as its moment: 6852861's e01 started 10:54:53 UTC and the
    // moment is 11:50 UTC, so it began about 55 m ago, never in the future.
    const running = states.find((run) => shown(run) === "running");
    const startedAt = Date.parse(running?.executions?.[0]?.startedAt ?? "");
    const ago = (Date.now() - startedAt) / 60_000;
    expect(ago).toBeGreaterThan(54);
    expect(ago).toBeLessThan(57);
  });

  it("serves the teacher MD densities at 250, 363 and 473 K only (573 K never ran)", () => {
    const teacher = getExperimentsByProject(DISTIL_PROJECT.id)
      .flatMap((exp) => getRunsByExperiment(exp.id))
      .filter((run) => run.parameters?.kind === "teacher-md");
    const keys = new Set(
      teacher.flatMap((run) =>
        (run.executions ?? []).flatMap((execution) =>
          (getFile(`/${run.path}/executions/${execution.id}/metrics.mlp.jsonl`)?.content ?? "")
            .split("\n")
            .filter(Boolean)
            .map((line) => (JSON.parse(line) as { k: string }).k),
        ),
      ),
    );
    expect([...keys].sort()).toEqual(["rho/T250", "rho/T363a", "rho/T363b", "rho/T473"]);
  });
});
