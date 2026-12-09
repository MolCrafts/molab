import {
  Badge,
  Button,
  makeStyles,
  mergeClasses,
  shorthands,
  Tooltip,
  tokens,
} from "@fluentui/react-components";

// ─────────────────────────────────────────────────────────────────────────────
// Dashboard primitives — section / chart vocabulary for entity Overviews.
// Shared by Project / Experiment / Run so hierarchy pages share one surface
// language (canvas shell + mono section headers + hairline borders). Pure
// presentation only.
// ─────────────────────────────────────────────────────────────────────────────

import { CheckmarkRegular, CopyRegular, type FluentIcon } from "@fluentui/react-icons";
import {
  Children,
  type JSX,
  type ReactNode,
  type PointerEvent as ReactPointerEvent,
  useId,
  useState,
} from "react";

import { CHART_GROUPS, type ChartGroupId, type StatusCounts } from "@/app/status/vocabulary";

import { StatusBarChart } from "./InstrumentChart";

const useLayoutStyles = makeStyles({
  bodyPadding: { paddingBlock: tokens.spacingVerticalS, paddingInline: tokens.spacingHorizontalM },
  button: {
    width: "24px",
    color: tokens.colorNeutralForeground2,
  },
  copyButtonButton: {
    color: tokens.colorStatusSuccessForeground1,
  },
  icon: {
    width: "12px",
    height: "12px",
  },
  content: {
    minWidth: "0",
  },
  dt: {
    fontSize: tokens.fontSizeBase200,
    lineHeight: tokens.lineHeightBase200,
    color: tokens.colorNeutralForeground2,
  },
  dd: {
    marginTop: "4px",
    display: "flex",
    minWidth: "0",
    alignItems: "center",
    gap: "4px",
    fontSize: tokens.fontSizeBase300,
    lineHeight: tokens.lineHeightBase300,
    color: tokens.colorNeutralForeground1,
  },
  metaFieldDd: {
    fontFamily: tokens.fontFamilyMonospace,
    fontSize: tokens.fontSizeBase200,
    lineHeight: tokens.lineHeightBase200,
  },
  label: {
    minWidth: "0",
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
  },
  column: {
    display: "flex",
    minHeight: "0",
    flex: "1",
    flexDirection: "column",
    overflow: "auto",
    backgroundColor: tokens.colorNeutralBackground1,
  },
  overviewSurfaceContent: {
    minHeight: "0",
    minWidth: "0",
    flex: "1",
  },
  dashboardCanvasContent: {
    marginInline: "auto",
    width: "100%",
    maxWidth: "none",
    "& > :not(:last-child)": {
      marginBlockEnd: tokens.spacingVerticalL,
    },
    paddingInline: tokens.spacingHorizontalL,
    paddingBlock: tokens.spacingVerticalM,
  },
  inventoryCanvasColumn: {
    display: "flex",
    height: "100%",
    minHeight: "0",
    width: "100%",
    flexDirection: "column",
    paddingInline: tokens.spacingHorizontalM,
    paddingTop: tokens.spacingVerticalS,
  },
  grid: {
    display: "grid",
    alignItems: "flex-start",
    columnGap: tokens.spacingHorizontalL,
    rowGap: tokens.spacingVerticalL,
    "@media (width >= 48rem)": {
      gridTemplateColumns: "repeat(2, minmax(0, 1fr))",
    },
    "@media (width >= 80rem)": {
      gridTemplateColumns: "repeat(3, minmax(0, 1fr))",
    },
  },
  h3: {
    marginBottom: tokens.spacingVerticalS,
    fontSize: tokens.fontSizeBase200,
    lineHeight: tokens.lineHeightBase200,
    fontWeight: tokens.fontWeightMedium,
    color: tokens.colorNeutralForeground1,
  },
  dashboardCardColumn: {
    display: "flex",
    minWidth: "0",
    flexDirection: "column",
  },
  section: {
    backgroundColor: tokens.colorStatusDangerBackground1,
  },
  header: {
    display: "flex",
    height: "1.75rem",
    alignItems: "center",
    gap: tokens.spacingHorizontalS,
    paddingInline: tokens.spacingHorizontalM,
  },
  dashboardCardHeader: {
    cursor: "grab",
    touchAction: "none",
    "&:active": {
      cursor: "grabbing",
    },
  },
  dashboardCardIcon: {
    width: "0.875rem",
    height: "0.875rem",
    flexShrink: "0",
    color: tokens.colorNeutralForeground2,
  },
  dashboardCardIcon2: {
    color: tokens.colorStatusDangerForeground1,
  },
  dashboardCardH3: {
    minWidth: "0",
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
    fontSize: tokens.fontSizeBase200,
    lineHeight: tokens.lineHeightBase200,
    fontWeight: tokens.fontWeightMedium,
    color: tokens.colorNeutralForeground1,
  },
  identifier: {
    fontFamily: tokens.fontFamilyMonospace,
    fontSize: tokens.fontSizeBase200,
    lineHeight: tokens.lineHeightBase200,
    fontVariantNumeric: "tabular-nums",
    color: tokens.colorNeutralForeground2,
  },
  caption: {
    display: "none",
    minWidth: "0",
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
    fontSize: tokens.fontSizeBase200,
    lineHeight: tokens.lineHeightBase200,
    color: tokens.colorNeutralForeground2,
    "@media (width >= 40rem)": {
      display: "inline",
    },
  },
  row: {
    marginLeft: "auto",
    display: "flex",
    flexShrink: "0",
    alignItems: "center",
    gap: "4px",
  },
  statusDistributionRow: {
    display: "flex",
    height: "6px",
    width: "100%",
    overflow: "hidden",
    borderRadius: tokens.borderRadiusMedium,
    backgroundColor: tokens.colorNeutralBackground3,
  },
  statusDistributionContent: {
    height: "100%",
    minWidth: "0.125rem",
  },
  statusDistributionContent2: {
    borderRadius: tokens.borderRadiusMedium,
    ...shorthands.borderStyle("solid"),
    ...shorthands.borderWidth("1px"),
    ...shorthands.borderColor(tokens.colorNeutralForeground1),
    backgroundColor: tokens.colorNeutralBackground1,
  },
  badge: {
    maxWidth: "160px",
    gap: "4px",
    fontWeight: tokens.fontWeightRegular,
  },
  paramChipLabel: {
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
    color: tokens.colorNeutralForeground2,
  },
  paramChipIdentifier: {
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
    fontFamily: tokens.fontFamilyMonospace,
    color: tokens.colorNeutralForeground1,
  },
});

