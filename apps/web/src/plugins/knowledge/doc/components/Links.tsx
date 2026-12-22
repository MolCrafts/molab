import { Button, makeStyles, mergeClasses, tokens } from "@fluentui/react-components";
import { StatusIcon } from "@/components/workbench/StatusBadge";
import { ui } from "@/lib/ui-tokens";

/**
 * `<molab-links>` (L10, Figma v4_01): what the document links to ("Linked":
 * the entities the server resolved) and what links to it ("Linked from":
 * backlinks). Computed, never typed. `LinksSections` is the bare pair the page
 * appends under every document, headed as the page's h2s; an empty section
 * draws nothing.
 */

import {
  ArchiveRegular,
  BeakerRegular,
  CubeMultipleRegular,
  DocumentTextRegular,
  type FluentIcon,
  LinkRegular,
  PlayCircleRegular,
} from "@fluentui/react-icons";
import type { JSX, ReactNode } from "react";
import type { EntityCard } from "@/api/generated/models/EntityCard";
import type { NoteSummary } from "@/api/generated/models/NoteSummary";

import { usePreview } from "@/app/preview/PreviewContext";
import type { PreviewTarget } from "@/app/preview/target";
import { useNavigationState } from "@/app/state/useNavigationState";
import { knowledgeClassOf } from "../../knowledgeClass";
import { knowledgeClassIcon } from "../../knowledgeClassIcon";
import { useKnowledgeBacklinksQuery } from "../../queries";
import { type DocComponentProps, type DocComponentSpec, useDoc } from "../context";
import { ComponentLoading, ComponentNotice } from "../frame";
import { resolveDocRef } from "../RefChip";

const useLayoutStyles = makeStyles({
  list: { listStyleType: "none", margin: 0, padding: 0 },
  h2: {
    marginTop: tokens.spacingVerticalXXXL,
    marginBottom: tokens.spacingVerticalM,
    fontSize: tokens.fontSizeBase600,
    lineHeight: tokens.lineHeightBase600,
    fontWeight: tokens.fontWeightRegular,
    color: tokens.colorNeutralForeground1,
  },
  h3: {
    marginBottom: tokens.spacingVerticalXS,
    display: "flex",
    alignItems: "center",
    gap: tokens.spacingHorizontalM,
    fontSize: tokens.fontSizeBase300,
    lineHeight: tokens.lineHeightBase300,
    fontWeight: tokens.fontWeightSemibold,
    color: tokens.colorNeutralForeground1,
  },
  detail: {
    height: ui.marker.hairline,
    flex: "1",
    backgroundColor: tokens.colorNeutralStroke2,
  },
  label: {
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
    color: tokens.colorNeutralForeground1,
  },
  caption: {
    flex: "none",
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
    fontSize: tokens.fontSizeBase200,
    lineHeight: tokens.lineHeightBase200,
    color: tokens.colorNeutralForeground2,
  },
  rowTextDetail: {
    flex: "1",
  },
  row: {
    display: "flex",
    height: ui.row.small,
    width: "100%",
    minWidth: "0",
    alignItems: "center",
    gap: tokens.spacingHorizontalS,
    borderRadius: tokens.borderRadiusMedium,
    paddingInline: tokens.spacingHorizontalXS,
    textAlign: "left",
    fontSize: tokens.fontSizeBase300,
    lineHeight: tokens.lineHeightBase300,
    "&:focus-visible": {
      outline: `${ui.marker.rule} solid var(--colorStrokeFocus2)`,
    },
  },
  button: {
    "&:hover": {
      backgroundColor: tokens.colorNeutralBackground2,
    },
  },
  linkedRowButton: {
    cursor: "default",
    opacity: ui.opacity.muted,
  },
  icon: {
    width: ui.glyph.small,
    height: ui.glyph.small,
    flex: "none",
    color: tokens.colorNeutralForeground2,
  },
  content: {
    "& > :not(:last-child)": {
      marginBlockEnd: tokens.spacingVerticalXXL,
    },
  },
});

const NAME = "molab-links";

const KIND_ICON: Record<string, FluentIcon> = {
  run: PlayCircleRegular,
  experiment: BeakerRegular,
  project: CubeMultipleRegular,
  asset: ArchiveRegular,
};

type Heading = "page" | "embedded";

/** `page`: the document's h2 (appended under every page); `block`: 13px title on a hairline. */
const Section = ({
  title,
  heading,
  children,
}: {
  title: string;
  heading: Heading;
  children: ReactNode;
}): JSX.Element => {
  const layoutStyles = useLayoutStyles();
  return (
    <section aria-label={title}>
      {heading === "page" ? (
        <h2 className={layoutStyles.h2}>{title}</h2>
      ) : (
        <h3 className={layoutStyles.h3}>
          {title}
          <span aria-hidden className={layoutStyles.detail} />
        </h3>
      )}
      <ul className={layoutStyles.list}>{children}</ul>
    </section>
  );
};

