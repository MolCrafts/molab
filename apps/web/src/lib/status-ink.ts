import { type Theme, tokens } from "@fluentui/react-components";
import { dark, light } from "./brand.ts";

export type StatusInkKey =
  | "running"
  | "queued"
  | "interrupted"
  | "failed"
  | "stopped"
  | "cancelled"
  | "succeeded"
  | "none"
  | "problem";

// Canvas and DOM glyphs share the same resolved Fluent theme colours.
function statusInk(
  theme: Pick<Theme, Extract<keyof Theme, `color${string}`>>,
): Record<StatusInkKey, string> {
  return {
    running: theme.colorBrandForeground1,
    queued: theme.colorNeutralForeground3,
    interrupted: theme.colorStatusWarningForeground1,
    failed: theme.colorStatusDangerForeground1,
    stopped: theme.colorNeutralForeground2,
    cancelled: theme.colorNeutralForeground3,
    succeeded: theme.colorStatusSuccessForeground1,
    none: theme.colorNeutralForeground4,
    problem: theme.colorNeutralForeground3,
  };
}

export const STATUS_INK = { light: statusInk(light), dark: statusInk(dark) };

export const statusTokens = statusInk(tokens);
