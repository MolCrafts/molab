import { makeStyles, tokens } from "@fluentui/react-components";
import { AddRegular, FullScreenMaximizeRegular, SubtractRegular } from "@fluentui/react-icons";
import type { JSX } from "react";
import { ui } from "@/lib/ui-tokens";
import { BarGroup, IconAction, Muted } from "./view";

const useStyles = makeStyles({
  level: {
    minWidth: ui.prose.number,
    textAlign: "center",
    fontVariantNumeric: "tabular-nums",
    color: tokens.colorNeutralForeground1,
  },
});

/** What a canvas lets its toolbar do. */
export interface ZoomControls {
  zoomPercent: number;
  zoomIn: () => void;
  zoomOut: () => void;
  fit: () => void;
}

/** Zoom out · level · zoom in · fit, for the toolbar over a canvas. */
export const ZoomTools = ({ tools }: { tools: ZoomControls | null }): JSX.Element | null => {
  const styles = useStyles();
  if (!tools) return null;
  return (
    <BarGroup>
      <IconAction label="Zoom out" icon={SubtractRegular} onClick={tools.zoomOut} />
      <Muted className={styles.level}>{tools.zoomPercent}%</Muted>
      <IconAction label="Zoom in" icon={AddRegular} onClick={tools.zoomIn} />
      <IconAction label="Fit to view" icon={FullScreenMaximizeRegular} onClick={tools.fit} />
    </BarGroup>
  );
};
