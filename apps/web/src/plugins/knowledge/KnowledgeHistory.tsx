import { Button } from "@fluentui/react-components";
import { ErrorBar } from "@molcrafts/ui/react-error";
/**
 * A document's git versions in the research panel. Each opens the document
 * page at that version, where it is read and compared (`DocVersions`); there
 * is one version UI, not a second raw view here.
 */
import { useState } from "react";
import { useNavigationState } from "@/app/state/useNavigationState";
import type { RendererSnapshot } from "@/app/types";
import { versionAgent, versionEvent, versionToOpen } from "./knowledgeVersions";
import { useKnowledgeVersionsQuery } from "./queries";
import { useResearchStyles } from "./researchStyles";

const shortDate = (iso: string): string =>
  new Date(iso).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" });

export function KnowledgeHistory({ path, snapshot }: { path: string; snapshot: RendererSnapshot }) {
  const mapStyles = useResearchStyles();

  const nav = useNavigationState(snapshot);
  const [open, setOpen] = useState(false);
  const query = useKnowledgeVersionsQuery(path, open);
  const history = query.data;
  const openVersion = (version: number | null): void =>
    nav.setSelection({
      objectType: "knowledge",
      objectId: path,
      ...(version === null ? {} : { version }),
    });
  return (
    <section className={mapStyles.section} aria-label="Document versions">
      <Button
        type="button"
        appearance="transparent"
        aria-expanded={open}
        onClick={() => setOpen((value) => !value)}
      >
        {open ? "▾" : "▸"} Versions
        {history?.available && history.versions.length > 0 ? ` · ${history.versions.length}` : ""}
      </Button>
      {open && (
        <div className={mapStyles.history}>
          {query.isPending && <p className={mapStyles.muted}>Reading document versions…</p>}
          {query.error && (
            <ErrorBar
              sentence="Could not load document versions."
              detail={
                query.error instanceof Error ? query.error.message : "Versions are unavailable."
              }
            />
          )}
          {history &&
            (!history.available ? (
              <p className={mapStyles.muted}>Versions need a local workspace with git.</p>
            ) : (
              <>
                {history.uncommitted && (
                  <div className={mapStyles.kv}>
                    <span className={mapStyles.muted}>Uncommitted changes</span>
                    <Button
                      type="button"
                      appearance="transparent"
                      onClick={() => openVersion(null)}
                    >
                      Working copy ›
                    </Button>
                  </div>
                )}
                {history.versions.length === 0 && (
                  <p className={mapStyles.muted}>This document has no committed version yet.</p>
                )}
                {history.versions.map((version) => {
                  const agent = versionAgent(version);
                  return (
                    <div className={mapStyles.kv} key={version.commit} title={version.summary}>
                      <span>
                        {shortDate(version.occurred_at)} · {versionEvent(version)}
                        {agent ? ` · ${agent}` : ""}
                      </span>
                      <Button
                        type="button"
                        appearance="transparent"
                        onClick={() => openVersion(versionToOpen(history, version.number))}
                      >
                        v{version.number} ›
                      </Button>
                    </div>
                  );
                })}
              </>
            ))}
        </div>
      )}
    </section>
  );
}
