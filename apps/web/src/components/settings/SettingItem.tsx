import { makeStyles, mergeClasses, Subtitle1, Text, tokens } from "@fluentui/react-components";
import type { ReactNode } from "react";
import { ui } from "@/lib/ui-tokens";

const useStyles = makeStyles({
  item: {
    display: "grid",
    gap: tokens.spacingVerticalS,
    paddingBlock: tokens.spacingVerticalL,
    borderBottom: `${ui.marker.hairline} solid ${tokens.colorNeutralStroke2}`,
    overflowWrap: "anywhere",
  },
  row: { display: "flex", flexWrap: "wrap", alignItems: "center", gap: tokens.spacingHorizontalS },
  header: { display: "grid", gap: tokens.spacingVerticalXS },
});
export interface SettingItemProps {
  id?: string;
  title: ReactNode;
  category?: string;
  tag?: ReactNode;
  description?: ReactNode;
  children?: ReactNode;
  className?: string;
}
export function SettingItem({
  id,
  title,
  category,
  tag,
  description,
  children,
  className,
}: SettingItemProps) {
  const styles = useStyles();
  return (
    <section id={id} data-setting={id} className={mergeClasses(styles.item, className)}>
      <h3 className={styles.row}>
        <Text weight="semibold">
          {category && `${category} › `}
          {title}
        </Text>
        {tag}
      </h3>
      {description && <div>{description}</div>}
      {children}
    </section>
  );
}
export function SettingsPageHeader({
  title,
  description,
}: {
  title: string;
  description?: ReactNode;
}) {
  const styles = useStyles();
  return (
    <header className={styles.header}>
      <Subtitle1 as="h1">{title}</Subtitle1>
      {description && <Text>{description}</Text>}
    </header>
  );
}
export function SettingActions({ children }: { children: ReactNode }) {
  return <div className={useStyles().row}>{children}</div>;
}
