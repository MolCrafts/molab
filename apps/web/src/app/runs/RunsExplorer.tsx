import { Button, makeStyles, Tooltip, tokens } from "@fluentui/react-components";
import { ArrowSyncRegular } from "@fluentui/react-icons";
import { useMemo } from "react";
import { useSearchParams } from "react-router-dom";
import type { NavigationExplorerProps } from "@/app/navigation/sections";
import { LeftExplorer } from "@/components/layout/ExplorerShell";
import { ui } from "@/lib/ui-tokens";

import { computeFacetCounts } from "./aggregates";
import { parseFilterParams, writeFilterParams } from "./filterParams";
import { RunsFacetPanel } from "./RunsFacetPanel";
import type { WorkspaceRunsFilters } from "./types";
import { useWorkspaceRuns } from "./useWorkspaceRuns";

const useLayoutStyles = makeStyles({
  icon: {
    width: ui.glyph.regular,
    height: ui.glyph.regular,
  },
  leftExplorer: {
    paddingInline: tokens.spacingHorizontalXS,
    paddingBlock: tokens.spacingVerticalXS,
  },
});

/** Feature-owned explorer contribution for the global Runs inventory. */
export const RunsExplorer = ({
  onRefresh,
}: Pick<NavigationExplorerProps, "onRefresh">): JSX.Element => {
  const layoutStyles = useLayoutStyles();

  const [searchParams, setSearchParams] = useSearchParams();
  const filters = useMemo<WorkspaceRunsFilters>(
    () => parseFilterParams(searchParams),
    [searchParams],
  );
  const { rows } = useWorkspaceRuns();
  const facets = useMemo(() => computeFacetCounts(rows, filters), [rows, filters]);

  const actions = (
    <Tooltip content="Refresh runs" relationship="label">
      <Button
        onClick={onRefresh}
        appearance="subtle"
        size="small"
        aria-label="Refresh runs"
        icon={<ArrowSyncRegular className={layoutStyles.icon} />}
      />
    </Tooltip>
  );

  return (
    <LeftExplorer title="Runs" actions={actions} bodyClassName={layoutStyles.leftExplorer}>
      <RunsFacetPanel
        facets={facets}
        filters={filters}
        onFiltersChange={(next) => {
          setSearchParams((previous) => writeFilterParams(previous, next), { replace: true });
        }}
      />
    </LeftExplorer>
  );
};
