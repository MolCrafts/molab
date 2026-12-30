import { makeStyles, shorthands, tokens } from "@fluentui/react-components";
import { ErrorBar } from "@molcrafts/ui/react-error";
import { useEffect, useRef, useState } from "react";
import { mountPath } from "@/lib/mount";
import { ui } from "@/lib/ui-tokens";
import type { FilePreviewContentProps } from "@/plugins/types";
import { loadMolvisCore } from "./loadMolvisCore";
import { SCENE_CONFIG } from "./sceneControls";
import { useSceneGround } from "./sceneGround";

const useLayoutStyles = makeStyles({
  row: {
    display: "flex",
    height: ui.measure.panel,
    width: "100%",
    alignItems: "center",
    justifyContent: "center",
    paddingInline: tokens.spacingHorizontalL,
    textAlign: "center",
    fontSize: tokens.fontSizeBase200,
    lineHeight: tokens.lineHeightBase200,
    color: tokens.colorNeutralForeground2,
  },
  scrollArea: {
    position: "relative",
    height: ui.measure.panel,
    width: "100%",
    overflow: "hidden",
    borderRadius: tokens.borderRadiusMedium,
    ...shorthands.borderStyle("solid"),
    ...shorthands.borderWidth(ui.marker.hairline),
    ...shorthands.borderColor(tokens.colorNeutralStroke2),
    backgroundColor: tokens.colorNeutralBackground1,
  },
  overlay: {
    position: "absolute",
    inset: "0",
  },
  molvisDatasetPreviewOverlay: {
    position: "absolute",
    inset: "0",
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    fontSize: tokens.fontSizeBase200,
    lineHeight: tokens.lineHeightBase200,
    color: tokens.colorNeutralForeground2,
  },
  molvisDatasetPreviewOverlay2: {
    position: "absolute",
    inset: "0",
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    paddingInline: tokens.spacingHorizontalL,
    textAlign: "center",
    fontSize: tokens.fontSizeBase200,
    lineHeight: tokens.lineHeightBase200,
    color: tokens.colorStatusDangerForeground1,
  },
});

type LoadState =
  { kind: "idle" } | { kind: "loading" } | { kind: "ready" } | { kind: "error"; message: string };

interface MolvisHandle {
  setBackgroundColor: (color: string) => void;
  destroy?: () => void;
  enableFitContainer?: (enabled: boolean) => void;
  start?: () => Promise<void> | void;
}

export const MolvisDatasetPreview = ({ assetId }: FilePreviewContentProps): JSX.Element => {
  const layoutStyles = useLayoutStyles();

  const containerRef = useRef<HTMLDivElement | null>(null);
  const appRef = useRef<MolvisHandle | null>(null);
  const ground = useSceneGround();
  const groundRef = useRef(ground);
  groundRef.current = ground;
  useEffect(() => {
    appRef.current?.setBackgroundColor(ground);
  }, [ground]);
  const [state, setState] = useState<LoadState>({ kind: "idle" });

  useEffect(() => {
    if (!assetId) {
      return;
    }
    const container = containerRef.current;
    if (!container) {
      return;
    }

    let cancelled = false;
    setState({ kind: "loading" });

    const run = async (): Promise<void> => {
      try {
        const { mountMolvis, loadFileContent } = await loadMolvisCore();
        if (cancelled) return;

        const app = mountMolvis(container, SCENE_CONFIG) as unknown as MolvisHandle;
        appRef.current = app;
        app.setBackgroundColor(groundRef.current);
        if (typeof app.enableFitContainer === "function") {
          app.enableFitContainer(true);
        }
        if (typeof app.start === "function") {
          await app.start();
        }
        if (cancelled) return;

        const res = await fetch(
          `${mountPath}/api/assets/${encodeURIComponent(assetId)}/preview?format=frames`,
        );
        if (!res.ok) throw new Error(`preview failed: ${res.status}`);
        const content = await res.text();
        if (cancelled) return;

        await loadFileContent(
          app as unknown as Parameters<typeof loadFileContent>[0],
          content,
          "preview.xyz",
        );
        if (cancelled) return;

        setState({ kind: "ready" });
      } catch (reason) {
        if (cancelled) return;
        const message = reason instanceof Error ? reason.message : String(reason);
        setState({ kind: "error", message });
      }
    };

    run();

    return () => {
      cancelled = true;
      const app = appRef.current;
      appRef.current = null;
      if (app && typeof app.destroy === "function") {
        try {
          app.destroy();
        } catch {
          // best-effort cleanup
        }
      }
    };
  }, [assetId]);

  if (!assetId) {
    return (
      <div className={layoutStyles.row}>Register this file as a dataset asset to preview it.</div>
    );
  }

  return (
    <div className={layoutStyles.scrollArea}>
      <div ref={containerRef} className={layoutStyles.overlay} />
      {state.kind === "loading" && (
        <div className={layoutStyles.molvisDatasetPreviewOverlay}>Loading preview…</div>
      )}
      {state.kind === "error" && (
        <div className={layoutStyles.molvisDatasetPreviewOverlay2}>
          <ErrorBar sentence="Could not render the dataset preview." detail={state.message} />
        </div>
      )}
    </div>
  );
};
