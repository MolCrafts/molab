import { ui } from "@/lib/ui-tokens";
// ─────────────────────────────────────────────────────────────────────────────
// The one Overview a project, an experiment and a run share. A level supplies
// content only: its lead (the verdict line), headline tiles, its own gauges
// and charts, then the three readings every level has — its children by
// status, how they are arranged, when they ran — and the details: the
// children themselves beside what needs attention and the level's definition.
// The children are experiments, runs or tasks; nothing here knows which.
// The frame is the Overview canvas: one centred column, air between sections.
// ─────────────────────────────────────────────────────────────────────────────

import {
  Button,
  makeStyles,
  mergeClasses,
  Tooltip,
  tokens,
  typographyStyles,
} from "@fluentui/react-components";
import type { JSX, ReactNode } from "react";
import { RelativeTime } from "@/components/RelativeTime";
import { StatusIcon } from "@/components/workbench/StatusBadge";
import { GaugeSection, OverviewCanvas } from "../gauges";

const useLayoutStyles = makeStyles({
  columnCompact: { display: "contents" },
  compact: {
    gap: tokens.spacingVerticalS,
    fontSize: tokens.fontSizeBase200,
    color: tokens.colorNeutralForeground2,
    "& section > div": { paddingTop: 0, marginBlockEnd: 0 },
    "& section > header": {
      borderBottom: `${ui.marker.hairline} solid ${tokens.colorNeutralStroke2}`,
      marginBottom: tokens.spacingVerticalXS,
      paddingBlock: tokens.spacingVerticalXS,
    },
    "& h2": { fontSize: tokens.fontSizeBase200, fontWeight: tokens.fontWeightSemibold },
  },
  column: {
    display: "grid",
    minWidth: "0",
    gap: tokens.spacingVerticalXXL,
  },
  tiles: {
    display: "grid",
    minWidth: "0",
    gap: tokens.spacingHorizontalS,
    gridTemplateColumns: `repeat(auto-fit, minmax(${ui.column.detail}, 1fr))`,
    margin: "0",
    padding: "0",
    listStyleType: "none",
  },
  tileItem: {
    display: "flex",
    minWidth: "0",
  },
  tile: {
    display: "flex",
    flex: "1",
    minWidth: "0",
    flexDirection: "column",
    alignItems: "stretch",
    justifyContent: "flex-start",
    gap: tokens.spacingVerticalXXS,
    borderLeftStyle: "solid",
    borderLeftWidth: tokens.strokeWidthThin,
    borderLeftColor: tokens.colorNeutralStroke2,
    paddingBlock: tokens.spacingVerticalXXS,
    paddingInline: tokens.spacingHorizontalM,
    textAlign: "left",
    fontWeight: tokens.fontWeightRegular,
  },
  tileButton: {
    height: "auto",
    minWidth: "0",
    borderRadius: tokens.borderRadiusNone,
  },
  tileLabel: {
    ...typographyStyles.caption1,
    color: tokens.colorNeutralForeground2,
  },
  tileValue: {
    display: "flex",
    minWidth: "0",
    alignItems: "center",
    gap: tokens.spacingHorizontalS,
  },
  tileFigure: {
    minWidth: "0",
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
    ...typographyStyles.subtitle1,
    fontVariantNumeric: "tabular-nums",
    color: tokens.colorNeutralForeground1,
  },
  tileUnit: {
    ...typographyStyles.body1,
    color: tokens.colorNeutralForeground2,
  },
  // A caption is a hint, not a record: a long one (a run's full parameter
  // slug) is cut where the timeline cuts its labels and told in full on hover.
  tileCaption: {
    minWidth: "0",
    maxWidth: ui.measure.small,
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
    ...typographyStyles.caption1,
    color: tokens.colorNeutralForeground2,
  },
  // However many readings a level has, they share the row: one alone is full width.
  readings: {
    display: "grid",
    minWidth: "0",
    columnGap: tokens.spacingHorizontalXXXL,
    rowGap: tokens.spacingVerticalXXXL,
    gridTemplateColumns: `repeat(auto-fit, minmax(min(100%, ${ui.measure.tile}), 1fr))`,
  },
  details: {
    display: "grid",
    minWidth: "0",
    columnGap: tokens.spacingHorizontalXXXL,
    rowGap: tokens.spacingVerticalXXXL,
    alignItems: "start",
    [ui.media.large]: {
      gridTemplateColumns: "minmax(0, 2fr) minmax(0, 1fr)",
    },
  },
  aside: {
    display: "grid",
    minWidth: "0",
    gap: tokens.spacingVerticalXXXL,
  },
  list: {
    margin: "0",
    padding: "0",
    listStyleType: "none",
    "& > li + li": {
      borderTopStyle: "solid",
      borderTopWidth: tokens.strokeWidthThin,
      borderTopColor: tokens.colorNeutralStroke2,
    },
  },
  attentionButton: {
    display: "flex",
    width: "100%",
    minWidth: "0",
    height: "auto",
    flexDirection: "column",
    alignItems: "stretch",
    justifyContent: "flex-start",
    borderRadius: tokens.borderRadiusNone,
    paddingBlock: tokens.spacingVerticalS,
    paddingInline: tokens.spacingHorizontalXS,
    textAlign: "left",
    fontWeight: tokens.fontWeightRegular,
  },
  attentionRow: {
    display: "flex",
    minWidth: "0",
    flexDirection: "column",
    paddingBlock: tokens.spacingVerticalS,
    paddingInline: tokens.spacingHorizontalXS,
  },
  attentionTitle: {
    minWidth: "0",
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
    ...typographyStyles.body1Strong,
    color: tokens.colorNeutralForeground1,
  },
  attentionReason: {
    display: "flex",
    minWidth: "0",
    alignItems: "center",
    gap: tokens.spacingHorizontalS,
    marginTop: tokens.spacingVerticalXXS,
    ...typographyStyles.body1,
    color: tokens.colorNeutralForeground2,
  },
  ellipsis: {
    minWidth: "0",
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
  },
  definition: {
    margin: "0",
    "& > div + div": {
      borderTopStyle: "solid",
      borderTopWidth: tokens.strokeWidthThin,
      borderTopColor: tokens.colorNeutralStroke2,
    },
  },
  definitionRow: {
    display: "flex",
    minHeight: ui.row.regular,
    minWidth: "0",
    alignItems: "center",
    gap: tokens.spacingHorizontalS,
    paddingBlock: tokens.spacingVerticalXS,
  },
  definitionLabel: {
    flexShrink: "0",
    ...typographyStyles.body1,
    color: tokens.colorNeutralForeground2,
  },
  definitionValue: {
    display: "flex",
    minWidth: "0",
    flexWrap: "wrap",
    alignItems: "center",
    justifyContent: "flex-end",
    gap: tokens.spacingHorizontalS,
    marginLeft: "auto",
    ...typographyStyles.body1,
    color: tokens.colorNeutralForeground1,
  },
});

