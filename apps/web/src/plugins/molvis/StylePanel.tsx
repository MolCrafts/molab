/**
 * MolVis settings: Representation, View, Playback. Only what molvis-stage
 * carries out; the model list is the stage's own presets.
 */
import { PaneSection } from "@/app/components/entity/view";
import { PickField, SwitchField } from "@/components/run/SettingFields";
import {
  colourByOptions,
  formatSpeed,
  type MolvisStyle,
  PLAYBACK_SPEEDS,
  PROJECTION_OPTIONS,
} from "./sceneStyle";
import type { SceneInfo } from "./TrajectoryViewer";

const SPEEDS = PLAYBACK_SPEEDS.map((speed) => ({
  value: String(speed),
  label: formatSpeed(speed),
}));

export const StylePanel = ({
  style,
  info,
  onChange,
}: {
  style: MolvisStyle;
  info: SceneInfo | null;
  /** A `setState`: each change merges into the latest style. */
  onChange: (update: (previous: MolvisStyle) => MolvisStyle) => void;
}): JSX.Element => {
  const set = (change: Partial<MolvisStyle>): void =>
    onChange((previous) => ({ ...previous, ...change }));
  const models = info?.representations ?? [];
  const colours = colourByOptions(info?.columns ?? []);
  const colourBy = colours.some((option) => option.value === style.colourBy)
    ? style.colourBy
    : "element";
  return (
    <>
      <PaneSection title="Representation">
        <PickField
          label="Model"
          value={style.model}
          options={models.map(({ id, name }) => ({ value: id, label: name }))}
          disabled={models.length === 0}
          onChange={(model) => set({ model })}
        />
        <PickField
          label="Color by"
          value={colourBy}
          options={colours}
          disabled={colours.length < 2}
          onChange={(value) => set({ colourBy: value })}
        />
        <SwitchField label="Bonds" checked={style.bonds} onChange={(bonds) => set({ bonds })} />
      </PaneSection>
      <PaneSection title="View">
        <PickField
          label="Projection"
          value={style.projection}
          options={PROJECTION_OPTIONS}
          onChange={(projection) => set({ projection })}
        />
        <SwitchField label="Cell" checked={style.cell} onChange={(cell) => set({ cell })} />
        <SwitchField label="Axes" checked={style.axes} onChange={(axes) => set({ axes })} />
      </PaneSection>
      <PaneSection title="Playback">
        <PickField
          label="Speed"
          value={String(style.speed)}
          options={SPEEDS}
          onChange={(speed) => set({ speed: Number(speed) })}
        />
        <SwitchField label="Loop" checked={style.loop} onChange={(loop) => set({ loop })} />
      </PaneSection>
    </>
  );
};
