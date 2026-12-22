import { makeStyles, shorthands, tokens } from "@fluentui/react-components";
import { ErrorBar } from "@molcrafts/ui/react-error";
import { ui } from "@/lib/ui-tokens";

/**
 * `<molab-citation>` (L10, Figma v4_01): a reference — its title, a muted
 * "authors · year · venue" line, then link chips: the DOI (mono, to
 * doi.org), the PDF, the Zotero item.
 */

import {
  BookOpenRegular,
  DocumentTextRegular,
  LinkRegular,
  TextQuoteRegular,
} from "@fluentui/react-icons";
import type { JSX, ReactNode } from "react";
import type { DocComponentProps, DocComponentSpec } from "../context";
import { ComponentFrame } from "../frame";

const useLayoutStyles = makeStyles({
  a: {
    display: "inline-flex",
    height: ui.row.compact,
    alignItems: "center",
    gap: tokens.spacingHorizontalXS,
    borderRadius: tokens.borderRadiusMedium,
    ...shorthands.borderStyle("solid"),
    ...shorthands.borderWidth(ui.marker.hairline),
    ...shorthands.borderColor(tokens.colorNeutralStroke2),
    backgroundColor: tokens.colorNeutralBackground1,
    paddingInline: tokens.spacingHorizontalS,
    fontSize: tokens.fontSizeBase200,
    lineHeight: tokens.lineHeightBase200,
    color: tokens.colorNeutralForeground1,
    textDecorationLine: "none",
    "&:hover": {
      ...shorthands.borderColor(tokens.colorNeutralStroke1),
    },
  },
  content: {
    "& > :not(:last-child)": {
      marginBlockEnd: tokens.spacingVerticalXS,
    },
    paddingInline: tokens.spacingHorizontalM,
    paddingBlock: tokens.spacingVerticalM,
  },
  text: {
    fontSize: tokens.fontSizeBase300,
    lineHeight: tokens.lineHeightBase300,
    fontWeight: tokens.fontWeightMedium,
    color: tokens.colorNeutralForeground1,
  },
  citationA: {
    "&:hover": {
      textDecorationLine: "underline",
    },
  },
  caption: {
    fontSize: tokens.fontSizeBase200,
    lineHeight: tokens.lineHeightBase200,
    color: tokens.colorNeutralForeground2,
  },
  row: {
    display: "flex",
    flexWrap: "wrap",
    gap: tokens.spacingHorizontalS,
    paddingTop: tokens.spacingVerticalXS,
  },
  icon: {
    width: ui.glyph.small,
    height: ui.glyph.small,
    color: tokens.colorNeutralForeground2,
  },
  identifier: {
    fontFamily: tokens.fontFamilyMonospace,
  },
});

const NAME = "molab-citation";

/** `10.1080/…`, `doi:10.1080/…` or a doi.org URL → the bare DOI. */
export const bareDoi = (doi: string): string =>
  doi
    .trim()
    .replace(/^doi:\s*/i, "")
    .replace(/^https?:\/\/(dx\.)?doi\.org\//i, "");

const Chip = ({ href, children }: { href: string; children: ReactNode }): JSX.Element => {
  const layoutStyles = useLayoutStyles();
  return (
    <a href={href} target="_blank" rel="noreferrer noopener" className={layoutStyles.a}>
      {children}
    </a>
  );
};

export const Citation = ({ attrs }: DocComponentProps): JSX.Element => {
  const layoutStyles = useLayoutStyles();

  const title = attrs.title?.trim();
  if (!title)
    return (
      <ErrorBar
        sentence="Could not display the citation."
        explanation="Set title (and authors, year, venue, doi)."
      />
    );
  const byline = [attrs.authors, attrs.year, attrs.venue]
    .map((part) => part?.trim())
    .filter(Boolean)
    .join(" · ");
  const doi = attrs.doi ? bareDoi(attrs.doi) : "";
  const link = attrs.url?.trim();
  return (
    <ComponentFrame label="Citation">
      <div className={layoutStyles.content}>
        <p className={layoutStyles.text}>
          {link ? (
            <a
              href={link}
              target="_blank"
              rel="noreferrer noopener"
              className={layoutStyles.citationA}
            >
              {title}
            </a>
          ) : (
            title
          )}
        </p>
        {byline ? <p className={layoutStyles.caption}>{byline}</p> : null}
        {doi || attrs.pdf || attrs.zotero ? (
          <div className={layoutStyles.row}>
            {doi ? (
              <Chip href={`https://doi.org/${doi}`}>
                <LinkRegular aria-hidden className={layoutStyles.icon} />
                <span className={layoutStyles.identifier}>{doi}</span>
              </Chip>
            ) : null}
            {attrs.pdf ? (
              <Chip href={attrs.pdf}>
                <DocumentTextRegular aria-hidden className={layoutStyles.icon} />
                PDF
              </Chip>
            ) : null}
            {attrs.zotero ? (
              <Chip href={attrs.zotero}>
                <BookOpenRegular aria-hidden className={layoutStyles.icon} />
                Zotero
              </Chip>
            ) : null}
          </div>
        ) : null}
      </div>
    </ComponentFrame>
  );
};

export const citationSpec: DocComponentSpec = {
  name: NAME,
  label: "Citation",
  description: "A reference: title, authors · year · venue, DOI / PDF / Zotero.",
  keywords: ["citation", "reference", "paper", "doi", "literature", "zotero"],
  icon: TextQuoteRegular,
  template: { title: "", authors: "", year: "", doi: "" },
  Component: Citation,
};
