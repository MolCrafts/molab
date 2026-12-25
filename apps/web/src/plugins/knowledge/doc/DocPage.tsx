/**
 * A knowledge document as one doc page (L10), as Zensical / MkDocs Material
 * draws one: the class tint fills the editor; the article (720px) carries tag
 * pills, a light title, the class line, the body and Previous / Next; "On
 * this page" sits on the right and folds under the title on a narrow page.
 */
import { Button, makeStyles, mergeClasses, shorthands, tokens } from "@fluentui/react-components";
import { ArrowLeftRegular, ArrowRightRegular } from "@fluentui/react-icons";
import { ErrorBar } from "@molcrafts/ui/react-error";
import { WorkspaceDocumentActions } from "@molcrafts/ui/workspace";
import { type JSX, useMemo, useRef, useState } from "react";
import type { NoteDetailResponse } from "@/api/generated/models/NoteDetailResponse";
import type { NoteSummary } from "@/api/generated/models/NoteSummary";
import { knowledgePath } from "@/app/entities/paths";
import { useUnsavedEdits } from "@/app/shell/useUnsavedEdits";
import type { RendererSnapshot } from "@/app/types";
import { buildMolabRefIndex } from "@/lib/entity-linkify";
import { ui } from "@/lib/ui-tokens";
import { type KnowledgeClass, knowledgeClassOf } from "../knowledgeClass";
import { isAboveServed } from "../knowledgeDocTree";
import { useKnowledgeVersionsQuery } from "../queries";
import { useHostExpansion, useRefExpansion } from "../useKnowledgeEntities";
import { docHeadings, parseDocBlocks } from "./blocks";
import { LinksSections } from "./components/Links";
import { DocContextProvider, type DocContextValue } from "./context";
import { DocActions } from "./DocActions";
import { DocBody } from "./DocBody";
import { DocHeader } from "./DocHeader";
import { DocToc, DocTocDisclosure } from "./DocToc";
import { VersionBanner, VersionDiff, VersionSwitcher } from "./DocVersions";
import { useDocDraft } from "./useDocDraft";

