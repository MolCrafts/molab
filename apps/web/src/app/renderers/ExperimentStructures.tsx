import { Button, makeStyles, mergeClasses, shorthands, tokens } from "@fluentui/react-components";
import { ChevronDownRegular, ChevronRightRegular, InfoRegular } from "@fluentui/react-icons";
import { ErrorBar } from "@molcrafts/ui/react-error";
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
import { useContributionGeneration } from "@/lib/contribution-runtime";
import { filePreviewPayload, filePreviewPluginRegistry } from "@/lib/file-preview-plugins";
import { buildRunLabel } from "@/lib/format";
import { formatBytes } from "@/lib/format-bytes";
import { ui } from "@/lib/ui-tokens";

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
    gridTemplateColumns: `minmax(${ui.measure.narrow},${ui.ratio.quarter}) 1fr`,
  },
  ul: {
    minHeight: "0",
    overflow: "auto",
    borderRightStyle: "solid",
    borderRightWidth: ui.marker.hairline,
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
    fontWeight: tokens.fontWeightRegular,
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
  runHead: {
    justifyContent: "flex-start",
    gap: tokens.spacingHorizontalS,
    width: "100%",
    minWidth: "0",
    paddingInline: tokens.spacingHorizontalXS,
    fontWeight: tokens.fontWeightSemibold,
    textAlign: "start",
    whiteSpace: "nowrap",
  },
  runName: {
    minWidth: "0",
    overflow: "hidden",
    textOverflow: "ellipsis",
    fontSize: tokens.fontSizeBase200,
  },
  assets: {
    listStyle: "none",
    margin: "0",
    marginBlockEnd: tokens.spacingVerticalS,
    paddingInlineStart: tokens.spacingHorizontalXL,
  },
  assetName: {
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
    fontSize: tokens.fontSizeBase300,
    lineHeight: tokens.lineHeightBase300,
  },
  landing: {
    display: "flex",
    flexDirection: "column",
    alignItems: "center",
    justifyContent: "center",
    gap: tokens.spacingVerticalS,
    height: "100%",
    paddingInline: tokens.spacingHorizontalXXL,
    textAlign: "center",
  },
  landingIcon: { width: ui.glyph.large, height: ui.glyph.large },
  landingTitle: { fontSize: tokens.fontSizeBase300, fontWeight: tokens.fontWeightSemibold },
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
  runJob: string;
  runId: string;
  executionId: string;
  label: string;
  artifactId: string;
  /** "extxyz · 35.1 MB", "PNG · 344 KB". */
  detail: string;
  /** The title under its run: without the run's system prefix and the extension the detail names. */
  shortLabel: string;
}

/** "peo_dp5_n4-T250-frames.extxyz" under a peo_dp5_n4 run reads "T250-frames". */
export const assetShortTitle = (title: string, system: string | null): string => {
  const bare = title.replace(/\.[A-Za-z0-9]{1,8}$/, "");
  const short = system && bare.startsWith(`${system}-`) ? bare.slice(system.length + 1) : bare;
  return short || title;
};

const latestExecutionId = (run: RunSummary): string | null =>
  run.executionHistory.at(-1)?.executionId ?? null;

const IMAGE = /^(png|jpe?g|gif|svg|webp|pdf)$/;

/** The asset's format and size: its extension (an image's in capitals) and its bytes. */
const assetDetail = (
  title: string,
  file: string | null | undefined,
  size: number | null | undefined,
): string => {
  const name = file || title;
  const dot = name.lastIndexOf(".");
  const ext = dot > 0 ? name.slice(dot + 1).toLowerCase() : "";
  const format = IMAGE.test(ext) ? ext.toUpperCase() : ext;
  return [format, typeof size === "number" ? formatBytes(size) : ""].filter(Boolean).join(" · ");
};

/**
 * Every asset the latest attempt of each run registered, grouped by run. The
 * count is the experiment's Assets tab count.
 */
