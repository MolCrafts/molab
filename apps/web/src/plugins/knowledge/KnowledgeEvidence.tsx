import { Button, Tooltip } from "@fluentui/react-components";
import { DismissRegular } from "@fluentui/react-icons";
/** Evidence stays beside the claim; bytes and plots use the existing asset/run hosts. */
import type { RunAttempt } from "@molcrafts/molab-plugin";
import { RunViewHostProvider } from "@molcrafts/molab-plugin";
import { ErrorBar } from "@molcrafts/ui/react-error";
import { useQuery } from "@tanstack/react-query";
import { useCallback, useMemo, useState } from "react";
import type { EntityCard } from "@/api/generated/models/EntityCard";
import { AssetContent } from "@/app/assets/AssetContent";
import { latestExecution, RunDetails } from "@/app/assets/AssetSections";
import { kindOfAsset } from "@/app/assets/assetKinds";
import { useScopeRuns } from "@/app/dashboard/useScopeRuns";
import { usePreview } from "@/app/preview/PreviewContext";
import { useRunViewHost, useRunViews } from "@/app/renderers/run/useRunViews";
import type { WorkspaceRunRow } from "@/app/runs/types";
import { mapAssets } from "@/app/state/api";
import { assetDetailQueryOptions } from "@/app/state/entityQueries";
import { normalizeStatus } from "@/app/status/vocabulary";
import type { RendererSnapshot } from "@/app/types";
import { formatBytes } from "@/lib/format-bytes";
import { knowledgeEvidenceSource } from "./knowledge-evidence";
import { useResearchStyles } from "./researchStyles";

function EvidencePlots({ run, executionId }: { run: WorkspaceRunRow; executionId: string }) {
  const mapStyles = useResearchStyles();

  const preview = usePreview();
  const base = useMemo(
    (): RunAttempt => ({
      projectId: run.projectId,
      experimentId: run.experimentId,
      runId: run.id,
      executionId,
      status: run.executions.find((item) => item.executionId === executionId)?.status ?? "pending",
      isLatest: latestExecution(run)?.executionId === executionId,
      isRunResult:
        [...run.executions].reverse().find((item) => normalizeStatus(item.status) === "succeeded")
          ?.executionId === executionId,
      dir: null,
    }),
    [run, executionId],
  );
  const views = useRunViews(base, run.path);
  const attempt = useMemo(() => ({ ...base, dir: views.dir }), [base, views.dir]);
  const openFile = useCallback(
    (path: string) => {
      if (views.dir)
        preview.open({
          kind: "file",
          filePath: views.rootFiles.has(path) ? path : `${views.dir}/${path}`,
          fileKind: "text",
        });
    },
    [views.dir, preview, views.rootFiles],
  );
  const host = useRunViewHost(attempt, openFile, views.rootFiles);
  const plot = views.tabs.find((tab) => tab.contribution.id === "molplot");
  const Component = plot?.contribution.Component;
  return views.error ? (
    <ErrorBar sentence="Could not read the attempt files." detail={views.error} />
  ) : views.loading ? (
    <p className={mapStyles.muted}>Loading attempt files…</p>
  ) : Component && plot && host ? (
    <div className={mapStyles.evidencePlot}>
      <RunViewHostProvider value={host}>
        <Component attempt={attempt} files={plot.files} />
      </RunViewHostProvider>
    </div>
  ) : (
    <p className={mapStyles.muted}>This attempt has no files supported by MolPlot.</p>
  );
}

