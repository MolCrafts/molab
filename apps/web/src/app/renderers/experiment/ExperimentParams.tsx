/**
 * Experiment · Parameters: every key the runs set, whether all of them do or
 * one. Dotted keys fall under their first segment; a value whose runs all
 * failed is marked, and such keys come first. A key opens in a pane.
 */

import { Button, SearchBox, ToggleButton } from "@fluentui/react-components";
import { ArrowDownloadRegular, GridDotsRegular } from "@fluentui/react-icons";
import { type JSX, useMemo, useState } from "react";
import { EmptyState } from "@/app/components/entity";
import { BarGroup, BarPick, IconAction, Muted, View, ViewBar } from "@/app/components/entity/view";
import {
  type ParameterSort,
  type ParameterSpread,
  parameterGroups,
  parameterKeys,
  parameterMeaning,
  parameterRuns,
} from "@/app/renderers/experiment/experimentParamsModel";
import { missingCellCount } from "@/app/renderers/experiment/experimentStory";
import { ParameterPane } from "@/app/renderers/experiment/ParameterPane";
import { ParameterTable, ParameterValues } from "@/app/renderers/experiment/ParameterTable";
import type { RunFacts } from "@/app/renderers/experiment/runFacts";
import type { ExperimentSummary, RunSummary } from "@/app/types";
import { downloadCsv } from "@/lib/csv";

const SPREADS: readonly { spread: ParameterSpread; label: string }[] = [
  { spread: "varies", label: "Varies" },
  { spread: "same", label: "One value" },
  { spread: "one", label: "Set on one run" },
];

const SORTS: readonly { value: ParameterSort; label: string }[] = [
  { value: "failing", label: "Failing values" },
  { value: "runs", label: "Runs" },
  { value: "values", label: "Number of values" },
  { value: "name", label: "Name" },
];

/** With more keys than this, only the first groups start open. */
const MAX_OPEN_KEYS = 24;

export interface ExperimentParamsProps {
  experiment: Pick<ExperimentSummary, "name" | "parameterSpace">;
  runs: readonly RunSummary[];
  facts: readonly RunFacts[];
  writeDeniedReason?: string | null;
  onGroupRuns: (key: string) => void;
  onFilterRuns: (filter: string) => void;
  onOpenRun: (runId: string) => void;
  onSweep: () => void;
}

export const ExperimentParams = ({
  experiment,
  runs,
  facts,
  writeDeniedReason,
  onGroupRuns,
  onFilterRuns,
  onOpenRun,
  onSweep,
}: ExperimentParamsProps): JSX.Element => {
  const [query, setQuery] = useState("");
  const [spreads, setSpreads] = useState<readonly ParameterSpread[]>([]);
  const [sort, setSort] = useState<ParameterSort>("failing");
  const [toggled, setToggled] = useState<ReadonlySet<string>>(new Set());
  const [selected, setSelected] = useState<string | null>(null);

  const members = useMemo(() => parameterRuns(facts), [facts]);
  const keys = useMemo(() => parameterKeys(members), [members]);
  const needle = query.trim().toLowerCase();
  const groups = useMemo(
    () =>
      parameterGroups(
        keys.filter(
          (entry) =>
            (!needle || entry.key.toLowerCase().includes(needle)) &&
            (spreads.length === 0 || spreads.includes(entry.spread)),
        ),
        sort,
      ),
    [keys, needle, spreads, sort],
  );
  // The groups on the first screen start open; a filter opens what it finds.
  const openAtFirst = useMemo(() => {
    let listed = 0;
    return new Set(
      groups.flatMap((group) => {
        listed += group.keys.length;
        return needle || listed <= MAX_OPEN_KEYS ? [group.head] : [];
      }),
    );
  }, [groups, needle]);
  const isOpen = (head: string): boolean => openAtFirst.has(head) !== toggled.has(head);
  const missing = missingCellCount(experiment.parameterSpace, [...runs]);
  const entry = keys.find(({ key }) => key === selected);

  if (keys.length === 0) return <EmptyState title="No run sets a parameter" density="compact" />;

  const exportRows = (): void =>
    downloadCsv(`${experiment.name} parameters`, [
      ["Parameter", "Value", "Runs", "Failed"],
      ...groups.flatMap((group) =>
        group.keys.flatMap((item) =>
          item.values.map((value) => [
            item.key,
            value.text,
            value.runs.length,
            value.runs.filter((run) => run.status === "failed").length,
          ]),
        ),
      ),
    ]);

  return (
    <View>
      <ViewBar
        label="Parameters"
        end={
          <>
            {missing > 0 && (
              <Button
                size="small"
                appearance="subtle"
                icon={<GridDotsRegular />}
                disabled={Boolean(writeDeniedReason)}
                title={writeDeniedReason ?? undefined}
                onClick={onSweep}
              >
                Sweep the {missing} not run
              </Button>
            )}
            <BarPick label="Sort by" value={sort} options={SORTS} onChange={setSort} />
            <IconAction label="Export" icon={ArrowDownloadRegular} onClick={exportRows} />
          </>
        }
      >
        <SearchBox
          size="small"
          appearance="underline"
          placeholder="Filter parameters"
          aria-label="Filter parameters"
          value={query}
          onChange={(_, data) => setQuery(data.value)}
        />
        <BarGroup>
          {SPREADS.map(({ spread, label }) => {
            const count = keys.filter((item) => item.spread === spread).length;
            const checked = spreads.includes(spread);
            return count === 0 ? null : (
              <ToggleButton
                key={spread}
                size="small"
                appearance="subtle"
                checked={checked}
                onClick={() =>
                  setSpreads(
                    checked ? spreads.filter((item) => item !== spread) : [...spreads, spread],
                  )
                }
              >
                {`${label} ${count}`}
              </ToggleButton>
            );
          })}
        </BarGroup>
      </ViewBar>
      {groups.length === 0 ? (
        <EmptyState title="No parameter matches these filters" density="compact" />
      ) : (
        <ParameterTable
          groups={groups}
          isOpen={isOpen}
          onToggleGroup={(head) =>
            setToggled(
              new Set(
                toggled.has(head)
                  ? [...toggled].filter((item) => item !== head)
                  : [...toggled, head],
              ),
            )
          }
          selected={selected}
          onSelect={setSelected}
          meaningOf={(key) => parameterMeaning(experiment.parameterSpace, key)}
          columns={[
            {
              id: "values",
              label: "Values",
              cell: (item) => <ParameterValues values={item.values} />,
              group: (group, open) =>
                open ? null : <Muted>{group.keys.map((item) => item.tail).join(", ")}</Muted>,
            },
            {
              id: "runs",
              label: `Runs, of ${facts.length}`,
              numeric: true,
              cell: (item) => item.runs.length,
              group: (group, open) => (open ? null : group.runCount),
            },
          ]}
        />
      )}
      {entry && (
        <ParameterPane
          key={entry.key}
          entry={entry}
          keys={keys}
          runs={runs}
          parameterRuns={members}
          onSelect={setSelected}
          onGroupRuns={onGroupRuns}
          onFilterRuns={onFilterRuns}
          onOpenRun={onOpenRun}
          onClose={() => setSelected(null)}
        />
      )}
    </View>
  );
};
