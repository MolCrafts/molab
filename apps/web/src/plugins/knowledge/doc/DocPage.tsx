/**
 * A knowledge document as one page (L10): the title row says where it lives,
 * what it is and how far it is; the article reads at a fixed measure; the side
 * column carries the page's sections, its facts and the documents next to it,
 * and moves under the article on a narrow page.
 */
import { Badge, makeStyles, tokens } from "@fluentui/react-components";
import { ErrorBar } from "@molcrafts/ui/react-error";
import { type JSX, useMemo, useRef, useState } from "react";
import type { NoteDetailResponse } from "@/api/generated/models/NoteDetailResponse";
import type { NoteSummary } from "@/api/generated/models/NoteSummary";
import { EntityPage } from "@/app/components/entity";
import { knowledgePath } from "@/app/entities/paths";
import { useUnsavedEdits } from "@/app/shell/useUnsavedEdits";
import type { RendererSnapshot } from "@/app/types";
import { buildMolabRefIndex } from "@/lib/entity-linkify";
import { ui } from "@/lib/ui-tokens";
import { outgoingLinks } from "../documentLinks";
import { documentState, StateCell } from "../documentState";
import { documentTrail } from "../documentTrail";
import { type KnowledgeClass, knowledgeClassOf } from "../knowledgeClass";
import { knowledgeClassIcon } from "../knowledgeClassIcon";
import { isAboveServed } from "../knowledgeDocTree";
import { useKnowledgeVersionsQuery } from "../queries";
import { useHostExpansion, useRefExpansion } from "../useKnowledgeEntities";
import { docHeadings, parseDocBlocks } from "./blocks";
import { LinksSections } from "./components/Links";
import { DocContextProvider, type DocContextValue } from "./context";
import { DocActions } from "./DocActions";
import { DocAside } from "./DocAside";
import { DocBody } from "./DocBody";
import { DocToc, DocTocDisclosure } from "./DocToc";
import { VersionBanner, VersionDiff, VersionSwitcher } from "./DocVersions";
import { useDocDraft } from "./useDocDraft";

const useLayoutStyles = makeStyles({
  scrollArea: {
    marginTop: tokens.spacingVerticalM,
    borderTop: `${tokens.strokeWidthThin} solid ${tokens.colorNeutralStroke2}`,
    containerType: "inline-size",
    minHeight: "0",
    flex: "1",
    overflow: "auto",
  },
  page: {
    display: "grid",
    gridTemplateColumns: "minmax(0, 1fr)",
    minHeight: "100%",
    [ui.media.largePane]: { gridTemplateColumns: `minmax(0, 1fr) ${ui.measure.tile}` },
  },
  article: {
    boxSizing: "content-box",
    maxWidth: ui.measure.article,
    minWidth: "0",
    paddingInline: tokens.spacingHorizontalXXL,
    paddingTop: tokens.spacingVerticalM,
    paddingBottom: tokens.spacingVerticalXXXL,
    color: tokens.colorNeutralForeground1,
  },
  narrow: { [ui.media.largePane]: { display: "none" } },
  wide: { display: "none", [ui.media.largePane]: { display: "block" } },
  aside: {
    paddingInline: tokens.spacingHorizontalXXL,
    paddingBottom: tokens.spacingVerticalXXXL,
    [ui.media.largePane]: {
      borderLeft: `${tokens.strokeWidthThin} solid ${tokens.colorNeutralStroke2}`,
      paddingInline: tokens.spacingHorizontalXL,
    },
  },
  sticky: {
    display: "grid",
    rowGap: tokens.spacingVerticalXL,
    position: "sticky",
    top: tokens.spacingVerticalM,
    paddingTop: tokens.spacingVerticalM,
  },
});