const useLayoutStyles = makeStyles({
  row: {
    display: "flex",
    minWidth: "0",
    flex: "1",
    alignItems: "center",
    gap: tokens.spacingHorizontalM,
    borderRadius: tokens.borderRadiusMedium,
    ...shorthands.borderStyle("solid"),
    ...shorthands.borderWidth(ui.marker.hairline),
    ...shorthands.borderColor(tokens.colorNeutralStroke2),
    backgroundColor: tokens.colorNeutralBackground1,
    paddingInline: tokens.spacingHorizontalL,
    paddingBlock: tokens.spacingVerticalM,
    "&:hover": {
      ...shorthands.borderColor(tokens.colorNeutralStroke1),
    },
  },
  button: {
    justifyContent: "flex-end",
    textAlign: "right",
  },
  prevNextButton: {
    textAlign: "left",
  },
  icon: {
    width: ui.glyph.regular,
    height: ui.glyph.regular,
    flex: "none",
    color: tokens.colorBrandForegroundLink,
  },
  column: {
    display: "flex",
    minWidth: "0",
    flexDirection: "column",
    gap: tokens.spacingHorizontalXS,
  },
  caption: {
    fontSize: tokens.fontSizeBase200,
    lineHeight: tokens.lineHeightBase200,
    color: tokens.colorNeutralForeground2,
  },
  label: {
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
    fontSize: tokens.fontSizeBase400,
    lineHeight: tokens.lineHeightBase400,
  },
  previousAndNext: {
    marginTop: tokens.spacingVerticalXXL,
    display: "flex",
    gap: tokens.spacingHorizontalL,
  },
  detail: {
    flex: "1",
  },
  docDatesRow: {
    marginTop: ui.row.spacious,
    display: "flex",
    gap: tokens.spacingHorizontalXXL,
    borderTopStyle: "solid",
    borderTopWidth: ui.marker.hairline,
    ...shorthands.borderColor(tokens.colorBrandBackground2),
    paddingTop: tokens.spacingVerticalM,
    fontSize: tokens.fontSizeBase200,
    lineHeight: tokens.lineHeightBase200,
    color: tokens.colorNeutralForeground2,
  },
  docPageColumn: {
    display: "flex",
    height: "100%",
    minHeight: "0",
    flexDirection: "column",
  },
  scrollArea: {
    containerType: "inline-size",
    minHeight: "0",
    flex: "1",
    overflow: "auto",
  },
  docPageRow2: {
    display: "flex",
    alignItems: "flex-start",
    gap: tokens.spacingHorizontalXXXL,
    paddingInline: tokens.spacingHorizontalXXL,
    paddingTop: tokens.spacingVerticalXL,
    paddingBottom: tokens.spacingVerticalXXXL,
  },
  article: {
    width: "100%",
    maxWidth: ui.measure.article,
    minWidth: "0",
    color: tokens.colorNeutralForeground1,
  },
  content: {
    [ui.media.largePane]: {
      display: "none",
    },
  },
  aside: {
    position: "sticky",
    top: "0",
    display: "none",
    [ui.media.largePane]: {
      display: "block",
    },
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

const PrevNext = ({
  prev,
  next,
  onOpen,
}: {
  prev: NoteSummary | null;
  next: NoteSummary | null;
  onOpen: (path: string) => void;
}): JSX.Element | null => {
  const layoutStyles = useLayoutStyles();

  if (!prev && !next) return null;
  const card = (note: NoteSummary, word: string, forward: boolean): JSX.Element => (
    <Button
      appearance="transparent"
      type="button"
      onClick={() => onOpen(note.relPath)}
      className={mergeClasses(
        layoutStyles.row,
        forward ? layoutStyles.button : layoutStyles.prevNextButton,
      )}
    >
      {forward ? null : <ArrowLeftRegular aria-hidden className={layoutStyles.icon} />}
      <span className={layoutStyles.column}>
        <span className={layoutStyles.caption}>{word}</span>
        <span className={layoutStyles.label}>{note.name}</span>
      </span>
      {forward ? <ArrowRightRegular aria-hidden className={layoutStyles.icon} /> : null}
    </Button>
  );
  return (
    <nav aria-label="Previous and next" className={layoutStyles.previousAndNext}>
      {prev ? card(prev, "Previous", false) : <span className={layoutStyles.detail} />}
      {next ? card(next, "Next", true) : <span className={layoutStyles.detail} />}
    </nav>
  );
};

const longDate = (iso: string): string =>
  new Date(iso).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" });

/** MkDocs' git-revision footer: when the file last changed, and when it was made. */
const DocDates = ({
  updatedAt,
  createdAt,
}: {
  updatedAt: string | null;
  createdAt: string | null;
}): JSX.Element | null => {
  const layoutStyles = useLayoutStyles();
  return updatedAt || createdAt ? (
    <p className={layoutStyles.docDatesRow}>
      {updatedAt ? <span>Last update: {longDate(updatedAt)}</span> : null}
      {createdAt ? <span>Created: {longDate(createdAt)}</span> : null}
    </p>
  ) : null;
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
    cards: note.cards ?? [],
    snapshot,
    refIndex,
    writable,
    changeBody: draft.update,
  };

  return (
    <DocContextProvider value={context}>
      <WorkspaceDocumentActions>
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
      </WorkspaceDocumentActions>
      {leave}
      <div className={layoutStyles.docPageColumn}>
        {draft.error ? (
          <ErrorBar
            sentence="Could not save the document."
            dismiss={draft.clearError}
            detail={draft.error}
          />
        ) : null}
        <div ref={scrollRef} data-class={cls.toLowerCase()} className={layoutStyles.scrollArea}>
          <div className={layoutStyles.docPageRow2}>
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
              <DocHeader
                relPath={note.relPath}
                title={title?.text ?? note.name}
                cls={cls}
                status={status}
                tags={tags}
                writable={writable}
                versions={switcher}
              />
              <div className={layoutStyles.content}>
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
              <DocDates updatedAt={note.updatedAt ?? null} createdAt={note.createdAt ?? null} />
              <PrevNext prev={prev} next={next} onOpen={onOpen} />
            </article>
            <aside className={layoutStyles.aside}>
              <DocToc headings={headings} scrollRoot={scrollRef} />
            </aside>
          </div>
        </div>
      </div>
    </DocContextProvider>
  );
};
