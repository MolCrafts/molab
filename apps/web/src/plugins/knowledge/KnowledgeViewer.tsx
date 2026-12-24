import { Button, makeStyles, tokens } from "@fluentui/react-components";
import { ArrowDownloadRegular, OpenRegular } from "@fluentui/react-icons";
import { ErrorBar } from "@molcrafts/ui/react-error";
import { type JSX, useMemo, useState } from "react";
import { knowledgeApi } from "@/api";
import { activeNeedsAuth, apiErrorMessage, shouldShowFailure } from "@/api/errors";
import type { ReferenceSummary } from "@/api/generated/models/ReferenceSummary";
import { DashboardCanvas, EntityPage } from "@/app/components/entity";
import { useNavigationState } from "@/app/state/useNavigationState";
import type { RendererProps } from "@/app/types";
import { WorkbenchOperationState } from "@/components/workbench";
import { ui } from "@/lib/ui-tokens";
import {
  useKnowledgeBibliographyQuery,
  useKnowledgeListQuery,
  useKnowledgeNoteQuery,
  useKnowledgeVersionsQuery,
} from "@/plugins/knowledge/queries";
import { TexDocumentView } from "@/plugins/knowledge/TexDocumentView";
import { bibliographyName, isTexDocument, withBibliography } from "@/plugins/knowledge/texDocument";
import { DocPage } from "./doc/DocPage";
import { VersionBanner, VersionDiff, VersionSwitcher } from "./doc/DocVersions";
import { documentTrail } from "./documentTrail";
import { NoDocumentOpen } from "./NoDocumentOpen";

const useLayoutStyles = makeStyles({
  icon: {
    width: ui.glyph.regular,
    height: ui.glyph.regular,
  },
  column: {
    display: "flex",
    minHeight: "0",
    flex: "1",
    flexDirection: "column",
  },
  content: {
    paddingInline: tokens.spacingHorizontalL,
    paddingTop: tokens.spacingVerticalL,
  },
  scrollArea: {
    minHeight: "0",
    flex: "1",
    overflow: "auto",
    paddingInline: tokens.spacingHorizontalL,
    paddingBottom: tokens.spacingVerticalL,
  },
  knowledgeViewerContent: {
    minHeight: "0",
    flex: "1",
  },
  knowledgeViewerText: {
    paddingInline: tokens.spacingHorizontalL,
    paddingBlock: tokens.spacingVerticalXXL,
    fontSize: tokens.fontSizeBase400,
    lineHeight: tokens.lineHeightBase400,
    fontStyle: "italic",
    color: tokens.colorNeutralForeground2,
  },
  knowledgeViewerScrollArea: {
    minHeight: "0",
    flex: "1",
    overflow: "auto",
    fontSize: tokens.fontSizeBase400,
    lineHeight: tokens.lineHeightBase400,
  },
  knowledgeViewerText2: {
    color: tokens.colorNeutralForeground2,
  },
  a: {
    color: tokens.colorBrandForeground1,
    "&:hover": {
      textDecorationLine: "underline",
    },
  },
  knowledgeViewerA: {
    display: "inline-flex",
    alignItems: "center",
    gap: tokens.spacingHorizontalXS,
    color: tokens.colorBrandForeground1,
    "&:hover": {
      textDecorationLine: "underline",
    },
  },
  knowledgeViewerIcon: {
    width: ui.glyph.small,
    height: ui.glyph.small,
  },
  caption: {
    fontSize: tokens.fontSizeBase200,
    lineHeight: tokens.lineHeightBase200,
    color: tokens.colorNeutralForeground2,
  },
});

const formatReference = (ref: ReferenceSummary): string => {
  const authors =
    ref.authors && ref.authors.length > 0
      ? ref.authors.length > ui.list.brief
        ? `${ref.authors.slice(0, ui.list.brief).join(", ")} et al.`
        : ref.authors.join(", ")
      : "";
  const bits = [authors, ref.year ? `(${ref.year})` : "", ref.venue ?? ""].filter(Boolean);
  return bits.join(" · ");
};

/**
 * File-based knowledge browser. Project plugins open separately; selecting
 * a document opens its narrative as editable cells.
 */