const RowText = ({ name, kind }: { name: string; kind: string }): JSX.Element => {
  const layoutStyles = useLayoutStyles();
  return (
    <>
      <span className={layoutStyles.label}>{name}</span>
      <span className={layoutStyles.caption}>{kind}</span>
      <span className={layoutStyles.rowTextDetail} />
    </>
  );
};

const LinkedRow = ({ card }: { card: EntityCard }): JSX.Element => {
  const layoutStyles = useLayoutStyles();

  const doc = useDoc();
  const preview = usePreview();
  const hit = card.ref ? resolveDocRef(card.ref, doc.refIndex, doc.snapshot) : null;
  const target: PreviewTarget | null = card.missing
    ? null
    : (hit?.target ??
      (card.relPath && !KIND_ICON[card.kind] ? { kind: "knowledge", path: card.relPath } : null));
  const Icon = KIND_ICON[card.kind] ?? DocumentTextRegular;
  const status = card.status ?? hit?.status ?? null;
  return (
    <li>
      <Button
        appearance="transparent"
        type="button"
        disabled={!target}
        title={card.ref ?? card.relPath ?? card.title}
        onClick={() => target && preview.preview(target)}
        onDoubleClick={() => target && preview.open(target)}
        className={mergeClasses(
          layoutStyles.row,
          target ? layoutStyles.button : layoutStyles.linkedRowButton,
        )}
      >
        <Icon aria-hidden className={layoutStyles.icon} />
        <RowText name={card.title} kind={card.kind} />
        {status ? <StatusIcon status={status} /> : null}
      </Button>
    </li>
  );
};

const BacklinkRow = ({
  note,
  onOpen,
}: {
  note: NoteSummary;
  onOpen: (relPath: string) => void;
}): JSX.Element => {
  const layoutStyles = useLayoutStyles();

  const ClassIcon = knowledgeClassIcon(knowledgeClassOf(note));
  return (
    <li>
      <Button
        appearance="transparent"
        type="button"
        title={note.hostPath ? `${note.hostPath} · ${note.relPath}` : note.relPath}
        onClick={() => onOpen(note.relPath)}
        className={mergeClasses(layoutStyles.row, layoutStyles.button)}
      >
        <ClassIcon aria-hidden className={layoutStyles.icon} />
        <RowText name={note.name} kind={note.cls.toLowerCase()} />
      </Button>
    </li>
  );
};

/** The document's links both ways, from the page context and the backlinks query. */
const useDocLinks = () => {
  const doc = useDoc();
  const backlinks = useKnowledgeBacklinksQuery(doc.relPath);
  return {
    cards: doc.cards,
    backlinks: backlinks.data?.backlinks ?? [],
    pending: backlinks.isPending,
  };
};

const Sections = ({
  cards,
  backlinks,
  heading,
}: {
  cards: readonly EntityCard[];
  backlinks: readonly NoteSummary[];
  heading: Heading;
}): JSX.Element => {
  const layoutStyles = useLayoutStyles();

  const doc = useDoc();
  const nav = useNavigationState(doc.snapshot);
  const openDoc = (relPath: string): void =>
    nav.setSelection({ objectType: "knowledge", objectId: relPath });
  return (
    <div className={heading === "embedded" ? layoutStyles.content : undefined}>
      {cards.length > 0 ? (
        <Section title="Linked" heading={heading}>
          {cards.map((card) => (
            <LinkedRow key={`${card.kind}:${card.id}`} card={card} />
          ))}
        </Section>
      ) : null}
      {backlinks.length > 0 ? (
        <Section title="Linked from" heading={heading}>
          {backlinks.map((note) => (
            <BacklinkRow key={note.relPath} note={note} onOpen={openDoc} />
          ))}
        </Section>
      ) : null}
    </div>
  );
};

/** Linked / Linked from under a document; nothing when neither has a row. */
export const LinksSections = (): JSX.Element | null => {
  const { cards, backlinks } = useDocLinks();
  if (cards.length === 0 && backlinks.length === 0) return null;
  return <Sections cards={cards} backlinks={backlinks} heading="page" />;
};

export const Links = (_props: DocComponentProps): JSX.Element => {
  const { cards, backlinks, pending } = useDocLinks();
  if (pending && cards.length === 0) return <ComponentLoading name={NAME} />;
  if (cards.length === 0 && backlinks.length === 0) {
    return (
      <ComponentNotice name={NAME}>Nothing links here, and this links to nothing.</ComponentNotice>
    );
  }
  return <Sections cards={cards} backlinks={backlinks} heading="embedded" />;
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
