/**
 * The Knowledge landing (Figma L10-1), in the L01 shape: the document count;
 * one instrument strip — Writing (documents edited per day); then the
 * documents table. No count tiles, no second filter: the side bar searches
 * and filters.
 */
import {
  Button,
  makeStyles,
  shorthands,
  Table,
  TableBody,
  TableCell,
  TableHeader,
  TableHeaderCell,
  TableRow,
  tokens,
} from "@fluentui/react-components";
import { WorkspaceDocumentActions } from "@molcrafts/ui/workspace";
import { type JSX, useMemo, useState } from "react";
import type { NoteSummary } from "@/api/generated/models/NoteSummary";
import { GaugeSection, Instrument, InstrumentStrip, OverviewCanvas } from "@/app/components/entity";
import { resultTableLayout } from "@/app/components/entity/resultTableLayout";
import type { RendererSnapshot } from "@/app/types";
import { formatRelative } from "@/lib/format";
import { ui } from "@/lib/ui-tokens";
import { CreateDocDialog, type CreateDocInput } from "./CreateDocDialog";
import { runsForHost } from "./docTemplates";
import { hostLabel } from "./hostLabel";
import { knowledgeClassOf } from "./knowledgeClass";
import { knowledgeClassIcon } from "./knowledgeClassIcon";
import { byRecent, writingDays } from "./overviewModel";
import { useKnowledgeDocs } from "./useKnowledgeDocs";
import { useHostExpansion } from "./useKnowledgeEntities";
import { WritingChart } from "./WritingChart";

const useLayoutStyles = makeStyles({
  table: {
    ...resultTableLayout.table,
    borderCollapse: "collapse",
    fontSize: tokens.fontSizeBase300,
    lineHeight: tokens.lineHeightBase300,
  },
  tr: {
    height: ui.row.small,
    borderBottomStyle: "solid",
    borderBottomWidth: ui.marker.hairline,
    ...shorthands.borderColor(tokens.colorNeutralStroke2),
    fontSize: tokens.fontSizeBase200,
    lineHeight: tokens.lineHeightBase200,
    color: tokens.colorNeutralForeground2,
  },
  class: {
    ...resultTableLayout.compact,
  },
  numericHeading: resultTableLayout.numericHeading,
  th: {
    ...resultTableLayout.description,
    textAlign: "left",
    fontWeight: tokens.fontWeightRegular,
  },
  documentsTableTh: {
    ...resultTableLayout.compact,
    textAlign: "left",
    fontWeight: tokens.fontWeightRegular,
    [ui.media.compact]: {
      display: "none",
    },
  },
  documentsTableTh2: {
    ...resultTableLayout.compact,
    textAlign: "right",
    fontWeight: tokens.fontWeightRegular,
  },
  documentsTableTr: {
    height: ui.row.small,
    cursor: "pointer",
    "&:hover": {
      backgroundColor: tokens.colorNeutralBackground1Hover,
    },
  },
  icon: {
    width: ui.glyph.small,
    height: ui.glyph.small,
    color: tokens.colorNeutralForeground2,
  },
  td: {
    ...resultTableLayout.description,
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
  },
  documentsTableTd: {
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
    color: tokens.colorNeutralForeground2,
    [ui.media.compact]: {
      display: "none",
    },
  },
  documentsTableTd2: {
    textAlign: "right",
    color: tokens.colorNeutralForeground2,
    fontVariantNumeric: "tabular-nums",
  },
  column: {
    display: "flex",
    height: "100%",
    minHeight: "0",
    flexDirection: "column",
    backgroundColor: tokens.colorNeutralBackground1,
  },
  section: {
    minWidth: "0",
  },
  h2: {
    minWidth: "0",
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
    fontSize: tokens.fontSizeBase500,
    lineHeight: tokens.lineHeightBase500,
    fontWeight: tokens.fontWeightSemibold,
    fontVariantNumeric: "tabular-nums",
  },
});