export function KnowledgeEvidence({
  card,
  projectId,
  snapshot,
  onClose,
}: {
  card: EntityCard;
  projectId: string;
  snapshot: RendererSnapshot;
  onClose: () => void;
}) {
  const mapStyles = useResearchStyles();

  const preview = usePreview();
  const [plots, setPlots] = useState(false);
  const detail = useQuery({
    ...assetDetailQueryOptions(card.id),
    enabled: card.kind === "asset" && !card.missing,
  });
  const asset = useMemo(
    () =>
      detail.data
        ? mapAssets([detail.data], projectId)[0]
        : snapshot.assets.find((item) => item.id === card.id),
    [detail.data, projectId, snapshot.assets, card.id],
  );
  const needsRun = !card.missing && (card.kind === "run" || asset?.origin?.kind === "execution");
  const inventory = useScopeRuns({}, needsRun);
  const source = useMemo(
    () => knowledgeEvidenceSource(card, asset, snapshot, inventory.rows),
    [card, asset, snapshot, inventory.rows],
  );
  const run = source.kind === "ready" || source.kind === "missing-attempt" ? source.run : null;
  const executionId = source.kind === "ready" ? source.executionId : null;
  const openRun = () => {
    if (!run) return;
    const scope = {
      projectId: run.projectId,
      experimentId: run.experimentId,
      runId: run.id,
      workspaceKey: run.workspaceKey,
    };
    preview.open(
      executionId ? { kind: "attempt", ...scope, executionId } : { kind: "run", ...scope },
    );
  };
  return (
    <section className={mapStyles.evidence} aria-label="Evidence preview">
      <div className={mapStyles.row}>
        <h3 className={mapStyles.eyebrow}>Evidence · {card.kind}</h3>
        <span className={mapStyles.grow} />
        <Tooltip content="Close evidence" relationship="label">
          <Button
            type="button"
            appearance="subtle"
            aria-label="Close evidence"
            onClick={onClose}
            icon={<DismissRegular />}
          />
        </Tooltip>
      </div>
      <strong>{card.title}</strong>
      {card.ref && <p className={mapStyles.path}>{card.ref}</p>}
      {card.missing ? <p className={mapStyles.amber}>The referenced source is missing.</p> : null}
      {detail.error && (
        <ErrorBar
          sentence="Could not read the source."
          detail={detail.error instanceof Error ? detail.error.message : "Could not read source"}
        />
      )}
      {card.kind === "asset" && detail.isFetching && !asset && (
        <p className={mapStyles.muted}>Loading source…</p>
      )}
      {asset && card.kind === "asset" && (
        <>
          <div className={mapStyles.kv}>
            <span>Recorded</span>
            <span>{asset.updatedAt}</span>
          </div>
          <div className={mapStyles.kv}>
            <span>Format / size</span>
            <span>
              {asset.mediaType || kindOfAsset(asset)} ·{" "}
              {asset.sizeBytes === null ? "unknown size" : formatBytes(asset.sizeBytes)}
            </span>
          </div>
          {asset.origin?.uri && (
            <p className={mapStyles.path}>
              {asset.origin.kind === "external"
                ? `Linked · ${asset.origin.drift}`
                : "Imported from"}{" "}
              {asset.origin.uri}
            </p>
          )}
          <div className={mapStyles.evidenceContent}>
            <AssetContent asset={asset} kind={kindOfAsset(asset)} mode="thumb" />
          </div>
          {snapshot.assets.some((item) => item.id === asset.id) && (
            <Button
              type="button"
              appearance="transparent"
              onClick={() => preview.open({ kind: "asset", assetId: asset.id })}
            >
              Open asset tab ↗
            </Button>
          )}
        </>
      )}
      {needsRun && inventory.query.isPending && (
        <p className={mapStyles.muted}>Loading producing run…</p>
      )}
      {inventory.query.error && (
        <ErrorBar
          sentence="Could not load the producing run."
          detail={
            inventory.query.error instanceof Error
              ? inventory.query.error.message
              : "The run inventory is unavailable."
          }
        />
      )}
      {source.kind === "ready" && run && (
        <>
          <Button type="button" appearance="transparent" onClick={openRun}>
            Open {run.title || run.name} · {executionId ?? "not started"} ↗
          </Button>
          <RunDetails run={run} executionId={executionId} task={asset?.origin?.task} />
          {executionId && (
            <Button type="button" aria-expanded={plots} onClick={() => setPlots((value) => !value)}>
              {plots ? "Hide MolPlot" : "Preview MolPlot"}
            </Button>
          )}
          {plots && executionId && <EvidencePlots run={run} executionId={executionId} />}
        </>
      )}
      {needsRun &&
        !inventory.query.isPending &&
        !inventory.query.error &&
        source.kind !== "none" &&
        source.kind !== "ready" && (
          <p className={mapStyles.amber} role="status">
            {source.message}
            {source.kind === "missing-run" && inventory.truncated
              ? " (Inventory limit reached.)"
              : ""}
          </p>
        )}
      {card.kind !== "asset" && card.kind !== "run" && card.detail && <p>{card.detail}</p>}
    </section>
  );
}
