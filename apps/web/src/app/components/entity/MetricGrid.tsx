import { makeStyles, tokens, typographyStyles } from "@fluentui/react-components";
import type { ReactNode } from "react";
import { workbenchLayout } from "@/app/layout/workbenchLayoutStyles";
import { ui } from "@/lib/ui-tokens";

const useStyles = makeStyles({
  page: { ...workbenchLayout.entityTab, overflowWrap: "anywhere" },
  toolbar: {
    display: "flex",
    flexWrap: "wrap",
    alignItems: "center",
    columnGap: tokens.spacingHorizontalM,
    rowGap: tokens.spacingVerticalS,
    minWidth: 0,
  },
  grid: {
    display: "grid",
    // Keep empty tracks so a summary, a partial row and a full row align.
    gridTemplateColumns: `repeat(auto-fill, minmax(min(100%, ${ui.measure.tile}), 1fr))`,
    columnGap: tokens.spacingHorizontalXXL,
    rowGap: tokens.spacingVerticalXL,
    alignItems: "start",
    minWidth: 0,
  },
  panel: {
    minWidth: 0,
    display: "grid",
    gridTemplateColumns: "minmax(0,1fr)",
    gap: tokens.spacingVerticalS,
  },
  title: { ...typographyStyles.body1Strong, margin: 0 },
});

type Content = { children: ReactNode };

export function MetricsTemplate({
  children,
  toolbar,
  header,
}: Content & { toolbar?: ReactNode; header?: ReactNode }) {
  const styles = useStyles();
  return (
    <div className={styles.page}>
      {header}
      {toolbar && (
        <div role="toolbar" aria-label="Metrics view" className={styles.toolbar}>
          {toolbar}
        </div>
      )}
      {children}
    </div>
  );
}

export function MetricGrid({ children }: Content) {
  return <div className={useStyles().grid}>{children}</div>;
}

export function MetricPanel({
  title,
  children,
  caption,
}: Content & { title: string; caption?: ReactNode }) {
  const styles = useStyles();
  return (
    <section className={styles.panel} aria-label={title}>
      <h3 className={styles.title}>
        {title}
        {caption && <> {caption}</>}
      </h3>
      {children}
    </section>
  );
}
