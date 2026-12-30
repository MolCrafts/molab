/** Documents as a table: what each is, how far its claim is, where it lives. */

import {
  Caption1,
  makeStyles,
  mergeClasses,
  SearchBox,
  Text,
  tokens,
} from "@fluentui/react-components";
import { ErrorBar } from "@molcrafts/ui/react-error";
import { type JSX, type ReactNode, useMemo, useState } from "react";
import type { NoteSummary } from "@/api/generated/models/NoteSummary";
import { DataTable, type DataTableColumn, EmptyState } from "@/app/components/entity";
import type { DataTableRowAction } from "@/app/components/entity/DataTable";
import { BarPick, Muted, View, ViewBar } from "@/app/components/entity/view";
import { WorkbenchOperationState } from "@/components/workbench";
import { formatDate } from "@/lib/format";
import { ui } from "@/lib/ui-tokens";
import { documentState, StateCell, stateWord } from "./documentState";
import { knowledgeClassOf, readingRank } from "./knowledgeClass";
import { knowledgeClassIcon } from "./knowledgeClassIcon";

const useStyles = makeStyles({
  table: {
    display: "flex",
    flexGrow: 1,
    minHeight: 0,
    paddingInline: tokens.spacingHorizontalL,
  },
  name: {
    display: "flex",
    alignItems: "center",
    columnGap: tokens.spacingHorizontalS,
    minWidth: 0,
  },
  icon: {
    flexShrink: 0,
    fontSize: ui.glyph.regular,
    color: tokens.colorNeutralForeground3,
  },
  clip: { overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" },
  tabular: { fontVariantNumeric: "tabular-nums" },
});

const ALL = "";
const NO_STATE = "none";

export interface DocumentFilter {
  query: string;
  cls: string;
  state: string;
}

/** The documents a filter leaves, in the classes' order and then by title. */
export const filterDocuments = (
  docs: readonly NoteSummary[],
  { query, cls, state }: DocumentFilter,
): NoteSummary[] => {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  return docs
    .filter((doc) => {
      const text = `${doc.title ?? ""} ${doc.name} ${doc.cls}`.toLowerCase();
      return (
        words.every((word) => text.includes(word)) &&
        (cls === ALL || doc.cls === cls) &&
        (state === ALL || (documentState(doc) ?? NO_STATE) === state)
      );
    })
    .sort(
      (a, b) =>
        readingRank(a.cls) - readingRank(b.cls) ||
        (a.title || a.name).localeCompare(b.title || b.name),
    );
};

const distinct = (values: readonly string[]): string[] => [...new Set(values)];

export const DocumentTable = ({
  docs,
  loading,
  error,
  where,
  end,
  empty,
  rowActions,
  onOpen,
}: {
  docs: readonly NoteSummary[];
  loading: boolean;
  error: string | null;
  /** Where a document lives, when the table spans several places. */
  where?: (doc: NoteSummary) => string;
  /** The view's actions, at the right of the toolbar. */
  end: ReactNode;
  empty: string;
  rowActions?: (doc: NoteSummary) => DataTableRowAction<NoteSummary>[];
  onOpen: (relPath: string) => void;
}): JSX.Element => {
  const styles = useStyles();
  const [filter, setFilter] = useState<DocumentFilter>({ query: "", cls: ALL, state: ALL });
  const shown = useMemo(() => filterDocuments(docs, filter), [docs, filter]);
  const classes = distinct(filterDocuments(docs, { ...filter, cls: ALL }).map((doc) => doc.cls));
  const states = distinct(docs.map((doc) => documentState(doc) ?? NO_STATE)).sort();

  const quiet = (text: string): JSX.Element => (
    <Muted className={styles.clip} title={text}>
      {text}
    </Muted>
  );
  const columns: DataTableColumn<NoteSummary>[] = [
    {
      key: "name",
      header: "Document",
      flexible: true,
      cell: (doc) => {
        const Icon = knowledgeClassIcon(knowledgeClassOf(doc));
        const title = doc.title || doc.name;
        return (
          <span className={styles.name}>
            <Icon aria-hidden className={styles.icon} />
            <Text className={styles.clip} title={title}>
              {title}
            </Text>
          </span>
        );
      },
    },
    { key: "class", header: "Class", cell: (doc) => quiet(doc.cls) },
    { key: "state", header: "State", cell: (doc) => <StateCell state={documentState(doc)} /> },
    ...(where
      ? [{ key: "where", header: "Where", cell: (doc: NoteSummary) => quiet(where(doc)) }]
      : []),
    {
      key: "updated",
      header: "Updated",
      align: "right",
      cell: (doc) => <Text className={styles.tabular}>{formatDate(doc.updatedAt ?? null)}</Text>,
    },
  ];
  const count =
    shown.length === docs.length ? `${docs.length}` : `${shown.length} of ${docs.length}`;
  return (
    <View>
      <ViewBar
        label="Documents"
        end={
          <>
            {docs.length > 0 && (
              <Caption1 className={mergeClasses(styles.tabular, styles.clip)}>
                {count} {docs.length === 1 ? "document" : "documents"}
              </Caption1>
            )}
            {end}
          </>
        }
      >
        <SearchBox
          size="small"
          appearance="underline"
          placeholder="Find a document"
          aria-label="Find a document"
          value={filter.query}
          onChange={(_, data) => setFilter({ ...filter, query: data.value })}
        />
        <BarPick
          label="Class"
          value={filter.cls}
          options={[
            { value: ALL, label: "All" },
            ...classes.map((value) => ({ value, label: value })),
          ]}
          onChange={(cls) => setFilter({ ...filter, cls })}
        />
        <BarPick
          label="State"
          value={filter.state}
          options={[
            { value: ALL, label: "All" },
            ...states.map((value) => ({
              value,
              label: value === NO_STATE ? "None" : stateWord(value),
            })),
          ]}
          onChange={(state) => setFilter({ ...filter, state })}
        />
      </ViewBar>
      {error ? (
        <ErrorBar sentence="Could not load knowledge documents." detail={error} />
      ) : loading && docs.length === 0 ? (
        <WorkbenchOperationState
          kind="loading"
          title="Loading documents…"
          skeletonRows={ui.skeleton.compact}
        />
      ) : (
        <div className={styles.table}>
          <DataTable
            columns={columns}
            data={shown}
            getRowKey={(doc) => doc.relPath}
            getRowLabel={(doc) => `Document ${doc.title || doc.name}`}
            onRowActivate={(doc) => onOpen(doc.relPath)}
            rowActions={rowActions}
            empty={<EmptyState title={docs.length === 0 ? empty : "No document matches"} />}
          />
        </div>
      )}
    </View>
  );
};