/** One headline number: Status, Progress, Wall time, Last activity. */
export interface OverviewTile {
  key: string;
  label: string;
  value: ReactNode;
  /** A status key; draws its glyph before the value. */
  status?: string;
  /** Quiet word after the value: "runs", "tasks". */
  unit?: string;
  /**
   * An ISO instant the tile is about ("Last activity"). The tile then shows it
   * relative, with the absolute time in a tooltip; `value` is its text form.
   */
  instant?: string | null;
  caption?: ReactNode;
  onSelect?: () => void;
}

/** A reading of the template: a name, the one readout it exists for, and its body. */
export interface OverviewPanel {
  title: string;
  readout?: ReactNode;
  /** A control in the heading, such as a link to the view that holds the detail. */
  action?: ReactNode;
  children: ReactNode;
}

export interface OverviewAttentionItem {
  key: string;
  title: string;
  reason: ReactNode;
  /** Defaults to `failed`. */
  status?: string;
  onSelect?: () => void;
}

export interface OverviewDefinitionRow {
  key: string;
  label: string;
  value: ReactNode;
}

export interface OverviewTemplateProps {
  /** A narrow editor presents the list first, then its supporting sections. */
  compact?: boolean;
  /** Names the region: "Project overview". */
  label: string;
  /** The level's verdict line, first. */
  lead?: ReactNode;
  tiles?: readonly OverviewTile[];
  /** The level's own gauges and charts. */
  dashboard?: ReactNode;
  /** The children by status. */
  status?: Omit<OverviewPanel, "title">;
  /** How the children are arranged (by experiment, by parameter, as a graph). */
  structure?: Omit<OverviewPanel, "title">;
  /** When the children ran. */
  timeline?: Omit<OverviewPanel, "title">;
  /** Details, first column: the children themselves. Omitted when the level has none. */
  list?: OverviewPanel;
  /** What needs a person. The section is drawn only when something does. */
  attention: readonly OverviewAttentionItem[];
  /** The level's definition. A row whose value is null is left out. */
  definition: {
    readout?: ReactNode;
    rows: readonly (Omit<OverviewDefinitionRow, "value"> & { value: ReactNode | null })[];
  };
  /** Replaces everything after the lead and the tiles when nothing has run yet. */
  empty?: ReactNode;
}

const Panel = ({ title, readout, action, children }: OverviewPanel): JSX.Element => (
  <GaugeSection title={title} readout={readout} control={action}>
    {children}
  </GaugeSection>
);

const Tile = ({ tile }: { tile: OverviewTile }): JSX.Element => {
  const layoutStyles = useLayoutStyles();
  const body = (
    <>
      <span className={layoutStyles.tileLabel}>{tile.label}</span>
      <span className={layoutStyles.tileValue}>
        {tile.status ? <StatusIcon status={tile.status} /> : null}
        <span className={layoutStyles.tileFigure}>
          {tile.instant ? <RelativeTime iso={tile.instant} /> : tile.value}
        </span>
        {tile.unit ? <span className={layoutStyles.tileUnit}>{tile.unit}</span> : null}
      </span>
      {typeof tile.caption === "string" ? (
        <Tooltip content={tile.caption} relationship="description">
          <span className={layoutStyles.tileCaption}>{tile.caption}</span>
        </Tooltip>
      ) : tile.caption != null ? (
        <span className={layoutStyles.tileCaption}>{tile.caption}</span>
      ) : null}
    </>
  );
  return tile.onSelect ? (
    <Button
      appearance="subtle"
      onClick={tile.onSelect}
      className={mergeClasses(layoutStyles.tile, layoutStyles.tileButton)}
    >
      {body}
    </Button>
  ) : (
    <div className={layoutStyles.tile}>{body}</div>
  );
};

