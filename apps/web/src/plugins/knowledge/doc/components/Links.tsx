/**
 * `<molab-links>` (L10): what the document links to ("Linked") and what links
 * to it ("Linked from"), each with its role. Computed, never typed.
 * `LinksSections` is the bare pair the page appends under every document,
 * headed as the page's h2s; an empty section draws nothing.
 */

import {
  Body1Strong,
  makeStyles,
  mergeClasses,
  Subtitle1,
  tokens,
} from "@fluentui/react-components";
import { LinkRegular } from "@fluentui/react-icons";
import { useQuery } from "@tanstack/react-query";
import type { JSX } from "react";
import { useNavigationState } from "@/app/state/useNavigationState";
import { DocumentLinkList } from "../../DocumentLinkList";
import { type DocumentLink, incomingLinks } from "../../documentLinks";
import { knowledgeGraphQueryOptions } from "../../queries";
import { type DocComponentProps, type DocComponentSpec, useDoc } from "../context";
import { ComponentLoading, ComponentNotice } from "../frame";

const useStyles = makeStyles({
  sections: { display: "grid", rowGap: tokens.spacingVerticalL },
  page: { marginTop: tokens.spacingVerticalXXL },
  title: { display: "block", margin: 0, marginBottom: tokens.spacingVerticalS },
});

const NAME = "molab-links";

/** The document's links both ways. */
const useDocLinks = () => {
  const doc = useDoc();
  const graph = useQuery(knowledgeGraphQueryOptions());
  return {
    outgoing: doc.links,
    incoming: graph.data ? incomingLinks(graph.data, doc.relPath) : [],
    pending: graph.isPending,
  };
};

const Section = ({
  title,
  page,
  links,
}: {
  title: string;
  /** Headed like the document's own sections. */
  page: boolean;
  links: readonly DocumentLink[];
}): JSX.Element | null => {
  const styles = useStyles();
  const { snapshot } = useDoc();
  const nav = useNavigationState(snapshot);
  if (links.length === 0) return null;
  return (
    <section aria-label={title}>
      {page ? (
        <Subtitle1 as="h2" className={styles.title}>
          {title}
        </Subtitle1>
      ) : (
        <Body1Strong as="h3" className={styles.title}>
          {title}
        </Body1Strong>
      )}
      <DocumentLinkList
        links={links}
        snapshot={snapshot}
        onOpenDocument={(path) => nav.setSelection({ objectType: "knowledge", objectId: path })}
      />
    </section>
  );
};

/** Linked / Linked from under a document; nothing when neither has a row. */
export const LinksSections = (): JSX.Element | null => {
  const styles = useStyles();
  const { outgoing, incoming } = useDocLinks();
  if (outgoing.length === 0 && incoming.length === 0) return null;
  return (
    <div className={mergeClasses(styles.sections, styles.page)}>
      <Section title="Linked" page links={outgoing} />
      <Section title="Linked from" page links={incoming} />
    </div>
  );
};

export const Links = (_props: DocComponentProps): JSX.Element => {
  const styles = useStyles();
  const { outgoing, incoming, pending } = useDocLinks();
  if (pending && outgoing.length === 0) return <ComponentLoading name={NAME} />;
  if (outgoing.length === 0 && incoming.length === 0) {
    return (
      <ComponentNotice name={NAME}>Nothing links here, and this links to nothing.</ComponentNotice>
    );
  }
  return (
    <div className={styles.sections}>
      <Section title="Linked" page={false} links={outgoing} />
      <Section title="Linked from" page={false} links={incoming} />
    </div>
  );
};

export const linksSpec: DocComponentSpec = {
  name: NAME,
  label: "Links",
  description: "Linked and Linked from, computed from the document.",
  keywords: ["links", "backlinks", "linked", "references"],
  icon: LinkRegular,
  template: {},
  Component: Links,
};
