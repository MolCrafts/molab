/**
 * The Runs filter view (Figma L05-1): the side bar of the Runs tab. Status (by
 * each run's latest attempt, in the vocabulary's words and glyphs), Project,
 * Experiment (once a project is picked), Target and Started. A facet's count
 * is how many runs picking it would show, so a pick and the table agree.
 */
import { Button, Checkbox, makeStyles, Tooltip, tokens } from "@fluentui/react-components";
import { ArrowResetRegular, ChevronDownRegular, ChevronRightRegular } from "@fluentui/react-icons";
import { type JSX, type ReactNode, useMemo, useState } from "react";
import { StatusBadge } from "@/components/workbench/StatusBadge";

import type { FacetCount, FacetSnapshot } from "./aggregates";
import {
  type ArrayFilterKey,
  hasActiveFilters,
  toggleArrayFilter,
  toggleStarted,
} from "./filterParams";
import type { RunsStartedWindow, WorkspaceRunsFilters } from "./types";

const useLayoutStyles = makeStyles({
  row: {
    display: "flex",
    height: "1.75rem",
    width: "100%",
    justifyContent: "flex-start",
    alignItems: "center",
    gap: "4px",
    paddingInline: "4px",
    fontSize: tokens.fontSizeBase200,
    lineHeight: tokens.lineHeightBase200,
    fontWeight: tokens.fontWeightMedium,
    color: tokens.colorNeutralForeground2,
    "&:hover": {
      color: tokens.colorNeutralForeground1,
    },
    "&:focus-visible": {
      outlineStyle: "solid",
      outline: "2px solid var(--colorStrokeFocus2)",
    },
  },
  chevron: {
    width: "0.875rem",
    height: "0.875rem",
  },
  ul: {
    listStyleType: "none",
    margin: 0,
    padding: 0,
    paddingBottom: tokens.spacingVerticalS,
  },
  li: {
    display: "flex",
    minHeight: "2rem",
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
    height: "24px",
    paddingLeft: "48px",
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
  runsFacetPanelContent: {
    paddingLeft: tokens.spacingHorizontalL,
  },
});

interface RunsFacetPanelProps {
  facets: FacetSnapshot;
  filters: WorkspaceRunsFilters;
  onFiltersChange: (next: WorkspaceRunsFilters) => void;
}

const STARTED: readonly { id: RunsStartedWindow; label: string }[] = [
  { id: "24h", label: "Last 24 hours" },
  { id: "7d", label: "Last 7 days" },
];

/** Values shown per facet before “n more”. */
const COLLAPSE_THRESHOLD = 8;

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
          lead={glyphs ? <StatusBadge status={option.value} /> : undefined}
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
        title="Status"
        facetKey="status"
        options={facets.status}
        filters={filters}
        onFiltersChange={onFiltersChange}
        glyphs
      />
      <FacetSection
        title="Project"
        facetKey="projectId"
        options={facets.projectId}
        filters={filters}
        onFiltersChange={onFiltersChange}
      />
      {(filters.projectId?.length ?? 0) > 0 ? (
        <FacetSection
          title="Experiment"
          facetKey="experimentId"
          options={facets.experimentId}
          filters={filters}
          onFiltersChange={onFiltersChange}
        />
      ) : null}
      <FacetSection
        title="Target"
        facetKey="target"
        options={facets.target}
        filters={filters}
        onFiltersChange={onFiltersChange}
      />
      <Section title="Started">
        {STARTED.map((window) => (
          <Row
            key={window.id}
            label={window.label}
            count={facets.started[window.id]}
            checked={filters.started?.includes(window.id) ?? false}
            onToggle={() => onFiltersChange(toggleStarted(filters, window.id))}
          />
        ))}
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