// ── MetaField ────────────────────────────────────────────────────────────────

interface MetaFieldProps {
  label: string;
  value: ReactNode;
  /** Monospace value (ids, hashes, raw params). */
  mono?: boolean;
  className?: string;
  title?: string;
  /** Raw value copied by the always-visible copy affordance. */
  copyValue?: string;
}

interface CopyButtonProps {
  value: string;
  label?: string;
  className?: string;
}

/** Compact, reusable copy control for dense scientific data surfaces. */
export const CopyButton = ({ value, label = "value", className }: CopyButtonProps): JSX.Element => {
  const layoutStyles = useLayoutStyles();

  const [copied, setCopied] = useState(false);

  const handleCopy = async (): Promise<void> => {
    await navigator.clipboard.writeText(value);
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1400);
  };

  const Icon = copied ? CheckmarkRegular : CopyRegular;
  return (
    <Tooltip content={copied ? `${label} copied` : `Copy ${label}`} relationship="label">
      <Button
        className={mergeClasses(
          layoutStyles.button,
          copied && layoutStyles.copyButtonButton,
          className,
        )}
        onClick={(event) => {
          event.stopPropagation();
          void handleCopy();
        }}
        appearance="subtle"
        size="small"
        aria-label={copied ? `${label} copied` : `Copy ${label}`}
        icon={<Icon className={layoutStyles.icon} aria-hidden />}
      />
    </Tooltip>
  );
};

/** One labeled field on a dashboard — sentence-case label, quiet hierarchy. */
export const MetaField = ({
  label,
  value,
  mono = false,
  className,
  title,
  copyValue,
}: MetaFieldProps): JSX.Element => {
  const layoutStyles = useLayoutStyles();
  return (
    <div className={mergeClasses(layoutStyles.content, className)}>
      <dt className={layoutStyles.dt}>{label}</dt>
      <dd className={mergeClasses(layoutStyles.dd, mono && layoutStyles.metaFieldDd)} title={title}>
        <span className={layoutStyles.label}>{value}</span>
        {copyValue !== undefined && <CopyButton value={copyValue} label={label} />}
      </dd>
    </div>
  );
};

// ── OverviewSurface ──────────────────────────────────────────────────────────

