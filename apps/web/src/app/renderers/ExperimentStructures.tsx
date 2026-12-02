import { Button, makeStyles, mergeClasses, shorthands, tokens } from "@fluentui/react-components";
import { useQueries, useQuery } from "@tanstack/react-query";
import { type JSX, Suspense, useMemo, useState } from "react";
import { EmptyState, InventoryCanvas, OverviewSurface } from "@/app/components/entity";
import { workbenchLayout } from "@/app/layout/workbenchLayoutStyles";
import { runLabel } from "@/app/runs/runTitle";
import {
  artifactBytesQueryOptions,
  artifactContentQueryOptions,
  executionOutputsQueryOptions,
} from "@/app/state/entityQueries";
import type { RunSummary } from "@/app/types";
import { FailureMessage } from "@/components/FailureMessage";
import { useContributionGeneration } from "@/lib/contribution-runtime";
import { filePreviewPayload, filePreviewPluginRegistry } from "@/lib/file-preview-plugins";

const useLayoutStyles = makeStyles({
  overviewSurface: {
    display: "flex",
    minHeight: "0",
    flexDirection: "column",
    overflow: "hidden",
  },
  inventoryCanvas: {
    minHeight: "0",
    flex: "1",
    gap: "0",
    "& > :not(:last-child)": {
      marginBlockEnd: "0",
    },
  },
  emptyFrame: workbenchLayout.panelInset,
  grid: {
    display: "grid",
    height: "100%",
    minHeight: "0",
    gridTemplateColumns: "minmax(220px,28%) 1fr",
  },
  ul: {
    minHeight: "0",
    overflow: "auto",
    borderRightStyle: "solid",
    borderRightWidth: "1px",
    ...shorthands.borderColor(tokens.colorNeutralStroke2),
    padding: tokens.spacingHorizontalS,
  },
  column: {
    display: "flex",
    width: "100%",
    flexDirection: "column",
    alignItems: "flex-start",
    borderRadius: tokens.borderRadiusNone,
    paddingInline: tokens.spacingHorizontalS,
    paddingBlock: tokens.spacingVerticalSNudge,
    textAlign: "left",
  },
  text: {
    backgroundColor: tokens.colorBrandBackground2,
    color: tokens.colorBrandForeground2,
  },
  experimentStructuresText: {
    color: tokens.colorNeutralForeground2,
    "&:hover": {
      backgroundColor: tokens.colorNeutralBackground1Hover,
      color: tokens.colorNeutralForeground1,
    },
  },
  identifier: {
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
    fontFamily: tokens.fontFamilyMonospace,
    fontSize: tokens.fontSizeBase200,
    lineHeight: tokens.lineHeightBase200,
  },
  caption: {
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
    fontSize: tokens.fontSizeBase200,
    lineHeight: tokens.lineHeightBase200,
    color: tokens.colorNeutralForeground2,
  },
  scrollArea: {
    minHeight: "0",
    overflow: "hidden",
  },
  experimentStructuresCaption2: {
    padding: tokens.spacingHorizontalL,
    fontSize: tokens.fontSizeBase200,
    lineHeight: tokens.lineHeightBase200,
    color: tokens.colorNeutralForeground2,
  },
});

const readError = (error: unknown): string | null => {
  if (!error) return null;
  return error instanceof Error ? error.message : "Preview unavailable";
};

interface ListedAsset {
  key: string;
  runName: string;
  runId: string;
  executionId: string;
  label: string;
  artifactId: string;
}

const latestExecutionId = (run: RunSummary): string | null =>
  run.executionHistory.at(-1)?.executionId ?? null;

/**
 * Every asset the latest attempt of each run registered. The host does not
 * choose a format: a file-preview plugin claims the file, or the row has no preview.
 */