export const useExperimentAssets = (
  runs: readonly RunSummary[],
): { listed: ListedAsset[]; loading: boolean; runCount: number } => {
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
      const { label, jobId } = buildRunLabel(run.parameters, runLabel(run));
      for (const asset of body.assets ?? []) {
        rows.push({
          key: `${run.id}:${asset.id}`,
          runName: label,
          runJob: jobId,
          runId: run.id,
          executionId,
          label: asset.title,
          artifactId: asset.id,
          detail: assetDetail(asset.title, asset.file, asset.size),
          shortLabel: assetShortTitle(
            asset.title,
            typeof run.parameters?.system === "string" ? run.parameters.system : null,
          ),
        });
      }
    });
    rows.sort(
      (left, right) =>
        left.runName.localeCompare(right.runName, undefined, { numeric: true }) ||
        left.label.localeCompare(right.label, undefined, { numeric: true }),
    );
    return rows;
  }, [attempts, outputs]);
  const loading = attempts.length > 0 && outputs.some((query) => query.isPending);
  return { listed, loading, runCount: new Set(listed.map((row) => row.runId)).size };
};

/**
 * Experiment · Assets: the assets grouped by run on the left, the preview on
 * the right. Nothing opens on landing (a trajectory can be large); a click
 * asks. The host does not choose a format: a file-preview plugin claims it.
 */
export const ExperimentStructures = ({ runs }: { runs: readonly RunSummary[] }): JSX.Element => {
  const layoutStyles = useLayoutStyles();
  const generation = useContributionGeneration();
  const { listed, loading, runCount } = useExperimentAssets(runs);
  const [picked, setPicked] = useState<string | null>(null);
  const [folded, setFolded] = useState<ReadonlySet<string>>(new Set());
  const active = listed.find((row) => row.key === picked) ?? null;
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
  const Preview = plugin?.Component;
  const byRun = useMemo(() => {
    const groups = new Map<string, ListedAsset[]>();
    for (const row of listed) groups.set(row.runId, [...(groups.get(row.runId) ?? []), row]);
    return [...groups.values()];
  }, [listed]);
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
              {byRun.map((rows) => {
                const head = rows[0] as ListedAsset;
                const open = !folded.has(head.runId);
                return (
                  <li key={head.runId}>
                    <Button
                      appearance="transparent"
                      size="small"
                      aria-expanded={open}
                      icon={open ? <ChevronDownRegular /> : <ChevronRightRegular />}
                      className={layoutStyles.runHead}
                      onClick={() =>
                        setFolded((current) => {
                          const next = new Set(current);
                          if (open) next.add(head.runId);
                          else next.delete(head.runId);
                          return next;
                        })
                      }
                    >
                      <span className={layoutStyles.runName}>{head.runName}</span>
                      {head.runJob ? (
                        <span className={layoutStyles.identifier}>{head.runJob}</span>
                      ) : null}
                    </Button>
                    {open ? (
                      <ul className={layoutStyles.assets}>
                        {rows.map((row) => (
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
                              <span className={layoutStyles.assetName}>{row.shortLabel}</span>
                              <span className={layoutStyles.caption}>{row.detail}</span>
                            </Button>
                          </li>
                        ))}
                      </ul>
                    ) : null}
                  </li>
                );
              })}
            </ul>
            <div className={layoutStyles.scrollArea}>
              {!active ? (
                <div className={layoutStyles.landing}>
                  <InfoRegular aria-hidden className={layoutStyles.landingIcon} />
                  <span className={layoutStyles.landingTitle}>Pick an asset to preview it</span>
                  <span className={layoutStyles.caption}>
                    {listed.length} {listed.length === 1 ? "asset" : "assets"} from {runCount}{" "}
                    {runCount === 1 ? "run" : "runs"}. Large trajectories open only when you ask.
                  </span>
                </div>
              ) : previewError ? (
                <ErrorBar sentence="Could not preview the structure." detail={previewError} />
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