interface OverviewSurfaceProps {
  children: ReactNode;
  className?: string;
  /** Extra classes on the fill surface. */
  surfaceClassName?: string;
}

/**
 * Entity work surface shell. Solid background (no instrumentation grid).
 * Inventory tabs fill height; Overview dashboards scroll with air.
 */
export const OverviewSurface = ({
  children,
  className,
  surfaceClassName,
}: OverviewSurfaceProps): JSX.Element => {
  const layoutStyles = useLayoutStyles();
  return (
    <div className={mergeClasses(layoutStyles.column, className)}>
      <div className={mergeClasses(layoutStyles.overviewSurfaceContent, surfaceClassName)}>
        {children}
      </div>
    </div>
  );
};

/**
 * Padded, max-width canvas — Overview posture and inventory tabs share this air.
 */
export const DashboardCanvas = ({
  children,
  className,
}: {
  children: ReactNode;
  className?: string;
}): JSX.Element => {
  const layoutStyles = useLayoutStyles();
  return (
    <div className={mergeClasses(layoutStyles.dashboardCanvasContent, className)}>{children}</div>
  );
};

/**
 * Inventory tab body: same padding language as Overview, wider for tables.
 * Full-height tables pass ``fill`` and put the table in a flex child.
 */
export const InventoryCanvas = ({
  children,
  className,
  fill = false,
}: {
  children: ReactNode;
  className?: string;
  /** Stretch to fill the tab (for DataTable tabs). */
  fill?: boolean;
}): JSX.Element => {
  const layoutStyles = useLayoutStyles();
  return (
    <div
      className={mergeClasses(
        fill ? layoutStyles.inventoryCanvasColumn : layoutStyles.dashboardCanvasContent,
        className,
      )}
    >
      {children}
    </div>
  );
};

/** Instrument row on an Overview. Empty slots are dropped, so a quiet scope does not draw a hollow gauge. */
export const OverviewInstruments = ({ children }: { children: ReactNode }): JSX.Element | null => {
  const layoutStyles = useLayoutStyles();

  const items = Children.toArray(children);
  if (items.length === 0) return null;
  return <div className={layoutStyles.grid}>{items}</div>;
};

/** The inventory that follows the instruments. */
export const OverviewList = ({
  title,
  children,
}: {
  title: string;
  children: ReactNode;
}): JSX.Element => {
  const layoutStyles = useLayoutStyles();
  return (
    <section className={layoutStyles.content}>
      <h3 className={layoutStyles.h3}>{title}</h3>
      {children}
    </section>
  );
};

// ── DashboardCard ────────────────────────────────────────────────────────────

interface DashboardCardProps {
  title?: ReactNode;
  /** Quiet secondary line under the title — prefer short counts, not prose. */
  description?: ReactNode;
  /** Right-aligned header slot — a count, a control, a link. */
  action?: ReactNode;
  children: ReactNode;
  className?: string;
  bodyClassName?: string;
  /** Soft destructive surface for error banners. */
  variant?: "default" | "destructive";
  /** Optional section glyph (Run overview style). */
  icon?: FluentIcon;
  /** Optional count badge in the section header. */
  count?: number;
  /** Copy payload for the header copy control. */
  copyText?: string;
  copyLabel?: string;
  /** Drag the header. Buttons in the action slot do not start a drag. */
  onHeaderPointerDown?: (event: ReactPointerEvent<HTMLElement>) => void;
}

/**
 * Quiet section on a full-bleed work surface.
 * Toolbar-height label row — no accent gradients, no card chrome.
 */