export const KnowledgeViewer = ({ selection, snapshot }: RendererProps): JSX.Element => {
  const layoutStyles = useLayoutStyles();

  const nav = useNavigationState(snapshot);
  const listQuery = useKnowledgeListQuery();
  const data = listQuery.data;
  const needsAuth = activeNeedsAuth(snapshot.workspaces);
  const knowledgeFailed = shouldShowFailure(listQuery.error, {
    fetching: listQuery.isPending || listQuery.isFetching,
    needsAuth,
  });

  const relPath = selection.objectId;
  /** The git version the URL asks for; null is the live file. */
  const version = selection.objectType === "knowledge" ? (selection.version ?? null) : null;
  /** The `path@version` whose diff is open in place of the Manuscript. */
  const [comparing, setComparing] = useState<string | null>(null);

  // The selected reference (if the path names one) comes from the list directly.
  const selectedReference = useMemo(
    () => data?.references.find((r) => r.relPath === relPath) ?? null,
    [data, relPath],
  );
  const isNotePath = useMemo(
    () => Boolean(relPath) && Boolean(data?.notes.some((n) => n.relPath === relPath)),
    [data, relPath],
  );
  const noteQuery = useKnowledgeNoteQuery(relPath, isNotePath, version);
  const note = noteQuery.data ?? null;
  const isManuscript = relPath !== "" && isNotePath && isTexDocument(relPath);
  const versionsQuery = useKnowledgeVersionsQuery(relPath, isManuscript);
  const history = versionsQuery.data?.available ? versionsQuery.data : null;
  const bibliographyQuery = useKnowledgeBibliographyQuery(
    relPath,
    isManuscript && note !== null && bibliographyName(note.narrative) !== null,
  );
  const noteError = shouldShowFailure(noteQuery.error, {
    fetching: noteQuery.isFetching,
    needsAuth,
  })
    ? apiErrorMessage(noteQuery.error, "Failed to load note.")
    : null;

  const open = (path: string): void =>
    nav.setSelection({ objectType: "knowledge", objectId: path });
  const showVersion = (next: number | null): void =>
    nav.setSelection({
      objectType: "knowledge",
      objectId: relPath,
      ...(next === null ? {} : { version: next }),
    });
  const at = relPath.lastIndexOf("/knowledges/");
  const trail = documentTrail(snapshot, at >= 0 ? relPath.slice(0, at) : "");
  const versionKey = `${relPath}@${version}`;

  // --- Manuscript ----------------------------------------------------------
  // A LaTeX document: opened with the file-preview plugin, not the markdown page.
  if (relPath && isNotePath && isTexDocument(relPath)) {
    const fileName = relPath.split("/").pop() ?? relPath;
    return (
      <EntityPage
        title={note?.name ?? fileName}
        trail={trail}
        actions={
          <>
            {history && history.versions.length > 0 ? (
              <VersionSwitcher
                history={history}
                viewing={version}
                disabledReason={null}
                onSelect={showVersion}
              />
            ) : null}
            <Button
              appearance="subtle"
              size="small"
              as="a"
              href={knowledgeApi.docExportUrl(relPath)}
              download
              aria-label="Download TeX"
              title="Download TeX"
              icon={<ArrowDownloadRegular className={layoutStyles.icon} />}
            />
          </>
        }
      >
        <div className={layoutStyles.column}>
          {version !== null ? (
            <div className={layoutStyles.content}>
              <VersionBanner
                history={history}
                version={version}
                comparing={comparing === versionKey}
                onCompare={(on) => setComparing(on ? versionKey : null)}
                onLatest={() => showVersion(null)}
              />
            </div>
          ) : null}
          {version !== null && comparing === versionKey ? (
            <div className={layoutStyles.scrollArea}>
              <VersionDiff relPath={relPath} version={version} />
            </div>
          ) : (
            <div className={layoutStyles.knowledgeViewerContent}>
              {noteError ? (
                <ErrorBar sentence="Could not refresh the document." detail={noteError} />
              ) : noteQuery.isPending || !note ? (
                <p className={layoutStyles.knowledgeViewerText}>Loading…</p>
              ) : (
                <TexDocumentView
                  content={
                    bibliographyQuery.data === undefined
                      ? note.narrative
                      : withBibliography(note.narrative, bibliographyQuery.data)
                  }
                  name={fileName}
                  path={relPath}
                />
              )}
            </div>
          )}
        </div>
      </EntityPage>
    );
  }

  // --- Note detail: one doc page (L10) ------------------------------------
  if (relPath && isNotePath) {
    if (noteError) {
      return <ErrorBar sentence="Could not load the document." detail={noteError} />;
    }
    if (noteQuery.isPending || !note) {
      return (
        <WorkbenchOperationState
          kind="loading"
          title="Loading document…"
          skeletonRows={ui.skeleton.long}
        />
      );
    }
    return (
      <DocPage
        key={versionKey}
        version={version}
        onVersion={showVersion}
        note={note}
        summary={data?.notes.find((row) => row.relPath === relPath) ?? null}
        notes={data?.notes ?? []}
        snapshot={snapshot}
        onOpen={open}
      />
    );
  }

  // --- Reference detail ---------------------------------------------------
  if (relPath && selectedReference) {
    const ref = selectedReference;
    return (
      <EntityPage title={ref.title ?? ref.name} trail={trail}>
        <div className={layoutStyles.knowledgeViewerScrollArea}>
          <DashboardCanvas>
            <p className={layoutStyles.knowledgeViewerText2}>{formatReference(ref)}</p>
            {ref.doi && (
              <p>
                DOI:{" "}
                <a
                  className={layoutStyles.a}
                  href={`https://doi.org/${ref.doi}`}
                  target="_blank"
                  rel="noreferrer"
                >
                  {ref.doi}
                </a>
              </p>
            )}
            {ref.url && (
              <p>
                <a
                  className={layoutStyles.knowledgeViewerA}
                  href={ref.url}
                  target="_blank"
                  rel="noreferrer"
                >
                  <OpenRegular className={layoutStyles.knowledgeViewerIcon} /> {ref.url}
                </a>
              </p>
            )}
            <p className={layoutStyles.caption}>source: {ref.source}</p>
          </DashboardCanvas>
        </div>
      </EntityPage>
    );
  }

  if (listQuery.isPending || (needsAuth && !data)) {
    return (
      <WorkbenchOperationState
        kind="loading"
        title="Loading knowledge…"
        skeletonRows={ui.skeleton.short}
      />
    );
  }
  if (knowledgeFailed) {
    return (
      <ErrorBar
        sentence="Could not load knowledge."
        detail={apiErrorMessage(listQuery.error, "Could not load documents")}
      />
    );
  }
  return <NoDocumentOpen notes={data?.notes ?? []} snapshot={snapshot} onOpen={open} />;
};
