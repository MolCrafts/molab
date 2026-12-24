/**
 * Drive a mounted molvis-stage app from the run view's style.
 *
 * The run view draws its own chrome (files, style, frame player), so the stage
 * mounts with none of its own: no info / FPS / view / mode panels, no status
 * line, no player. Every call here goes through the stage's public surface.
 */

import type { Molvis } from "@molcrafts/molvis-stage";
import type { MolvisCore } from "./loadMolvisCore";
import type { MolvisStyle } from "./sceneStyle";

/** The stage's chrome stays off: the run view owns every control on screen. */
export const SCENE_CONFIG = { showUI: false } as const;

/** The pipeline entry the run view's Colour by adds. */
export const COLOUR_BY_ENTRY = "molab-colour-by";

type ColumnFrame = { has(name: string): boolean; get(name: string): { keys(): string[] } };

/** The atom columns of the loaded frame (empty before a load). */
export const atomColumns = (app: Molvis): string[] => {
  const frame = app.frame as unknown as ColumnFrame | null;
  if (!frame?.has("atoms")) return [];
  return [...frame.get("atoms").keys()];
};

/**
 * Representation, bonds, cell and colour in one pipeline pass. A preset's
 * bonds stay as the preset draws them; Bonds off hides them in every preset.
 */
export const applyPipelineStyle = async (
  app: Molvis,
  core: Pick<MolvisCore, "findRepresentation" | "ColorByPropertyModifier">,
  style: Pick<MolvisStyle, "model" | "bonds" | "cell" | "colourBy">,
): Promise<void> => {
  const preset = core.findRepresentation(
    style.model as Parameters<typeof core.findRepresentation>[0],
  );
  app.styleManager.setRepresentation(style.bonds ? preset : { ...preset, showBonds: false });
  app.styleManager.setShowBox(style.cell);
  app.modifierPipeline.removeEntry(COLOUR_BY_ENTRY);
  if (style.colourBy !== "element" && atomColumns(app).includes(style.colourBy)) {
    const colour = new core.ColorByPropertyModifier(COLOUR_BY_ENTRY);
    colour.columnName = style.colourBy;
    colour.categorical = true;
    app.modifierPipeline.addModifier(colour);
  }
  if (app.frame) await app.applyPipeline({ fullRebuild: true });
};

/** Atoms in the frame shown. */
export const atomCount = (app: Molvis): number => {
  const frame = app.frame as unknown as { get(name: string): { nRows: number } } | null;
  return frame && atomColumns(app).length > 0 ? frame.get("atoms").nRows : 0;
};

type AxisHelper = NonNullable<Molvis["world"]["axisHelper"]>;
const parkedAxes = new WeakMap<Molvis, AxisHelper>();

/**
 * Show or hide the corner axis helper. The stage builds it once at mount and
 * renders whatever `world.axisHelper` holds, so hiding parks it and showing
 * puts it back (restore before `destroy`, which disposes it).
 */
export const applyAxes = (app: Molvis, show: boolean): void => {
  const { world } = app;
  if (!show && world.axisHelper) {
    parkedAxes.set(app, world.axisHelper);
    world.axisHelper = undefined;
  } else if (show && !world.axisHelper) {
    world.axisHelper = parkedAxes.get(app);
    parkedAxes.delete(app);
  }
  world.renderOnce();
};

/** Paint the canvas the page ground (`#RRGGBB`). */
export const applyGround = (app: Molvis, ground: string | null): void => {
  if (ground) app.setBackgroundColor(ground);
};

/** What the view's toolbar does to the scene. */
export interface SceneActions {
  /** Fit the structure to the view again. */
  resetView: () => void;
  /** Click atoms to measure distances and angles; off clears what was measured. */
  setMeasuring: (on: boolean) => void;
  /** The view as a PNG data URL. */
  picture: () => Promise<string>;
}

export const sceneActions = (
  app: Molvis,
  core: Pick<MolvisCore, "fitCameraView">,
): SceneActions => ({
  resetView: () => void core.fitCameraView(app),
  setMeasuring: (on) => {
    if (!on) app.measurements.clear();
    app.setMode(on ? "measure" : "view");
  },
  picture: () => app.screenshot({ format: "png" }),
});
