/**
 * The Runs filter view (Figma "Runs" 207:2187): the side bar of the Runs tab.
 * Project, Status (every run state in the vocabulary's order, with its glyph
 * and word, 0 included), Experiment, and Finished (Any time / Last 24 hours /
 * Last 7 days). A facet's count is how many runs picking it would show, so a
 * pick and the table agree.
 */
import {
  Button,
  Checkbox,
  makeStyles,
  Radio,
  RadioGroup,
  Tooltip,
  tokens,
} from "@fluentui/react-components";
import { ArrowResetRegular, ChevronDownRegular, ChevronRightRegular } from "@fluentui/react-icons";
import { type JSX, type ReactNode, useMemo, useState } from "react";
import { StatusIcon } from "@/components/workbench/StatusBadge";
import { ui } from "@/lib/ui-tokens";

import type { FacetCount, FacetSnapshot } from "./aggregates";
import {
  type ArrayFilterKey,
  hasActiveFilters,
  setFinished,
  toggleArrayFilter,
} from "./filterParams";
import type { RunsFinishedWindow, WorkspaceRunsFilters } from "./types";

const useLayoutStyles = makeStyles({
  row: {
    display: "flex",
    height: ui.row.small,
    width: "100%",
    justifyContent: "flex-start",
    alignItems: "center",
    gap: tokens.spacingHorizontalXS,
    paddingInline: tokens.spacingHorizontalXS,
    fontSize: tokens.fontSizeBase200,
    lineHeight: tokens.lineHeightBase200,
    fontWeight: tokens.fontWeightSemibold,
    color: tokens.colorNeutralForeground1,
    "&:focus-visible": {
      outlineStyle: "solid",
      outline: `${ui.marker.rule} solid var(--colorStrokeFocus2)`,
    },
  },
  chevron: {
    width: ui.glyph.small,
    height: ui.glyph.small,
  },
  ul: {
    listStyleType: "none",
    margin: 0,
    padding: 0,
    paddingBottom: tokens.spacingVerticalS,
  },
  li: {
    display: "flex",
    minHeight: ui.row.regular,
    alignItems: "center",
    gap: tokens.spacingHorizontalS,
    borderRadius: tokens.borderRadiusMedium,
    paddingRight: tokens.spacingHorizontalS,
    paddingLeft: tokens.spacingHorizontalS,
    fontSize: tokens.fontSizeBase300,
    lineHeight: tokens.lineHeightBase300,
    "&:hover": {
      backgroundColor: tokens.colorNeutralBackground1Hover,
    },
  },
  caption: {
    marginInlineStart: "auto",
    flexShrink: "0",
    fontSize: tokens.fontSizeBase200,
    lineHeight: tokens.lineHeightBase200,
    fontVariantNumeric: "tabular-nums",
    color: tokens.colorNeutralForeground2,
  },
  facetSectionCaption: {
    height: ui.row.compact,
    paddingLeft: ui.row.spacious,
    fontSize: tokens.fontSizeBase200,
    lineHeight: tokens.lineHeightBase200,
    color: tokens.colorNeutralForeground2,
    "&:hover": {
      color: tokens.colorNeutralForeground1,
    },
  },
  content: {
    "& > :not(:last-child)": {
      marginBlockEnd: tokens.spacingVerticalXS,
    },
  },
  lead: { display: "inline-flex", alignItems: "center", gap: tokens.spacingHorizontalS },
  radios: { display: "grid", paddingBottom: tokens.spacingVerticalS },
  radioRow: {
    display: "flex",
    minHeight: ui.row.regular,
    alignItems: "center",
    paddingRight: tokens.spacingHorizontalS,
    paddingLeft: tokens.spacingHorizontalXS,
    fontSize: tokens.fontSizeBase300,
    lineHeight: tokens.lineHeightBase300,
  },
  runsFacetPanelContent: {
    paddingLeft: tokens.spacingHorizontalL,
  },
});

interface RunsFacetPanelProps {
  facets: FacetSnapshot;
  filters: WorkspaceRunsFilters;
  onFiltersChange: (next: WorkspaceRunsFilters) => void;
}

const FINISHED: readonly { id: RunsFinishedWindow | "any"; label: string }[] = [
  { id: "any", label: "Any time" },
  { id: "24h", label: "Last 24 hours" },
  { id: "7d", label: "Last 7 days" },
];

/** Values shown per facet before “n more”. */
const COLLAPSE_THRESHOLD = ui.list.collapsed;

/** A section of the filter view. The header is a list row in label type. */
const Section = ({ title, children }: { title: string; children: ReactNode }): JSX.Element => {
  const layoutStyles = useLayoutStyles();

  const [open, setOpen] = useState(true);
  const Chevron = open ? ChevronDownRegular : ChevronRightRegular;
  return (
    <section aria-label={title}>
      <Button
        appearance="transparent"
        type="button"
        aria-expanded={open}
        onClick={() => setOpen((value) => !value)}
        className={layoutStyles.row}
      >
        <Chevron aria-hidden className={layoutStyles.chevron} />
        {title}
      </Button>
      {open ? <ul className={layoutStyles.ul}>{children}</ul> : null}
    </section>
  );
};