const DocumentsTable = ({
  notes,
  snapshot,
  onOpen,
}: {
  notes: readonly NoteSummary[];
  snapshot: RendererSnapshot;
  onOpen: (path: string) => void;
}): JSX.Element => {
  const layoutStyles = useLayoutStyles();

  const rows = useMemo(
    () =>
      byRecent(notes).map((note) => ({ note, where: hostLabel(snapshot, note.hostPath ?? "") })),
    [notes, snapshot],
  );
  return (
    <Table className={layoutStyles.table}>
      <TableHeader>
        <TableRow className={layoutStyles.tr}>
          <TableHeaderCell className={layoutStyles.class} aria-label="Class" />
          <TableHeaderCell className={layoutStyles.th}>Document</TableHeaderCell>
          <TableHeaderCell className={layoutStyles.documentsTableTh}>Where</TableHeaderCell>
          <TableHeaderCell
            button={{ className: layoutStyles.numericHeading }}
            className={layoutStyles.documentsTableTh2}
          >
            Updated
          </TableHeaderCell>
        </TableRow>
      </TableHeader>
      <TableBody>
        {rows.map(({ note, where }) => {
          const Icon = knowledgeClassIcon(knowledgeClassOf(note));
          return (
            <TableRow
              key={note.relPath}
              onClick={() => onOpen(note.relPath)}
              className={layoutStyles.documentsTableTr}
            >
              <TableCell>
                <Icon aria-label={note.cls} className={layoutStyles.icon} />
              </TableCell>
              <TableCell className={layoutStyles.td}>{note.name}</TableCell>
              <TableCell className={layoutStyles.documentsTableTd}>{where}</TableCell>
              <TableCell className={layoutStyles.documentsTableTd2}>
                {note.updatedAt ? formatRelative(note.updatedAt) : "—"}
              </TableCell>
            </TableRow>
          );
        })}
      </TableBody>
    </Table>
  );
};

export interface KnowledgeOverviewProps {
  notes: readonly NoteSummary[];
  snapshot: RendererSnapshot;
  onOpen: (path: string) => void;
}

export const KnowledgeOverview = ({
  notes,
  snapshot,
  onOpen,
}: KnowledgeOverviewProps): JSX.Element => {
  const layoutStyles = useLayoutStyles();

  const writing = useMemo(() => writingDays(notes, Date.now()), [notes]);
  useHostExpansion(
    notes.map((note) => note.hostPath ?? ""),
    snapshot,
  );
  const { createDoc } = useKnowledgeDocs();
  const [creating, setCreating] = useState(false);
  const [busy, setBusy] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);

  const submit = async (input: CreateDocInput): Promise<void> => {
    setBusy(true);
    try {
      const relPath = await createDoc(input.name, "", input);
      setCreating(false);
      onOpen(relPath);
    } catch (err) {
      setCreateError(err instanceof Error ? err.message : "Failed to create document.");
    } finally {
      setBusy(false);
    }
  };

  const subject =
    notes.length === 0
      ? "No documents yet"
      : `${notes.length} ${notes.length === 1 ? "document" : "documents"}`;
  return (
    <div className={layoutStyles.column}>
      <WorkspaceDocumentActions>
        <Button onClick={() => setCreating(true)} appearance="primary" size="small">
          New document
        </Button>
      </WorkspaceDocumentActions>
      <OverviewCanvas>
        <section aria-label={subject} className={layoutStyles.section}>
          <h2 className={layoutStyles.h2}>{subject}</h2>
        </section>
        <InstrumentStrip label="Knowledge gauges">
          <Instrument
            title="Writing"
            figure={writing.reduce((sum, day) => sum + day.edits, 0)}
            caption="documents edited in 14 days"
          >
            <WritingChart days={writing} />
          </Instrument>
        </InstrumentStrip>
        <GaugeSection title="Recent" readout="newest first">
          <DocumentsTable notes={notes} snapshot={snapshot} onOpen={onOpen} />
        </GaugeSection>
      </OverviewCanvas>
      <CreateDocDialog
        open={creating}
        runs={runsForHost(snapshot.runs, "")}
        busy={busy}
        error={createError}
        onOpenChange={setCreating}
        onSubmit={submit}
      />
    </div>
  );
};
