import { makeStyles, tokens } from "@fluentui/react-components";
/**
 * The MolVis scene of a run view: one structure or trajectory of the attempt,
 * drawn by molvis-stage on the page ground with none of the stage's own chrome,
 * and the frame player under it when there is more than one frame.
 */

import type { Molvis } from "@molcrafts/molvis-stage";
import { useEffect, useRef, useState } from "react";
import { FramePlayer } from "./FramePlayer";
import { scopedMrecSource, workspaceMrecSource } from "./host-mrec";
import { loadMolvisCore, type MolvisCore } from "./loadMolvisCore";
import {
  applyAxes,
  applyGround,
  applyPipelineStyle,
  atomColumns,
  atomCount,
  SCENE_CONFIG,
  type SceneActions,
  sceneActions,
} from "./sceneControls";
import { useSceneGround } from "./sceneGround";
import type { MolvisStyle } from "./sceneStyle";

const useLayoutStyles = makeStyles({
  column: {
    display: "flex",
    height: "100%",
    minHeight: "0",
    flexDirection: "column",
  },
  scrollArea: {
    position: "relative",
    isolation: "isolate",
    minHeight: "0",
    flex: "1",
    overflow: "hidden",
    backgroundColor: tokens.colorNeutralBackground1,
  },
  overlay: {
    position: "absolute",
    inset: "0",
  },
  trajectoryViewerOverlay: {
    position: "absolute",
    inset: "0",
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    fontSize: tokens.fontSizeBase200,
    lineHeight: tokens.lineHeightBase200,
    color: tokens.colorNeutralForeground2,
  },
});

/** What the scene draws: file text, binary trajectory bytes, or a `*.mrec` store. */
export type SceneSource =
  | { kind: "text"; name: string; content: string }
  | { kind: "bytes"; name: string; path: string; content: Uint8Array }
  | { kind: "mrec"; name: string; storeRoot: string; attemptDir: string };

/** What the loaded scene can be styled with. */
export interface SceneInfo {
  representations: readonly { id: string; name: string }[];
  columns: readonly string[];
  atoms: number;
  actions: SceneActions;
}

interface TrajectoryViewerProps {
  source: SceneSource;
  style: MolvisStyle;
  onLoaded: (info: SceneInfo) => void;
  onFailed: (message: string) => void;
}

interface Stage {
  app: Molvis;
  core: MolvisCore;
}

const message = (reason: unknown): string =>
  reason instanceof Error ? reason.message : String(reason);

const loadSource = async (core: MolvisCore, app: Molvis, source: SceneSource): Promise<void> => {
  const target = app as unknown as Parameters<MolvisCore["loadFileContent"]>[0];
  if (source.kind === "text" || source.kind === "bytes") {
    await core.loadFileContent(target, source.content, source.name);
    return;
  }
  const store = scopedMrecSource(workspaceMrecSource(source.attemptDir), source.storeRoot);
  await core.loadMrecSource(target, store, source.name);
};

export const TrajectoryViewer = ({
  source,
  style,
  onLoaded,
  onFailed,
}: TrajectoryViewerProps): JSX.Element => {
  const layoutStyles = useLayoutStyles();

  const containerRef = useRef<HTMLDivElement | null>(null);
  const [stage, setStage] = useState<Stage | null>(null);
  const ground = useSceneGround();
  const groundRef = useRef(ground);
  groundRef.current = ground;
  const callbacks = useRef({ onLoaded, onFailed });
  callbacks.current = { onLoaded, onFailed };

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    let cancelled = false;
    let mounted: Molvis | null = null;
    const lost = (): void => callbacks.current.onFailed("The 3D view lost its graphics context.");
    setStage(null);
    const run = async (): Promise<void> => {
      try {
        const core = await loadMolvisCore();
        if (cancelled) return;
        const app = core.mountMolvis(container, SCENE_CONFIG);
        mounted = app;
        app.canvas.addEventListener("webglcontextlost", lost);
        applyGround(app, groundRef.current);
        app.enableFitContainer(true);
        await app.start();
        if (cancelled) return;
        await loadSource(core, app, source);
        if (cancelled) return;
        setStage({ app, core });
        callbacks.current.onLoaded({
          representations: core.representations.map(({ id, name }) => ({ id, name })),
          columns: atomColumns(app),
          atoms: atomCount(app),
          actions: sceneActions(app, core),
        });
      } catch (reason) {
        if (!cancelled) callbacks.current.onFailed(message(reason));
      }
    };
    void run();
    return () => {
      cancelled = true;
      if (!mounted) return;
      mounted.canvas.removeEventListener("webglcontextlost", lost);
      try {
        applyAxes(mounted, true);
        mounted.destroy();
      } catch {
        // The canvas goes away with the view.
      }
    };
  }, [source]);

  useEffect(() => {
    if (stage) applyGround(stage.app, ground);
  }, [stage, ground]);

  const { model, bonds, cell, colourBy, projection, axes } = style;
  useEffect(() => {
    if (!stage) return;
    applyPipelineStyle(stage.app, stage.core, { model, bonds, cell, colourBy }).catch((reason) =>
      callbacks.current.onFailed(message(reason)),
    );
  }, [stage, model, bonds, cell, colourBy]);

  useEffect(() => {
    if (stage) stage.core.setCameraProjection(stage.app, projection);
  }, [stage, projection]);

  useEffect(() => {
    if (stage) applyAxes(stage.app, axes);
  }, [stage, axes]);

  return (
    <div className={layoutStyles.column}>
      {/* `isolate` keeps the stage's own layers (its context menu) under the molab chrome. */}
      <div className={layoutStyles.scrollArea}>
        <div ref={containerRef} className={layoutStyles.overlay} />
        {stage ? null : (
          <div role="status" className={layoutStyles.trajectoryViewerOverlay}>
            Loading {source.name}…
          </div>
        )}
      </div>
      {stage ? <FramePlayer app={stage.app} speed={style.speed} loop={style.loop} /> : null}
    </div>
  );
};
