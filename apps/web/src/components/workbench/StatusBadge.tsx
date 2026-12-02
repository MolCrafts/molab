import { Badge, makeStyles, Tooltip } from "@fluentui/react-components";
import { statusSpec, toneColor } from "@/app/status/vocabulary";

const useStyles = makeStyles({ badge: { whiteSpace: "nowrap", flexShrink: 0 } });

export interface StatusBadgeProps {
  status: string | null | undefined;
}
export function StatusBadge({ status }: StatusBadgeProps) {
  const styles = useStyles();
  const { word, glyph: Icon, tone, badgeColor } = statusSpec(status);
  return (
    <Badge
      className={styles.badge}
      aria-label={word}
      color={badgeColor}
      appearance="ghost"
      icon={<Icon color={toneColor(tone)} />}
    >
      {word}
    </Badge>
  );
}

export function StatusIcon({ status }: StatusBadgeProps) {
  const { word, glyph: Icon, tone } = statusSpec(status);
  return (
    <Tooltip content={word} relationship="label">
      <Icon role="img" aria-label={word} color={toneColor(tone)} />
    </Tooltip>
  );
}
