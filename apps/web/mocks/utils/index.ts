/**
 * Utility functions for mock data manipulation
 */

import type { ExperimentResponse } from "../../src/api/generated/models/ExperimentResponse";
import type { ProjectResponse } from "../../src/api/generated/models/ProjectResponse";
import type { MockRun } from "../db/types";
import {
    setProject,
    setExperiment,
    setRun,
    writeFile as dbWriteFile,
    getFile as dbGetFile,
    deleteFile as dbDeleteFile,
    setRunStatus as dbSetRunStatus,
    resetDatabase,
} from "../db";

/**
 * Seed workspace with custom data
 *
 * @example
 * ```ts
 * seedWorkspace({
 *   projects: [
 *     { id: 'test-1', name: 'Test Project', ... },
 *   ],
 * });
 * ```
 */
export function seedWorkspace(config: {
    projects?: Partial<ProjectResponse>[];
    experiments?: Partial<ExperimentResponse>[];
    runs?: Partial<MockRun>[];
}): void {
    // Reset to clean state
    resetDatabase();

    // Add custom projects
    if (config.projects) {
        config.projects.forEach((p) => {
            const project: ProjectResponse = {
                id: p.id || `project-${Date.now()}`,
                projectId: p.projectId || p.id || `project-${Date.now()}`,
                name: p.name || "Test Project",
                description: p.description || "",
                owner: p.owner || "molab",
                tags: p.tags || [],
                config: p.config || {},
                created: p.created || new Date().toISOString(),
                experimentCount: p.experimentCount ?? 0,
                ref: `molab:project/${p.id || "project"}`,
            };
            setProject(project);
        });
    }

    // Add custom experiments
    if (config.experiments) {
        config.experiments.forEach((e) => {
            const experiment: ExperimentResponse = {
                id: e.id || `exp-${Date.now()}`,
                experimentId: e.experimentId || e.id || `exp-${Date.now()}`,
                projectId: e.projectId || "",
                name: e.name || "Test Experiment",
                description: e.description || "",
                workflow: e.workflow || "workflow.yml",
                workflowKind: e.workflowKind || "document",
                gitCommit: e.gitCommit || null,
                parameterSpace: e.parameterSpace || {},
                defaultInputs: e.defaultInputs || [],
                runCount: e.runCount ?? 0,
                runs: e.runs || [],
                created: e.created || new Date().toISOString(),
                ref: `molab:experiment/${e.id || "exp"}`,
            };
            setExperiment(experiment);
        });
    }

    // Add custom runs
    if (config.runs) {
        config.runs.forEach((r) => {
            const run: MockRun = {
                id: r.id || `run-${Date.now()}`,
                runId: r.runId || r.id || `run-${Date.now()}`,
                projectId: r.projectId || "",
                experimentId: r.experimentId || "",
                status: r.status || "pending",
                finished: r.finished || null,
                parameters: r.parameters || {},
                created: r.created || new Date().toISOString(),
                workflow: r.workflow || null,
                executorInfo: r.executorInfo || {},
                workingDir: r.workingDir || null,
                logsDir: r.logsDir || null,
                assetRefs: r.assetRefs || null,
                context: r.context || null,
            };
            setRun(run);
        });
    }
}

/**
 * Write a file to the mock filesystem
 */
export function writeFile(path: string, content: string): void {
    dbWriteFile(path, content);
}

/**
 * Read a file from the mock filesystem
 */
export function readFile(path: string): string | undefined {
    const file = dbGetFile(path);
    return file?.content;
}

/**
 * Delete a file from the mock filesystem
 */
export function deleteFile(path: string): boolean {
    return dbDeleteFile(path);
}

/**
 * Update run status
 */
export function setRunStatus(id: string, status: string): void {
    dbSetRunStatus(id, status);
}

/**
 * Add a project to the database
 */
export function addProject(data: Partial<ProjectResponse>): ProjectResponse {
    const project: ProjectResponse = {
        id: data.id || data.name?.toLowerCase().replace(/\s+/g, "-") || `project-${Date.now()}`,
        projectId: data.projectId || data.id || `project-${Date.now()}`,
        name: data.name || "New Project",
        description: data.description || "",
        owner: data.owner || "molab",
        tags: data.tags || [],
        config: data.config || {},
        created: data.created || new Date().toISOString(),
        experimentCount: data.experimentCount ?? 0,
        ref: data.ref || `molab:project/${data.id || "project"}`,
    };
    setProject(project);
    return project;
}

/**
 * Add an experiment to the database
 */
export function addExperiment(data: Partial<ExperimentResponse>): ExperimentResponse {
    const experiment: ExperimentResponse = {
        id: data.id || `exp-${Date.now()}`,
        experimentId: data.experimentId || data.id || `exp-${Date.now()}`,
        projectId: data.projectId || "",
        name: data.name || "New Experiment",
        description: data.description || "",
        workflow: data.workflow || "workflow.yml",
        workflowKind: data.workflowKind || "document",
        gitCommit: data.gitCommit || null,
        parameterSpace: data.parameterSpace || {},
        defaultInputs: data.defaultInputs || [],
        runCount: data.runCount ?? 0,
        runs: data.runs || [],
        created: data.created || new Date().toISOString(),
        ref: data.ref || `molab:experiment/${data.id || "exp"}`,
    };
    setExperiment(experiment);
    return experiment;
}

/**
 * Add a run to the database
 */
export function addRun(data: Partial<MockRun>): MockRun {
    const run: MockRun = {
        id: data.id || `run-${Date.now()}`,
        runId: data.runId || data.id || `run-${Date.now()}`,
        projectId: data.projectId || "",
        experimentId: data.experimentId || "",
        status: data.status || "pending",
        finished: data.finished || null,
        parameters: data.parameters || {},
        created: data.created || new Date().toISOString(),
        workflow: data.workflow || null,
        executorInfo: data.executorInfo || {},
        workingDir: data.workingDir || null,
        logsDir: data.logsDir || null,
        assetRefs: data.assetRefs || null,
        context: data.context || null,
    };
    setRun(run);
    return run;
}
