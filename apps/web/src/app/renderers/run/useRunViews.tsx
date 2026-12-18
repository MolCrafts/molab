/**
 * The run page's plugin views (L14): every registered run view whose `files`
 * the page's attempt has (or that has no `files`), in tab order, with its
 * count badge; and the host services each view reaches through the
 * `@molcrafts/molab-plugin` hooks.
 */

import type {
  AttemptFile,
  AttemptRead,
  RunAttempt,
  RunViewContribution,
  RunViewHost,
} from "@molcrafts/molab-plugin";
import { RunViewHostProvider } from "@molcrafts/molab-plugin";
import { useQueries, useQuery } from "@tanstack/react-query";
import { type ReactNode, useMemo } from "react";
import { workspaceApi } from "@/api";
import {
  fileKeys,
  metricsRefetchInterval,
  runFilesQueryOptions,
  runFileTextQueryOptions,
} from "@/app/state/entityQueries";
import type { ExecutionRecordSummary, RunSummary } from "@/app/types";
import { listRunViewContributions, useContributionGeneration } from "@/lib/contribution-runtime";
import { flattenFileNodes, matchesMatcher } from "@/lib/file-type-discovery";
import { usePluginPreferencesGeneration } from "@/lib/plugin-preferences";
import { runResultExecution } from "./runStory";

export interface RunViewTab {
  contribution: RunViewContribution;
  files: readonly AttemptFile[];
  count: number | null;
}

/** Views that apply to *files*: no matcher, or at least one matching file. */
export const applicableRunViews = (
  contributions: readonly RunViewContribution[],
  files: readonly AttemptFile[],
  includeEmpty?: string,
): { contribution: RunViewContribution; files: AttemptFile[] }[] =>
  contributions.flatMap((contribution) => {
    if (!contribution.files) return [{ contribution, files: [] }];
    const matcher = contribution.files;
    const matched = files.filter((file) => matchesMatcher(matcher, file));
    return matched.length > 0 || contribution.id === includeEmpty
      ? [{ contribution, files: matched }]
      : [];
  });

export const useRunViews = (
  attempt: RunAttempt | null,
  runPath: string | undefined,
  includeEmpty?: string,
): {
  rootFiles: ReadonlySet<string>;
  tabs: RunViewTab[];
  dir: string | null;
  loading: boolean;
  error: string | null;
  refetch: () => void;
} => {
  const prefs = usePluginPreferencesGeneration();
  const generation = useContributionGeneration();
  const listing = useQuery({
    ...runFilesQueryOptions(
      attempt?.projectId ?? "",
      attempt?.experimentId ?? "",
      attempt?.runId ?? "",
      attempt?.executionId ?? "",
    ),
    enabled: Boolean(attempt),
    // A live attempt grows files (a metrics file appears mid-run): its views follow.
    refetchInterval: metricsRefetchInterval(attempt?.status),
    refetchIntervalInBackground: false,
  });
  const root = useQuery({
    queryKey: fileKeys.children(runPath ?? ""),
    queryFn: () => workspaceApi.getWorkspaceTree({ path: runPath, maxDepth: 1 }),
    enabled: Boolean(attempt && runPath),
  });
  const rootFiles = useMemo(
    () => new Set(root.data?.children?.filter((f) => f.type === "file").map((f) => f.path)),
    [root.data],
  );
  const applicable = useMemo(() => {
    void prefs;
    void generation;
    const files = listing.data ? flattenFileNodes(listing.data.nodes) : [];
    const shared = (root.data?.children ?? [])
      .filter((f) => rootFiles.has(f.path))
      .map((f) => ({ name: f.name, size: f.size, relPath: f.path, type: "file" as const }));
    return applicableRunViews(listRunViewContributions(), [...files, ...shared], includeEmpty);
  }, [listing.data, root.data, rootFiles, prefs, generation, includeEmpty]);
  const counts = useQueries({
    queries: applicable.map(({ contribution, files }) => ({
      queryKey: [
        "run-view-count",
        contribution.id,
        attempt?.runId,
        attempt?.executionId,
        files.length,
      ],
      queryFn: async () =>
        attempt && contribution.count ? ((await contribution.count(attempt, files)) ?? null) : null,
      enabled: Boolean(attempt && contribution.count),
      staleTime: 30_000,
    })),
  });
  const tabs = applicable.map((view, index) => ({
    ...view,
    count: (counts[index]?.data as number | null | undefined) ?? null,
  }));
  return {
    tabs,
    rootFiles,
    dir: listing.data?.runDir ?? null,
    loading: (listing.isFetching && listing.isPending) || (root.isFetching && root.isPending),
    error: listing.error
      ? listing.error instanceof Error
        ? listing.error.message
        : String(listing.error)
      : (root.error?.message ?? null),
    refetch: () => {
      void listing.refetch();
      void root.refetch();
    },
  };
};

const read = <T,>(query: {
  data: T | undefined;
  isPending: boolean;
  isFetching: boolean;
  error: unknown;
  refetch: () => unknown;
}): AttemptRead<T> => ({
  data: query.data,
  loading: query.isPending && query.isFetching,
  error: query.error
    ? query.error instanceof Error
      ? query.error.message
      : String(query.error)
    : null,
  refetch: () => void query.refetch(),
});

/** The services a run view reaches; hooks inside are stable functions. */
export const useRunViewHost = (
  attempt: RunAttempt | null,
  openFile: RunViewHost["openFile"],
  rootFiles: ReadonlySet<string>,
): RunViewHost | null =>
  useMemo(() => {
    if (!attempt) return null;
    const { projectId, experimentId, runId, executionId } = attempt;
    const useAttemptText = (path: string | null): AttemptRead<string> => {
      return read(
        useQuery({
          ...runFileTextQueryOptions(
            projectId,
            experimentId,
            runId,
            executionId,
            path ?? "",
            Boolean(path && rootFiles.has(path)),
          ),
          enabled: Boolean(path),
        }),
      );
    };
    return { useAttemptText, openFile };
  }, [attempt, openFile, rootFiles]);

/**
 * Puts a run view's host around `children`: what plugin panels read an
 * attempt's files through (MolVis in Files, a molplot figure in Metrics).
 */
export const AttemptViewHost = ({
  run,
  attempt,
  dir,
  onOpenFile,
  children,
}: {
  run: RunSummary;
  attempt: ExecutionRecordSummary;
  dir: string | null;
  onOpenFile: (path: string) => void;
  children: (attempt: RunAttempt) => ReactNode;
}): ReactNode => {
  const history = run.executionHistory;
  const runAttempt = useMemo(
    (): RunAttempt => ({
      projectId: run.projectId,
      experimentId: run.experimentId,
      runId: run.id,
      executionId: attempt.executionId,
      status: attempt.status,
      isLatest: history.at(-1)?.executionId === attempt.executionId,
      isRunResult: runResultExecution(history)?.execution.executionId === attempt.executionId,
      dir,
    }),
    [run, attempt, history, dir],
  );
  const host = useRunViewHost(runAttempt, onOpenFile, NO_ROOT_FILES);
  if (!host) return null;
  return <RunViewHostProvider value={host}>{children(runAttempt)}</RunViewHostProvider>;
};
const NO_ROOT_FILES: ReadonlySet<string> = new Set();