/** A row of tiles: the headline, or any other set of figures read the same way. */
export const OverviewTiles = ({
  label,
  tiles,
}: {
  label: string;
  tiles: readonly OverviewTile[];
}): JSX.Element => {
  const layoutStyles = useLayoutStyles();
  return (
    <ul aria-label={label} className={layoutStyles.tiles}>
      {tiles.map((tile) => (
        <li key={tile.key} className={layoutStyles.tileItem}>
          <Tile tile={tile} />
        </li>
      ))}
    </ul>
  );
};

const Attention = ({ items }: { items: readonly OverviewAttentionItem[] }): JSX.Element => {
  const layoutStyles = useLayoutStyles();
  return (
    <Panel
      title="Needs attention"
      readout={`${items.length} ${items.length === 1 ? "item" : "items"}`}
    >
      <ul className={layoutStyles.list}>
        {items.map((item) => {
          const row = (
            <>
              <span className={layoutStyles.attentionTitle}>{item.title}</span>
              <span className={layoutStyles.attentionReason}>
                <StatusIcon status={item.status ?? "failed"} />
                <span className={layoutStyles.ellipsis}>{item.reason}</span>
              </span>
            </>
          );
          return (
            <li key={item.key}>
              {item.onSelect ? (
                <Button
                  appearance="subtle"
                  onClick={item.onSelect}
                  className={layoutStyles.attentionButton}
                >
                  {row}
                </Button>
              ) : (
                <div className={layoutStyles.attentionRow}>{row}</div>
              )}
            </li>
          );
        })}
      </ul>
    </Panel>
  );
};

const Definition = ({
  readout,
  rows,
}: {
  readout?: ReactNode;
  rows: readonly OverviewDefinitionRow[];
}): JSX.Element => {
  const layoutStyles = useLayoutStyles();
  return (
    <Panel title="Definition" readout={readout}>
      <dl className={layoutStyles.definition}>
        {rows.map((row) => (
          <div key={row.key} className={layoutStyles.definitionRow}>
            <dt className={layoutStyles.definitionLabel}>{row.label}</dt>
            <dd className={layoutStyles.definitionValue}>{row.value}</dd>
          </div>
        ))}
      </dl>
    </Panel>
  );
};

export const OverviewTemplate = ({
  compact = false,
  label,
  lead,
  tiles = [],
  dashboard,
  status,
  structure,
  timeline,
  list,
  attention,
  definition,
  empty,
}: OverviewTemplateProps): JSX.Element => {
  const layoutStyles = useLayoutStyles();
  const readings = [
    status ? { title: "Status", ...status } : null,
    structure ? { title: "Structure", ...structure } : null,
    timeline ? { title: "Timeline", ...timeline } : null,
  ].filter((panel): panel is OverviewPanel => panel !== null);
  // A headline with nothing to say ("—") is not drawn; neither is an empty definition row.
  const shownTiles = tiles.filter((tile) => tile.instant || tile.value !== "—");
  const rows = definition.rows.filter(
    (row): row is OverviewDefinitionRow => row.value !== null && row.value !== undefined,
  );
  const aside = attention.length > 0 || rows.length > 0;
  return (
    <OverviewCanvas compact={compact}>
      <section
        aria-label={label}
        className={mergeClasses(layoutStyles.column, compact && layoutStyles.compact)}
      >
        {!compact && lead}
        {!compact && shownTiles.length > 0 ? (
          <OverviewTiles label="Headline" tiles={shownTiles} />
        ) : null}
        {!compact && empty ? (
          empty
        ) : compact ? (
          <div className={layoutStyles.columnCompact}>
            {list ? <Panel {...list} /> : null}
            {dashboard}
            {attention.length > 0 ? <Attention items={attention} /> : null}
          </div>
        ) : (
          <>
            {dashboard}
            {readings.length > 0 ? (
              <div className={layoutStyles.readings}>
                {readings.map((panel) => (
                  <Panel key={panel.title} {...panel} />
                ))}
              </div>
            ) : null}
            {list || aside ? (
              <div className={layoutStyles.details}>
                {list ? <Panel {...list} /> : null}
                {aside ? (
                  <div className={layoutStyles.aside}>
                    {attention.length > 0 ? <Attention items={attention} /> : null}
                    {rows.length > 0 ? (
                      <Definition readout={definition.readout} rows={rows} />
                    ) : null}
                  </div>
                ) : null}
              </div>
            ) : null}
          </>
        )}
      </section>
    </OverviewCanvas>
  );
};
