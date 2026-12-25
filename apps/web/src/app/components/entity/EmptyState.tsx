import {
  Body1Strong,
  Caption1,
  makeStyles,
  mergeClasses,
  Subtitle2,
  tokens,
} from "@fluentui/react-components";
import type { ReactNode } from "react";
import { ui } from "@/lib/ui-tokens";

export type EmptyStateDensity = "default" | "compact" | "inline";
export interface EmptyStateProps {
  title: string;
  action?: ReactNode;
  icon?: ReactNode;
  density?: EmptyStateDensity;
  className?: string;
}
const useStyles = makeStyles({
  empty: {
    display: "flex",
    flexDirection: "column",
    alignItems: "flex-start",
    textAlign: "start",
    gap: tokens.spacingVerticalS,
    maxWidth: ui.prose.detail,
  },
  compact: { gap: tokens.spacingVerticalXS },
  inline: { gap: tokens.spacingVerticalXXS },
});
export function EmptyState({
  title,
  action,
  icon,
  density = "default",
  className,
}: EmptyStateProps) {
  const styles = useStyles();
  return (
    <div
      className={mergeClasses(styles.empty, density !== "default" && styles[density], className)}
    >
      {icon}
      {density === "default" ? (
        <Subtitle2 as="h2">{title}</Subtitle2>
      ) : density === "inline" ? (
        <Caption1>{title}</Caption1>
      ) : (
        <Body1Strong as="h3">{title}</Body1Strong>
      )}
      {action}
    </div>
  );
}