const Row = ({
  label,
  lead,
  count,
  checked,
  onToggle,
}: {
  label: string;
  lead?: ReactNode;
  count: number;
  checked: boolean;
  onToggle: () => void;
}): JSX.Element => {
  const layoutStyles = useLayoutStyles();

  return (
    <li className={layoutStyles.li}>
      <Checkbox
        checked={checked}
        onChange={onToggle}
        label={{ children: lead ?? label }}
        aria-label={label}
      />
      <span className={layoutStyles.caption}>{count}</span>
    </li>
  );
};

const FacetSection = ({
  title,
  facetKey,
  options,
  filters,
  onFiltersChange,
  glyphs = false,
}: {
  title: string;
  facetKey: ArrayFilterKey;
  options: FacetCount[];
  filters: WorkspaceRunsFilters;
  onFiltersChange: (next: WorkspaceRunsFilters) => void;
  /** Status values: draw each with its glyph. */
  glyphs?: boolean;
}): JSX.Element | null => {
  const layoutStyles = useLayoutStyles();

  const [expanded, setExpanded] = useState(false);
  const selected = useMemo(() => new Set(filters[facetKey] ?? []), [filters, facetKey]);
  // A picked value that no longer has runs stays listed (at 0) so it can be unpicked.
  const merged = useMemo(() => {
    const listed = new Set(options.map((option) => option.value));
    return [
      ...options,
      ...[...selected]
        .filter((value) => !listed.has(value))
        .map((value) => ({ value, label: value, count: 0 })),
    ];
  }, [options, selected]);
  if (merged.length === 0) return null;
  const visible = expanded ? merged : merged.slice(0, COLLAPSE_THRESHOLD);
  return (
    <Section title={title}>
      {visible.map((option) => (
        <Row
          key={option.value}
          label={option.label}
          lead={
            glyphs ? (
              <span className={layoutStyles.lead}>
                <StatusIcon status={option.value} />
                {option.label}
              </span>
            ) : undefined
          }
          count={option.count}
          checked={selected.has(option.value)}
          onToggle={() => onFiltersChange(toggleArrayFilter(filters, facetKey, option.value))}
        />
      ))}
      {merged.length > COLLAPSE_THRESHOLD ? (
        <li>
          <Button
            appearance="transparent"
            type="button"
            onClick={() => setExpanded((value) => !value)}
            className={layoutStyles.facetSectionCaption}
          >
            {expanded ? "Fewer" : `${merged.length - COLLAPSE_THRESHOLD} more`}
          </Button>
        </li>
      ) : null}
    </Section>
  );
};

export const RunsFacetPanel = ({
  facets,
  filters,
  onFiltersChange,
}: RunsFacetPanelProps): JSX.Element => {
  const layoutStyles = useLayoutStyles();
  return (
    <div className={layoutStyles.content}>
      <FacetSection
        title="Project"
        facetKey="projectId"
        options={facets.projectId}
        filters={filters}
        onFiltersChange={onFiltersChange}
      />
      <FacetSection
        title="Status"
        facetKey="status"
        options={facets.status}
        filters={filters}
        onFiltersChange={onFiltersChange}
        glyphs
      />
      <FacetSection
        title="Experiment"
        facetKey="experimentId"
        options={facets.experimentId}
        filters={filters}
        onFiltersChange={onFiltersChange}
      />
      <Section title="Finished">
        <li>
          <RadioGroup
            aria-label="Finished"
            className={layoutStyles.radios}
            value={filters.finished ?? "any"}
            onChange={(_event, data) =>
              onFiltersChange(
                setFinished(
                  filters,
                  data.value === "any" ? null : (data.value as RunsFinishedWindow),
                ),
              )
            }
          >
            {FINISHED.map((window) => (
              <span key={window.id} className={layoutStyles.radioRow}>
                <Radio value={window.id} label={window.label} />
                <span className={layoutStyles.caption}>{facets.finished[window.id]}</span>
              </span>
            ))}
          </RadioGroup>
        </li>
      </Section>
      {hasActiveFilters(filters) ? (
        <div className={layoutStyles.runsFacetPanelContent}>
          <Tooltip content="Clear all filters" relationship="label">
            <Button
              onClick={() => onFiltersChange({})}
              appearance="subtle"
              size="small"
              aria-label="Clear all filters"
              icon={<ArrowResetRegular aria-hidden className={layoutStyles.chevron} />}
            />
          </Tooltip>
        </div>
      ) : null}
    </div>
  );
};
