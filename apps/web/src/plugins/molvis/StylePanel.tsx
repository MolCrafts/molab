/**
 * The MolVis style panel (L14): Representation (model, colour by, bonds),
 * View (projection, cell, axes), Playback (speed). Only what molvis-stage
 * carries out; the model list is the stage's own presets.
 */
import {
  Field,
  makeStyles,
  Radio,
  RadioGroup,
  Select,
  Slider,
  Subtitle2,
  Switch,
  tokens,
} from "@fluentui/react-components";
import { ui } from "@/lib/ui-tokens";

import {
  type ColourBy,
  colourByOptions,
  formatSpeed,
  type MolvisStyle,
  PLAYBACK_SPEEDS,
  PROJECTION_OPTIONS,
  type Projection,
  speedStep,
} from "./sceneStyle";
import type { SceneInfo } from "./TrajectoryViewer";

const useLayoutStyles = makeStyles({
  model: {
    width: "100%",
  },
  speed: {
    minWidth: "0",
    flex: "1",
  },
  identifier: {
    width: ui.row.regular,
    flex: "none",
    textAlign: "right",
    fontFamily: tokens.fontFamilyMonospace,
    fontSize: tokens.fontSizeBase200,
    lineHeight: tokens.lineHeightBase200,
    fontVariantNumeric: "tabular-nums",
  },
});

interface StylePanelProps {
  style: MolvisStyle;
  info: SceneInfo | null;
  /** A `setState`: each change merges into the latest style. */
  onChange: (update: (previous: MolvisStyle) => MolvisStyle) => void;
}

export const StylePanel = ({ style, info, onChange }: StylePanelProps): JSX.Element => {
  const layoutStyles = useLayoutStyles();

  const set = <K extends keyof MolvisStyle>(key: K, value: MolvisStyle[K]): void =>
    onChange((previous) => ({ ...previous, [key]: value }));
  const models = info?.representations ?? [];
  const colours = colourByOptions(info?.columns ?? []);
  return (
    <>
      <section>
        <Subtitle2 as="h3" block>
          Representation
        </Subtitle2>
        <Field label="Model">
          <Select
            appearance="underline"
            aria-label="Model"
            className={layoutStyles.model}
            disabled={models.length === 0}
            value={style.model}
            onChange={(event) => set("model", event.target.value)}
          >
            {models.length === 0 ? <option value={style.model}>{style.model}</option> : null}
            {models.map((model) => (
              <option key={model.id} value={model.id}>
                {model.name}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Color by">
          <Select
            appearance="underline"
            aria-label="Color by"
            className={layoutStyles.model}
            disabled={colours.length < 2}
            value={
              colours.some((option) => option.value === style.colourBy) ? style.colourBy : "element"
            }
            onChange={(event) => set("colourBy", event.target.value as ColourBy)}
          >
            {colours.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Bonds">
          <Switch
            aria-label={"Bonds"}
            checked={style.bonds}
            onChange={(_, data) => set("bonds", data.checked)}
          />
        </Field>
      </section>
      <section>
        <Subtitle2 as="h3" block>
          View
        </Subtitle2>
        <Field label="Projection">
          <RadioGroup
            layout="horizontal"
            value={style.projection}
            onChange={(_, data) => set("projection", data.value as Projection)}
          >
            {PROJECTION_OPTIONS.map((option) => (
              <Radio key={option.value} value={option.value} label={option.label} />
            ))}
          </RadioGroup>
        </Field>
        <Field label="Cell">
          <Switch
            aria-label={"Cell"}
            checked={style.cell}
            onChange={(_, data) => set("cell", data.checked)}
          />
        </Field>
        <Field label="Axes">
          <Switch
            aria-label={"Axes"}
            checked={style.axes}
            onChange={(_, data) => set("axes", data.checked)}
          />
        </Field>
      </section>
      <section>
        <Subtitle2 as="h3" block>
          Playback
        </Subtitle2>
        <Field label="Speed">
          <Slider
            className={layoutStyles.speed}
            min={0}
            max={PLAYBACK_SPEEDS.length - 1}
            step={1}
            value={speedStep(style.speed)}
            onChange={(_, { value: step }) => {
              const speed = step === undefined ? undefined : PLAYBACK_SPEEDS[step];
              if (speed !== undefined) set("speed", speed);
            }}
            aria-label="Speed"
          />
          <span className={layoutStyles.identifier}>{formatSpeed(style.speed)}</span>
        </Field>
      </section>
    </>
  );
};
