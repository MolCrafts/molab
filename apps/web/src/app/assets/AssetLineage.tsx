import { Button, makeStyles, mergeClasses, shorthands, tokens } from "@fluentui/react-components";
import { StatusIcon } from "@/components/workbench/StatusBadge";
import { plot } from "@/lib/chart-tokens";
import { ui } from "@/lib/ui-tokens";

/**
 * Two hops of lineage (L08 v3): inputs → the producing run → this asset →
 * the runs that use it. An import puts its source where the run would be.
 * A click on a node opens its details beside the page. Phones stack the
 * chain vertically.
 */

import {
  BeakerRegular,
  DocumentArrowLeftRegular,
  type FluentIcon,
  LinkRegular,
} from "@fluentui/react-icons";

import type { JSX, ReactNode } from "react";

const useLayoutStyles = makeStyles({
  nodeFrame: {
    display: "flex",
    minHeight: ui.row.regular,
    width: "100%",
    minWidth: 0,
    alignItems: "center",
    gap: tokens.spacingHorizontalS,
    borderRadius: tokens.borderRadiusMedium,
    border: `${ui.marker.hairline} solid ${tokens.colorNeutralStroke2}`,
    backgroundColor: tokens.colorNeutralBackground1,
    paddingInline: tokens.spacingHorizontalM,
    textAlign: "left",
  },
  twoLines: { minHeight: ui.row.large },
  emphasis: { outline: `${ui.marker.hairline} solid ${tokens.colorBrandStroke1}` },
  selected: { backgroundColor: tokens.colorBrandBackground2 },
  column: {
    display: "flex",
    minWidth: "0",
    flexDirection: "column",
    alignItems: "flex-start",
  },
  label: {
    maxWidth: "100%",
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
  },
  identifier: {
    fontFamily: tokens.fontFamilyMonospace,
    fontSize: tokens.fontSizeBase200,
    lineHeight: tokens.lineHeightBase200,
  },
  detail: {
    fontSize: tokens.fontSizeBase300,
    lineHeight: tokens.lineHeightBase300,
  },
  lineageNodeDetail: {
    fontWeight: tokens.fontWeightSemibold,
  },
  caption: {
    maxWidth: "100%",
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
    fontSize: tokens.fontSizeBase200,
    lineHeight: tokens.lineHeightBase200,
    color: tokens.colorNeutralForeground2,
  },
  button: {
    "&:hover": {
      backgroundColor: tokens.colorNeutralBackground1Hover,
    },
    "&:focus-visible": {
      outlineStyle: "solid",
      outline: `${ui.marker.rule} solid var(--colorStrokeFocus2)`,
    },
  },
  row: {
    display: "flex",
    height: ui.row.regular,
    width: "100%",
    minWidth: "0",
    alignItems: "center",
    gap: tokens.spacingHorizontalS,
    borderRadius: tokens.borderRadiusMedium,
    ...shorthands.borderStyle("dashed"),
    ...shorthands.borderWidth(ui.marker.hairline),
    ...shorthands.borderColor(tokens.colorNeutralStroke2),
    paddingInline: tokens.spacingHorizontalM,
    fontSize: tokens.fontSizeBase200,
    lineHeight: tokens.lineHeightBase200,
    color: tokens.colorNeutralForeground2,
  },
  icon: {
    width: ui.glyph.small,
    height: ui.glyph.small,
    flex: "none",
  },
  emptyNodeLabel: {
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
  },
  svg: {
    flex: "none",
    color: tokens.colorNeutralForeground3,
  },
  columnColumn: {
    display: "flex",
    minWidth: "0",
    flex: "1",
    flexDirection: "column",
    justifyContent: "center",
  },
  rowsColumn: {
    display: "flex",
    flexDirection: "column",
  },
  rowRow: {
    display: "flex",
    height: ui.row.large,
    alignItems: "center",
  },
  countBadgeCaption: {
    minWidth: ui.glyph.regular,
    borderRadius: tokens.borderRadiusCircular,
    backgroundColor: tokens.colorNeutralBackground3,
    paddingInline: tokens.spacingHorizontalXS,
    textAlign: "center",
    fontSize: tokens.fontSizeBase200,
    lineHeight: tokens.lineHeightBase200,
    fontVariantNumeric: "tabular-nums",
    color: tokens.colorNeutralForeground2,
  },
  labelRow: {
    display: "flex",
    minWidth: "0",
    flex: "1",
    alignItems: "center",
    gap: tokens.spacingHorizontalS,
    fontSize: tokens.fontSizeBase200,
    lineHeight: tokens.lineHeightBase200,
    color: tokens.colorNeutralForeground2,
  },
  content: {
    width: ui.column.short,
    flex: "none",
  },
  assetLineageContent: {
    [ui.media.narrow]: {
      display: "none",
    },
  },
  assetLineageRow: {
    display: "flex",
    alignItems: "center",
    paddingBottom: tokens.spacingVerticalXS,
  },
  assetLineageRow2: {
    display: "flex",
    alignItems: "flex-start",
  },
  ol: {
    display: "flex",
    flexDirection: "column",
    gap: tokens.spacingHorizontalXS,
    [ui.media.medium]: {
      display: "none",
    },
  },
  li: {
    display: "flex",
    flexDirection: "column",
    gap: tokens.spacingHorizontalXS,
  },
  phoneStepDetail: {
    marginLeft: tokens.spacingHorizontalL,
    height: ui.glyph.tiny,
    borderLeftStyle: "solid",
    borderLeftWidth: ui.marker.hairline,
    ...shorthands.borderColor(tokens.colorNeutralStroke2),
  },
});

