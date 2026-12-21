/**
 * The 36px frame player under a trajectory (L14 MolVis): step, play / pause,
 * a scrubber and the frame readout. Shown only when there is more than one
 * frame; the stage's own player stays off.
 */
import {
  Button,
  makeStyles,
  Slider,
  shorthands,
  Tooltip,
  tokens,
} from "@fluentui/react-components";
import { NextRegular, PauseRegular, PlayRegular } from "@fluentui/react-icons";
import type { Molvis } from "@molcrafts/molvis-stage";
import { useEffect, useState } from "react";
import { ui } from "@/lib/ui-tokens";
import { frameIntervalMs, nextFrame } from "./sceneStyle";

const useLayoutStyles = makeStyles({
  row: {
    display: "flex",
    height: ui.row.medium,
    flex: "none",
    alignItems: "center",
    gap: tokens.spacingHorizontalM,
    borderTopStyle: "solid",
    borderTopWidth: ui.marker.hairline,
    ...shorthands.borderColor(tokens.colorNeutralStroke2),
    paddingInline: tokens.spacingHorizontalL,
  },
  icon: {
    width: ui.glyph.small,
    height: ui.glyph.small,
  },
  framePlayerRow: {
    display: "inline-flex",
    width: ui.row.compact,
    height: ui.row.compact,
    flex: "none",
    alignItems: "center",
    justifyContent: "center",
    borderRadius: tokens.borderRadiusMedium,
    backgroundColor: tokens.colorBrandBackground,
    color: tokens.colorNeutralForegroundOnBrand,
    "&:hover": {
      backgroundColor: tokens.colorBrandBackgroundHover,
    },
  },
  frame: {
    minWidth: "0",
    flex: "1",
  },
  identifier: {
    flex: "none",
    fontFamily: tokens.fontFamilyMonospace,
    fontSize: tokens.fontSizeBase200,
    lineHeight: tokens.lineHeightBase200,
    fontVariantNumeric: "tabular-nums",
    color: tokens.colorNeutralForeground2,
  },
});

interface FrameState {
  index: number;
  length: number;
}

const readFrames = (app: Molvis): FrameState => ({
  index: app.system.trajectory.currentIndex,
  length: app.system.trajectory.indexedLength,
});

const useFrames = (app: Molvis): FrameState => {
  const [frames, setFrames] = useState<FrameState>(() => readFrames(app));
  useEffect(() => {
    const sync = (): void => setFrames(readFrames(app));
    const off = [
      app.events.on("frame-change", sync),
      app.events.on("length-changed", sync),
      app.events.on("trajectory-change", sync),
    ];
    sync();
    return () => {
      for (const unsubscribe of off) unsubscribe();
    };
  }, [app]);
  return frames;
};

export const FramePlayer = ({ app, speed }: { app: Molvis; speed: number }): JSX.Element | null => {
  const layoutStyles = useLayoutStyles();

  const { index, length } = useFrames(app);
  const [playing, setPlaying] = useState(false);

  useEffect(() => {
    if (!playing) return;
    const timer = setInterval(() => {
      const { index: at, length: total } = readFrames(app);
      void app.seekFrame(nextFrame(at, total));
    }, frameIntervalMs(speed));
    return () => clearInterval(timer);
  }, [app, playing, speed]);

  if (length <= 1) return null;
  const step = (): void => {
    setPlaying(false);
    void app.seekFrame(nextFrame(index, length));
  };

  return (
    <div className={layoutStyles.row}>
      <Tooltip content={"Next frame"} relationship="label">
        <Button
          appearance="subtle"
          aria-label={"Next frame"}
          onClick={step}
          icon={<NextRegular aria-hidden className={layoutStyles.icon} />}
        />
      </Tooltip>
      <Button
        appearance="transparent"
        type="button"
        aria-label={playing ? "Pause" : "Play"}
        title={playing ? "Pause" : "Play"}
        onClick={() => setPlaying((value) => !value)}
        className={layoutStyles.framePlayerRow}
      >
        {playing ? (
          <PauseRegular aria-hidden className={layoutStyles.icon} />
        ) : (
          <PlayRegular aria-hidden className={layoutStyles.icon} />
        )}
      </Button>
      <Slider
        className={layoutStyles.frame}
        min={0}
        max={length - 1}
        input={{ step: 1 }}
        value={index}
        onChange={(_, { value }) => void app.seekFrame(value)}
        aria-label="Frame"
      />
      <span className={layoutStyles.identifier}>
        {index + 1} / {length}
      </span>
    </div>
  );
};
