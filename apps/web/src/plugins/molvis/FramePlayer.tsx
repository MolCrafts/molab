/**
 * The player under a trajectory: previous, play, next, a scrubber and the
 * frame readout. Shown only when there is more than one frame; the stage's own
 * player stays off.
 */
import { Caption1, makeStyles, Slider, tokens } from "@fluentui/react-components";
import { NextRegular, PauseRegular, PlayRegular, PreviousRegular } from "@fluentui/react-icons";
import type { Molvis } from "@molcrafts/molvis-stage";
import { useEffect, useState } from "react";
import { BarGroup, IconAction } from "@/app/components/entity/view";
import { ui } from "@/lib/ui-tokens";
import { frameIntervalMs, playedFrame, stepFrame } from "./sceneStyle";

const useStyles = makeStyles({
  row: {
    display: "flex",
    flexShrink: 0,
    alignItems: "center",
    columnGap: tokens.spacingHorizontalS,
    minHeight: ui.row.spacious,
    paddingInline: tokens.spacingHorizontalXXL,
    borderTop: `${tokens.strokeWidthThin} solid ${tokens.colorNeutralStroke2}`,
  },
  frame: { flexGrow: 1, minWidth: 0 },
  readout: { flexShrink: 0, fontVariantNumeric: "tabular-nums" },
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

export const FramePlayer = ({
  app,
  speed,
  loop,
}: {
  app: Molvis;
  speed: number;
  loop: boolean;
}): JSX.Element | null => {
  const styles = useStyles();
  const { index, length } = useFrames(app);
  const [playing, setPlaying] = useState(false);

  useEffect(() => {
    if (!playing) return;
    const timer = setInterval(() => {
      const { index: at, length: total } = readFrames(app);
      const next = playedFrame(at, total, loop);
      if (next === null) setPlaying(false);
      else void app.seekFrame(next);
    }, frameIntervalMs(speed));
    return () => clearInterval(timer);
  }, [app, playing, speed, loop]);

  if (length <= 1) return null;
  const step = (by: number): void => {
    setPlaying(false);
    void app.seekFrame(stepFrame(index, length, by));
  };
  const toggle = (): void => {
    // Play on the last frame starts over; without this a finished player would not move.
    if (!playing && index >= length - 1) void app.seekFrame(0);
    setPlaying(!playing);
  };

  return (
    <div className={styles.row}>
      <BarGroup>
        <IconAction label="Previous frame" icon={PreviousRegular} onClick={() => step(-1)} />
        <IconAction
          label={playing ? "Pause" : "Play"}
          icon={playing ? PauseRegular : PlayRegular}
          onClick={toggle}
        />
        <IconAction label="Next frame" icon={NextRegular} onClick={() => step(1)} />
      </BarGroup>
      <Slider
        size="small"
        className={styles.frame}
        min={0}
        max={length - 1}
        input={{ step: 1 }}
        value={index}
        onChange={(_, { value }) => void app.seekFrame(value)}
        aria-label="Frame"
      />
      <Caption1 className={styles.readout}>
        {index + 1} / {length}
      </Caption1>
    </div>
  );
};