export const DashboardCard = ({
  title,
  description,
  action,
  children,
  className,
  bodyClassName,
  variant = "default",
  icon: Icon,
  count,
  copyText,
  copyLabel,
  onHeaderPointerDown,
}: DashboardCardProps): JSX.Element => {
  const layoutStyles = useLayoutStyles();

  const headingId = useId();
  const hasHeader =
    title != null || action != null || count !== undefined || copyText !== undefined;

  return (
    <section
      aria-labelledby={title != null ? headingId : undefined}
      aria-label={typeof title === "string" ? title : undefined}
      className={mergeClasses(
        layoutStyles.dashboardCardColumn,
        variant === "destructive" && layoutStyles.section,
        className,
      )}
    >
      {hasHeader && (
        <header
          className={mergeClasses(
            layoutStyles.header,
            onHeaderPointerDown && layoutStyles.dashboardCardHeader,
          )}
          onPointerDown={onHeaderPointerDown}
        >
          {Icon != null && (
            <Icon
              className={mergeClasses(
                layoutStyles.dashboardCardIcon,
                variant === "destructive" && layoutStyles.dashboardCardIcon2,
              )}
              aria-hidden
            />
          )}
          {title != null && (
            <h3
              id={headingId}
              title={typeof title === "string" ? title : undefined}
              className={mergeClasses(
                layoutStyles.dashboardCardH3,
                variant === "destructive" && layoutStyles.dashboardCardIcon2,
              )}
            >
              {title}
            </h3>
          )}
          {count !== undefined && <span className={layoutStyles.identifier}>{count}</span>}
          {description != null && (
            <span
              title={typeof description === "string" ? description : undefined}
              className={layoutStyles.caption}
            >
              {description}
            </span>
          )}
          <div className={layoutStyles.row} onPointerDown={(event) => event.stopPropagation()}>
            {copyText !== undefined && (
              <CopyButton value={copyText} label={copyLabel ?? String(title ?? "section")} />
            )}
            {action}
          </div>
        </header>
      )}
      <div
        className={mergeClasses(layoutStyles.content, bodyClassName ?? layoutStyles.bodyPadding)}
      >
        {children}
      </div>
    </section>
  );
};

// ── Status distribution ──────────────────────────────────────────────────────

interface StatusDistributionProps {
  counts: StatusCounts;
  /** Draw the status bars. Default true. Ignored by meter and bar. */
  legend?: boolean;
  /** Noun for the accessible total. Default "runs". */
  unit?: string;
  /** Statuses drawn on the face. Default is every group. */
  groups?: readonly ChartGroupId[];
  /**
   * bars: one horizontal bar per status.
   * meter: a thin stacked track, for a row of mixes.
   * bar: the same track, for a table cell.
   * Default is bars, or bar when `legend` is false.
   */
  variant?: "bars" | "meter" | "bar";
  className?: string;
  /** Pixel height of the bar chart. Ignored by meter and bar. */
  height?: number;
}

/**
 * Status as a chart. The overview is one horizontal bar per status.
 * `variant="bar"` and `variant="meter"` (also `legend={false}`) stay a thin
 * stacked track for a table cell or a row of small multiples.
 */
export const StatusDistribution = ({
  counts,
  legend = true,
  unit = "runs",
  groups,
  variant,
  className,
  height,
}: StatusDistributionProps): JSX.Element => {
  const layoutStyles = useLayoutStyles();

  const specs = groups ? CHART_GROUPS.filter((group) => groups.includes(group.id)) : CHART_GROUPS;
  const total = groups ? specs.reduce((sum, group) => sum + counts[group.id], 0) : counts.total;
  const empty = total === 0;
  const occupied = specs.filter((group) => counts[group.id] > 0);
  const label = empty ? `No ${unit}` : `Status mix across ${total} ${unit}`;
  const face = variant ?? (legend ? "bars" : "bar");

  if (face === "bar" || face === "meter") {
    return (
      <div
        className={mergeClasses(layoutStyles.statusDistributionRow, className)}
        role="img"
        aria-label={label}
      >
        {!empty &&
          occupied.map((group) => (
            <div
              key={group.id}
              title={`${group.label}: ${counts[group.id]}`}
              className={mergeClasses(
                layoutStyles.statusDistributionContent,
                group.outline && layoutStyles.statusDistributionContent2,
              )}
              style={{
                width: `${(counts[group.id] / total) * 100}%`,
                backgroundColor: group.outline ? undefined : group.color,
              }}
            />
          ))}
      </div>
    );
  }

  return <StatusBarChart counts={counts} groups={groups} label={label} height={height} />;
};

// ── Chip / tag ───────────────────────────────────────────────────────────────

interface ParamChipProps {
  /** Optional key; omit for bare value chips in a labeled axis row. */
  name?: string;
  value: string;
  className?: string;
}

/** Compact key=value (or value-only) chip used in param previews. */
export const ParamChip = ({ name, value, className }: ParamChipProps): JSX.Element => {
  const layoutStyles = useLayoutStyles();
  return (
    <Badge
      className={mergeClasses(layoutStyles.badge, className)}
      title={name ? `${name}=${value}` : value}
      appearance="tint"
      color="informative"
    >
      {name ? <span className={layoutStyles.paramChipLabel}>{name}</span> : null}
      <span className={layoutStyles.paramChipIdentifier}>{value}</span>
    </Badge>
  );
};
