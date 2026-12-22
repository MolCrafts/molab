import { Caption1, Link, makeStyles, tokens } from "@fluentui/react-components";
import type { ReactNode } from "react";
import { ui } from "@/lib/ui-tokens";

const useStyles = makeStyles({
  strip: {
    display: "grid",
    gridAutoFlow: "column",
    gridAutoColumns: "minmax(0, 1fr)",
    borderTop: `${ui.marker.hairline} solid ${tokens.colorNeutralStroke2}`,
    borderBottom: `${ui.marker.hairline} solid ${tokens.colorNeutralStroke2}`,
    "& > * + *": { borderLeft: `${ui.marker.hairline} solid ${tokens.colorNeutralStroke2}` },
    [ui.media.narrow]: {
      gridAutoFlow: "row",
      "& > * + *": {
        borderLeft: "none",
        borderTop: `${ui.marker.hairline} solid ${tokens.colorNeutralStroke2}`,
      },
    },
  },
  cell: {
    minWidth: 0,
    display: "flex",
    flexDirection: "column",
    justifyContent: "center",
    alignItems: "flex-start",
    gap: tokens.spacingVerticalXS,
    padding: `${tokens.spacingVerticalL} ${tokens.spacingHorizontalL}`,
  },
  figure: {
    fontSize: tokens.fontSizeHero700,
    lineHeight: tokens.lineHeightHero700,
    fontWeight: tokens.fontWeightSemibold,
    fontVariantNumeric: "tabular-nums",
  },
  caption: { color: tokens.colorNeutralForeground2 },
  face: { width: "100%", minWidth: 0 },
});

export function InstrumentStrip({ label, children }: { label: string; children: ReactNode }) {
  const styles = useStyles();
  return (
    <section aria-label={label} className={styles.strip}>
      {children}
    </section>
  );
}

interface InstrumentProps {
  title?: string;
  figure?: ReactNode;
  caption?: ReactNode;
  children?: ReactNode;
  onSelect?: () => void;
  selectLabel?: string;
}

export function Instrument({
  title,
  figure,
  caption,
  children,
  onSelect,
  selectLabel,
}: InstrumentProps) {
  const styles = useStyles();
  return (
    <div className={styles.cell}>
      {title && (
        <Caption1 className={styles.caption}>
          {onSelect ? (
            <Link appearance="subtle" as="button" onClick={onSelect} aria-label={selectLabel}>
              {title}
            </Link>
          ) : (
            title
          )}
        </Caption1>
      )}
      {figure !== undefined && <span className={styles.figure}>{figure}</span>}
      {caption && <Caption1 className={styles.caption}>{caption}</Caption1>}
      {children && <div className={styles.face}>{children}</div>}
    </div>
  );
}