export interface LineageNodeSpec {
  key: string;
  label: string;
  sub?: string;
  /** A run's latest status (a status glyph), or an icon. */
  status?: string | null;
  icon?: ReactNode;
  mono?: boolean;
  /** Its details are open. */
  selected?: boolean;
  onClick?: () => void;
}

interface AssetLineageProps {
  inputs: LineageNodeSpec[];
  /** The producing run, or the import source. */
  origin: LineageNodeSpec | null;
  originTitle: string;
  self: LineageNodeSpec;
  usedBy: LineageNodeSpec[];
}

/** Row pitch and the narrowest column, in px — they place the connectors. */
const ROW = ui.lineage.row;
const MIN_HEIGHT = ui.lineage.minimum;

const LineageNode = ({
  node,
  strong = false,
}: {
  node: LineageNodeSpec;
  strong?: boolean;
}): JSX.Element => {
  const layoutStyles = useLayoutStyles();

  const body = (
    <>
      {node.status !== undefined ? <StatusIcon status={node.status} /> : node.icon}
      <span className={layoutStyles.column}>
        <span
          className={mergeClasses(
            layoutStyles.label,
            node.mono ? layoutStyles.identifier : layoutStyles.detail,
            strong && layoutStyles.lineageNodeDetail,
          )}
        >
          {node.label}
        </span>
        {node.sub ? <span className={layoutStyles.caption}>{node.sub}</span> : null}
      </span>
    </>
  );
  const frame = mergeClasses(
    layoutStyles.nodeFrame,
    node.sub && layoutStyles.twoLines,
    strong && layoutStyles.emphasis,
    node.selected && layoutStyles.selected,
  );
  return node.onClick ? (
    <Button
      appearance="transparent"
      type="button"
      onClick={node.onClick}
      aria-pressed={node.selected ?? false}
      title={node.sub ? `${node.label} · ${node.sub}` : node.label}
      className={mergeClasses(frame, layoutStyles.button)}
    >
      {body}
    </Button>
  ) : (
    <div className={frame}>{body}</div>
  );
};

const EmptyNode = ({ icon: Icon, label }: { icon: FluentIcon; label: string }): JSX.Element => {
  const layoutStyles = useLayoutStyles();
  return (
    <div className={layoutStyles.row}>
      <Icon aria-hidden className={layoutStyles.icon} />
      <span className={layoutStyles.emptyNodeLabel}>{label}</span>
    </div>
  );
};

/** Centres of `count` rows stacked in the middle of `height`. */
const rowCentres = (count: number, height: number): number[] => {
  const rows = Math.max(count, 1);
  const top = (height - rows * ROW) / 2;
  return Array.from({ length: rows }, (_, index) => top + index * ROW + ROW / 2);
};

/** Curves from each `from` y to each `to` y across one gap. */
const Connectors = ({
  from,
  to,
  height,
}: {
  from: number[];
  to: number[];
  height: number;
}): JSX.Element => {
  const layoutStyles = useLayoutStyles();

  const width = ui.lineage.connector;
  const paths = from.flatMap((y0) =>
    to.map(
      (y1) => `M0,${y0} C${width / 2},${y0} ${width / 2},${y1} ${width - ui.lineage.tip},${y1}`,
    ),
  );
  const heads = to.map(
    (y) =>
      `M${width - ui.lineage.head},${y - ui.lineage.half} L${width - 1},${y} L${width - ui.lineage.head},${y + ui.lineage.half}`,
  );
  return (
    <svg
      aria-hidden
      width={width}
      height={height}
      className={layoutStyles.svg}
      fill="none"
      stroke="currentColor"
      strokeWidth={plot.line.regular}
    >
      {[...paths, ...heads].map((d) => (
        <path key={d} d={d} />
      ))}
    </svg>
  );
};