/** The body's leading `# Title` line (it becomes the page title), or null. */
export const leadingTitle = (body: string): { line: number; text: string } | null => {
  const lines = body.split("\n");
  const index = lines.findIndex((line) => line.trim() !== "");
  const match = index >= 0 ? lines[index]?.match(/^#\s+(.+?)\s*#*\s*$/) : null;
  return match?.[1] ? { line: index, text: match[1] } : null;
};

/** The documents beside *relPath* on its host, in side-bar order. */
export const siblings = (
  notes: readonly NoteSummary[],
  relPath: string,
  hostPath: string,
): { prev: NoteSummary | null; next: NoteSummary | null } => {
  const row = notes
    .filter((note) => (note.hostPath ?? "") === hostPath)
    .sort((a, b) => a.name.localeCompare(b.name));
  const at = row.findIndex((note) => note.relPath === relPath);
  return {
    prev: at > 0 ? (row[at - 1] ?? null) : null,
    next: at >= 0 ? (row[at + 1] ?? null) : null,
  };
};

export interface DocPageProps {
  note: NoteDetailResponse;
  summary: NoteSummary | null;
  notes: readonly NoteSummary[];
  snapshot: RendererSnapshot;
  onOpen: (path: string) => void;
  /** The git version *note* is (read-only); null is the live file. */
  version?: number | null;
  /** Show another version; null is the live file. */
  onVersion?: (version: number | null) => void;
}

/** A Note's `status` as an old version stored it. */
const storedStatus = (note: NoteDetailResponse): string | null =>
  typeof note.fields?.status === "string" ? note.fields.status : null;

/** The page's class. The server opens only a knowledge document, so a detail without one is a broken invariant. */
const documentClass = (note: NoteDetailResponse): KnowledgeClass => {
  const cls = knowledgeClassOf(note);
  if (cls === null) throw new Error(`${note.relPath} is not a knowledge document (${note.cls})`);
  return cls;
};

export const DocPage = ({
  note,
  summary,
  notes,
  snapshot,
  onOpen,
  version = null,
  onVersion,
}: DocPageProps): JSX.Element => {
  const layoutStyles = useLayoutStyles();

  const scrollRef = useRef<HTMLDivElement>(null);
  const draft = useDocDraft(note);
  const cls = documentClass(note);
  const hostPath = summary?.hostPath ?? "";
  const title = leadingTitle(draft.body);
  const headings = useMemo(() => docHeadings(parseDocBlocks(draft.body)), [draft.body]);
  const refIndex = useMemo(() => buildMolabRefIndex(snapshot), [snapshot]);
  useHostExpansion([hostPath], snapshot);
  useRefExpansion(
    `${draft.body}\n${(note.cards ?? []).map((card) => card.ref ?? "").join("\n")}`,
    snapshot,
  );
  const { prev, next } = siblings(notes, note.relPath, hostPath);
  const aboveServed = isAboveServed(note.relPath);
  const versionsQuery = useKnowledgeVersionsQuery(note.relPath, !aboveServed);
  const history = versionsQuery.data?.available ? versionsQuery.data : null;
  const [comparing, setComparing] = useState(false);
  // A workspace Note a project serve lists above itself is read-only here, and so is an old version.
  const writable = !aboveServed && version === null;
  const status = version === null ? (summary?.status ?? null) : storedStatus(note);
  const state = version === null && summary ? documentState(summary) : status;
  const ClassIcon = knowledgeClassIcon(cls);
  const tags = version === null ? (summary?.tags ?? []) : (note.tags ?? []);
  const switcher =
    history && history.versions.length > 0 && onVersion ? (
      <VersionSwitcher
        history={history}
        viewing={version}
        disabledReason={draft.dirty ? "Save your edits before switching versions" : null}
        onSelect={onVersion}
      />
    ) : null;

  const leave = useUnsavedEdits({
    dirty: draft.dirty,
    saving: draft.saving,
    onSave: draft.save,
    subject: note.name,
    markPath: knowledgePath(note.relPath),
  });

  const context: DocContextValue = {
    relPath: note.relPath,
    cls,
    hostPath,
    links: outgoingLinks(note, notes),
    snapshot,
    refIndex,
    writable,
    changeBody: draft.update,
  };

  return (
    <DocContextProvider value={context}>
      {leave}
      <EntityPage
        title={title?.text ?? note.name}
        trail={documentTrail(snapshot, hostPath)}
        status={
          <>
            <Badge appearance="outline" color="brand" icon={<ClassIcon />}>
              {cls}
            </Badge>
            <StateCell state={state} />
          </>
        }
        primary={switcher}
        actions={
          <DocActions
            relPath={note.relPath}
            cls={cls}
            name={note.name}
            hostPath={hostPath}
            status={status}
            dirty={draft.dirty}
            saving={draft.saving}
            onSave={draft.save}
            onRelocated={onOpen}
            snapshot={snapshot}
            writable={writable}
          />
        }
      >
        {draft.error ? (
          <ErrorBar
            sentence="Could not save the document."
            dismiss={draft.clearError}
            detail={draft.error}
          />
        ) : null}
        <div ref={scrollRef} className={layoutStyles.scrollArea}>
          <div className={layoutStyles.page}>
            <article className={layoutStyles.article}>
              {version !== null && onVersion ? (
                <VersionBanner
                  history={history}
                  version={version}
                  comparing={comparing}
                  onCompare={setComparing}
                  onLatest={() => onVersion(null)}
                />
              ) : null}
              <div className={layoutStyles.narrow}>
                <DocTocDisclosure headings={headings} />
              </div>
              {version !== null && comparing ? (
                <VersionDiff relPath={note.relPath} version={version} />
              ) : (
                <>
                  <DocBody
                    relPath={note.relPath}
                    body={draft.body}
                    titleLine={title?.line ?? null}
                    writable={writable}
                    update={draft.update}
                  />
                  {/molab-links/.test(draft.body) ? null : <LinksSections />}
                </>
              )}
            </article>
            <aside className={layoutStyles.aside}>
              <div className={layoutStyles.sticky}>
                {headings.length > 0 && (
                  <div className={layoutStyles.wide}>
                    <DocToc headings={headings} scrollRoot={scrollRef} />
                  </div>
                )}
                <DocAside
                  relPath={note.relPath}
                  createdAt={note.createdAt ?? null}
                  updatedAt={note.updatedAt ?? null}
                  tags={tags}
                  writable={writable}
                  prev={prev}
                  next={next}
                  onOpen={onOpen}
                />
              </div>
            </aside>
          </div>
        </div>
      </EntityPage>
    </DocContextProvider>
  );
};
