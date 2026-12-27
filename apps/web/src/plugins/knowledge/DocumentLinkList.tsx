/** A document's links as rows: the role, what it is, its title, and how far its claim is. */

import { Link, makeStyles, tokens } from "@fluentui/react-components";
import { type FluentIcon, LinkRegular } from "@fluentui/react-icons";
import { type JSX, useMemo } from "react";
import { Muted } from "@/app/components/entity/view";
import { usePreview } from "@/app/preview/PreviewContext";
import type { RendererSnapshot } from "@/app/types";
import { buildMolabRefIndex } from "@/lib/entity-linkify";
import { ui } from "@/lib/ui-tokens";
import { REF_ICON, resolveDocRef } from "./doc/RefChip";
import type { DocumentLink } from "./documentLinks";
import { StateMark } from "./documentState";
import { knowledgeClassOf } from "./knowledgeClass";
import { knowledgeClassIcon } from "./knowledgeClassIcon";

const useStyles = makeStyles({
  list: { listStyleType: "none", margin: 0, padding: 0 },
  row: {
    display: "grid",
    gridTemplateColumns: `${ui.column.label} ${ui.glyph.large} minmax(0, 1fr) auto`,
    columnGap: tokens.spacingHorizontalS,
    alignItems: "center",
    minHeight: ui.row.small,
  },
  icon: { fontSize: ui.glyph.regular, color: tokens.colorNeutralForeground3 },
  title: {
    minWidth: 0,
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
    textAlign: "left",
  },
});

const iconOf = (kind: string): FluentIcon =>
  kind === "link"
    ? LinkRegular
    : kind in REF_ICON
      ? REF_ICON[kind as keyof typeof REF_ICON]
      : knowledgeClassIcon(knowledgeClassOf({ cls: kind }));

export const DocumentLinkList = ({
  links,
  snapshot,
  onOpenDocument,
}: {
  links: readonly DocumentLink[];
  snapshot: RendererSnapshot;
  onOpenDocument: (path: string) => void;
}): JSX.Element => {
  const styles = useStyles();
  const preview = usePreview();
  const refIndex = useMemo(() => buildMolabRefIndex(snapshot), [snapshot]);
  /** What a click does; null for a reference that leads nowhere. */
  const opener = (link: DocumentLink): (() => void) | null => {
    if (link.missing) return null;
    if (!link.target.startsWith("molab:")) return () => onOpenDocument(link.target);
    const target = resolveDocRef(link.target, refIndex, snapshot)?.target;
    return target ? () => preview.open(target) : null;
  };
  return (
    <ul className={styles.list}>
      {links.map((link) => {
        const Icon = iconOf(link.kind);
        const url = /^https?:\/\//.test(link.target);
        const open = opener(link);
        return (
          <li key={link.key} className={styles.row}>
            <Muted>{link.role}</Muted>
            <Icon aria-label={link.kind} className={styles.icon} />
            {url ? (
              <Link
                className={styles.title}
                href={link.target}
                target="_blank"
                rel="noreferrer"
                title={link.target}
              >
                {link.title}
              </Link>
            ) : open ? (
              <Link as="button" className={styles.title} title={link.title} onClick={open}>
                {link.title}
              </Link>
            ) : (
              <span className={styles.title} title={link.target}>
                {link.title} {link.missing && <Muted>missing</Muted>}
              </span>
            )}
            <StateMark state={link.state} />
          </li>
        );
      })}
    </ul>
  );
};