export const ExperimentStructures = ({ runs }: { runs: readonly RunSummary[] }): JSX.Element => {
  const layoutStyles = useLayoutStyles();

  const generation = useContributionGeneration();
  const attempts = useMemo(
    () =>
      runs.flatMap((run) => {
        const executionId = latestExecutionId(run);
        return executionId ? [{ run, executionId }] : [];
      }),
    [runs],
  );
  const outputs = useQueries({
    queries: attempts.map(({ run, executionId }) =>
      executionOutputsQueryOptions(run.projectId, run.experimentId, run.id, executionId),
    ),
  });
  const listed = useMemo(() => {
    const rows: ListedAsset[] = [];
    attempts.forEach(({ run, executionId }, index) => {
      const body = outputs[index]?.data;
      if (!body) return;
      for (const asset of body.assets ?? []) {
        rows.push({
          key: `${run.id}:${asset.id}`,
          runName: runLabel(run),
          runId: run.id,
          executionId,
          label: asset.title,
          artifactId: asset.id,
        });
      }
    });
    rows.sort(
      (left, right) =>
        left.runName.localeCompare(right.runName) || left.label.localeCompare(right.label),
    );
    return rows;
  }, [attempts, outputs]);
  const [picked, setPicked] = useState<string | null>(null);
  const active = listed.find((row) => row.key === picked) ?? listed[0] ?? null;
  const run = active ? runs.find((item) => item.id === active.runId) : null;
  const plugin = useMemo(() => {
    void generation;
    if (!active) return null;
    return filePreviewPluginRegistry.getPluginForFile(active.label, active.label);
  }, [generation, active]);
  const payload =
    plugin && active
      ? filePreviewPayload(plugin, { name: active.label, path: active.label })
      : "text";
  const wantsBytes = Boolean(plugin && payload === "bytes");
  const projectId = run?.projectId ?? "";
  const experimentId = run?.experimentId ?? "";
  const runId = active?.runId ?? "";
  const executionId = active?.executionId ?? "";
  const artifactId = active?.artifactId ?? "";
  const artifactText = useQuery({
    // `whole` is the plugin's request. The log cap splits a structure mid-record.
    ...artifactContentQueryOptions(
      projectId,
      experimentId,
      runId,
      executionId,
      artifactId,
      plugin?.whole === true,
    ),
    enabled: Boolean(run && active && plugin && !wantsBytes),
  });
  const artifactBytes = useQuery({
    ...artifactBytesQueryOptions(projectId, experimentId, runId, executionId, artifactId),
    enabled: Boolean(run && active && wantsBytes),
  });
  const content = artifactText.data ?? null;
  const bytes = artifactBytes.data ?? null;
  const previewError = readError(wantsBytes ? artifactBytes.error : artifactText.error);
  const loading = attempts.length > 0 && outputs.some((query) => query.isPending);
  const Preview = plugin?.Component;
  const ready = wantsBytes ? bytes !== null : content !== null;

  return (
    <OverviewSurface surfaceClassName={layoutStyles.overviewSurface}>
      <InventoryCanvas fill className={layoutStyles.inventoryCanvas}>
        {listed.length === 0 ? (
          <div className={layoutStyles.emptyFrame}>
            <EmptyState title={loading ? "Loading assets…" : "No assets yet"} />
          </div>
        ) : (
          <div className={layoutStyles.grid}>
            <ul className={layoutStyles.ul}>
              {listed.map((row) => (
                <li key={row.key}>
                  <Button
                    appearance="transparent"
                    type="button"
                    onClick={() => setPicked(row.key)}
                    className={mergeClasses(
                      layoutStyles.column,
                      row.key === active?.key
                        ? layoutStyles.text
                        : layoutStyles.experimentStructuresText,
                    )}
                  >
                    <span className={layoutStyles.identifier}>{row.label}</span>
                    <span className={layoutStyles.caption}>{row.runName}</span>
                  </Button>
                </li>
              ))}
            </ul>
            <div className={layoutStyles.scrollArea}>
              {previewError ? (
                <FailureMessage title="Could not preview the structure">
                  {previewError}
                </FailureMessage>
              ) : Preview && ready && active ? (
                <Suspense
                  fallback={<p className={layoutStyles.experimentStructuresCaption2}>Loading…</p>}
                >
                  <Preview
                    key={active.key}
                    content={content ?? ""}
                    bytes={wantsBytes ? (bytes ?? undefined) : undefined}
                    name={active.label}
                    path={active.label}
                    folderId=""
                    assetId={active.artifactId}
                  />
                </Suspense>
              ) : (
                <p className={layoutStyles.experimentStructuresCaption2}>
                  {plugin ? "Loading…" : "No preview plugin claims this asset."}
                </p>
              )}
            </div>
          </div>
        )}
      </InventoryCanvas>
    </OverviewSurface>
  );
};