const Column = ({ height, children }: { height: number; children: ReactNode }): JSX.Element => {
  const layoutStyles = useLayoutStyles();
  return (
    <div className={layoutStyles.columnColumn} style={{ height }}>
      {children}
    </div>
  );
};

const Rows = ({ children }: { children: ReactNode }): JSX.Element => {
  const layoutStyles = useLayoutStyles();
  return <div className={layoutStyles.rowsColumn}>{children}</div>;
};

const Row = ({ children }: { children: ReactNode }): JSX.Element => {
  const layoutStyles = useLayoutStyles();
  return <div className={layoutStyles.rowRow}>{children}</div>;
};

export const CountBadge = ({ count }: { count: number }): JSX.Element => {
  const layoutStyles = useLayoutStyles();
  return <span className={layoutStyles.countBadgeCaption}>{count}</span>;
};

const Label = ({ children, count }: { children: ReactNode; count?: number }): JSX.Element => {
  const layoutStyles = useLayoutStyles();
  return (
    <div className={layoutStyles.labelRow}>
      {children}
      {count ? <CountBadge count={count} /> : null}
    </div>
  );
};

export const AssetLineage = ({
  inputs,
  origin,
  originTitle,
  self,
  usedBy,
}: AssetLineageProps): JSX.Element => {
  const layoutStyles = useLayoutStyles();

  const height = Math.max(MIN_HEIGHT, Math.max(inputs.length, usedBy.length, 1) * ROW);
  const middle = [height / 2];
  const inputYs = rowCentres(inputs.length, height);
  const usedYs = rowCentres(usedBy.length, height);
  const gap = <div className={layoutStyles.content} />;
  const emptyInputs = <EmptyNode icon={DocumentArrowLeftRegular} label="No input assets" />;
  const emptyUsers = <EmptyNode icon={BeakerRegular} label="No run uses it yet" />;
  const originNode = origin ? (
    <LineageNode node={origin} />
  ) : (
    <EmptyNode icon={LinkRegular} label="Origin not recorded" />
  );

  return (
    <section aria-label="Lineage">
      {/* Desktop: four columns joined by curves. */}
      <div className={layoutStyles.assetLineageContent}>
        <div className={layoutStyles.assetLineageRow}>
          <Label count={inputs.length}>Inputs</Label>
          {gap}
          <Label>{originTitle}</Label>
          {gap}
          <Label>This asset</Label>
          {gap}
          <Label count={usedBy.length}>Used by</Label>
        </div>
        <div className={layoutStyles.assetLineageRow2}>
          <Column height={height}>
            <Rows>
              {inputs.length ? (
                inputs.map((node) => (
                  <Row key={node.key}>
                    <LineageNode node={node} />
                  </Row>
                ))
              ) : (
                <Row>{emptyInputs}</Row>
              )}
            </Rows>
          </Column>
          <Connectors from={inputYs} to={middle} height={height} />
          <Column height={height}>{originNode}</Column>
          <Connectors from={middle} to={middle} height={height} />
          <Column height={height}>
            <LineageNode node={self} strong />
          </Column>
          <Connectors from={middle} to={usedYs} height={height} />
          <Column height={height}>
            <Rows>
              {usedBy.length ? (
                usedBy.map((node) => (
                  <Row key={node.key}>
                    <LineageNode node={node} />
                  </Row>
                ))
              ) : (
                <Row>{emptyUsers}</Row>
              )}
            </Rows>
          </Column>
        </div>
      </div>
      {/* Phone: one vertical chain. */}
      <ol className={layoutStyles.ol}>
        <PhoneStep title="Inputs" count={inputs.length}>
          {inputs.length
            ? inputs.map((node) => <LineageNode key={node.key} node={node} />)
            : emptyInputs}
        </PhoneStep>
        <PhoneStep title={originTitle}>{originNode}</PhoneStep>
        <PhoneStep>
          <LineageNode node={self} strong />
        </PhoneStep>
        <PhoneStep title="Used by" count={usedBy.length} last>
          {usedBy.length
            ? usedBy.map((node) => <LineageNode key={node.key} node={node} />)
            : emptyUsers}
        </PhoneStep>
      </ol>
    </section>
  );
};

const PhoneStep = ({
  title,
  count,
  last = false,
  children,
}: {
  title?: string;
  count?: number;
  last?: boolean;
  children: ReactNode;
}): JSX.Element => {
  const layoutStyles = useLayoutStyles();
  return (
    <li className={layoutStyles.li}>
      {title ? <Label count={count}>{title}</Label> : null}
      <div className={layoutStyles.li}>{children}</div>
      {last ? null : <span aria-hidden className={layoutStyles.phoneStepDetail} />}
    </li>
  );
};
