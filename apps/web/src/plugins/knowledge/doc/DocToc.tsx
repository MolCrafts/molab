import { Button, makeStyles, mergeClasses, shorthands, tokens } from "@fluentui/react-components";
import { ui } from "@/lib/ui-tokens";

/**
 * "On this page" (L10): the page's h2 / h3, h3 indented; the section in view
 * is drawn in the class accent with an accent rule. On a narrow page it folds
 * into a disclosure under the title.
 */

import {
  ChevronDownRegular,
  ChevronRightRegular,
  OrganizationRegular,
} from "@fluentui/react-icons";
import { type JSX, type RefObject, useEffect, useState } from "react";
import type { DocHeading } from "./blocks";

const useLayoutStyles = makeStyles({
  ul: {
    display: "flex",
    flexDirection: "column",
  },
  a: {
    display: "block",
    borderLeftStyle: "solid",
    borderLeftWidth: ui.marker.rule,
    paddingBlock: tokens.spacingVerticalXS,
    fontSize: tokens.fontSizeBase300,
    lineHeight: tokens.lineHeightBase300,
    textDecorationLine: "none",
  },
  tocLinksA: {
    paddingLeft: tokens.spacingHorizontalXXL,
  },
  tocLinksA2: {
    paddingLeft: tokens.spacingHorizontalM,
  },
  tocLinksA3: {
    ...shorthands.borderColor(tokens.colorBrandForegroundLink),
    fontWeight: tokens.fontWeightMedium,
    color: tokens.colorBrandForegroundLink,
  },
  tocLinksA4: {
    ...shorthands.borderColor(tokens.colorNeutralStroke2),
    color: tokens.colorNeutralForeground2,
    "&:hover": {
      color: tokens.colorNeutralForeground1,
    },
  },
  onThisPage: {
    position: "sticky",
    top: tokens.spacingVerticalXXL,
    width: ui.column.wide,
    flex: "none",
    paddingTop: tokens.spacingVerticalS,
  },
  caption: {
    paddingBottom: tokens.spacingVerticalS,
    paddingLeft: tokens.spacingHorizontalM,
    fontSize: tokens.fontSizeBase200,
    lineHeight: tokens.lineHeightBase200,
    fontWeight: tokens.fontWeightSemibold,
    color: tokens.colorNeutralForeground2,
  },
  content: {
    marginBottom: tokens.spacingVerticalL,
    borderRadius: tokens.borderRadiusMedium,
    ...shorthands.borderStyle("solid"),
    ...shorthands.borderWidth(ui.marker.hairline),
    ...shorthands.borderColor(tokens.colorNeutralStroke2),
    backgroundColor: tokens.colorNeutralBackground1,
  },
  row: {
    display: "flex",
    height: ui.row.regular,
    width: "100%",
    alignItems: "center",
    gap: tokens.spacingHorizontalS,
    paddingInline: tokens.spacingHorizontalM,
    fontSize: tokens.fontSizeBase300,
    lineHeight: tokens.lineHeightBase300,
  },
  icon: {
    width: ui.glyph.small,
    height: ui.glyph.small,
    color: tokens.colorNeutralForeground2,
  },
  detail: {
    flex: "1",
    textAlign: "left",
  },
  docTocDisclosureContent: {
    borderTopStyle: "solid",
    borderTopWidth: ui.marker.hairline,
    ...shorthands.borderColor(tokens.colorNeutralStroke2),
    paddingBlock: tokens.spacingVerticalS,
    paddingRight: tokens.spacingHorizontalM,
  },
});

/** The id of the last heading scrolled past the top of *root*. */
const useActiveHeading = (
  headings: readonly DocHeading[],
  root: RefObject<HTMLElement | null>,
): string | null => {
  const [active, setActive] = useState<string | null>(headings[0]?.id ?? null);
  useEffect(() => {
    const container = root.current;
    if (!container || headings.length === 0) return;
    const onScroll = (): void => {
      const top = container.getBoundingClientRect().top + 24;
      let current = headings[0]?.id ?? null;
      for (const heading of headings) {
        const el = container.querySelector(`#${CSS.escape(heading.id)}`);
        if (el && el.getBoundingClientRect().top <= top) current = heading.id;
      }
      setActive(current);
    };
    onScroll();
    container.addEventListener("scroll", onScroll, { passive: true });
    return () => container.removeEventListener("scroll", onScroll);
  }, [headings, root]);
  return active;
};

const TocLinks = ({
  headings,
  active,
}: {
  headings: readonly DocHeading[];
  active: string | null;
}): JSX.Element => {
  const layoutStyles = useLayoutStyles();
  return (
    <ul className={layoutStyles.ul}>
      {headings.map((heading) => (
        <li key={heading.id}>
          <a
            href={`#${heading.id}`}
            className={mergeClasses(
              layoutStyles.a,
              heading.level === 3 ? layoutStyles.tocLinksA : layoutStyles.tocLinksA2,
              heading.id === active ? layoutStyles.tocLinksA3 : layoutStyles.tocLinksA4,
            )}
          >
            {heading.text}
          </a>
        </li>
      ))}
    </ul>
  );
};

export const DocToc = ({
  headings,
  scrollRoot,
}: {
  headings: readonly DocHeading[];
  scrollRoot: RefObject<HTMLElement | null>;
}): JSX.Element | null => {
  const layoutStyles = useLayoutStyles();

  const active = useActiveHeading(headings, scrollRoot);
  if (headings.length === 0) return null;
  return (
    <nav aria-label="On this page" className={layoutStyles.onThisPage}>
      <p className={layoutStyles.caption}>On this page</p>
      <TocLinks headings={headings} active={active} />
    </nav>
  );
};

/** The narrow-page form: a disclosure under the title. */
export const DocTocDisclosure = ({
  headings,
}: {
  headings: readonly DocHeading[];
}): JSX.Element | null => {
  const layoutStyles = useLayoutStyles();

  const [open, setOpen] = useState(false);
  if (headings.length < 2) return null;
  const Chevron = open ? ChevronDownRegular : ChevronRightRegular;
  return (
    <div className={layoutStyles.content}>
      <Button
        appearance="transparent"
        type="button"
        aria-expanded={open}
        onClick={() => setOpen((value) => !value)}
        className={layoutStyles.row}
      >
        <OrganizationRegular aria-hidden className={layoutStyles.icon} />
        <span className={layoutStyles.detail}>On this page</span>
        <Chevron aria-hidden className={layoutStyles.icon} />
      </Button>
      {open ? (
        <div className={layoutStyles.docTocDisclosureContent}>
          <TocLinks headings={headings} active={null} />
        </div>
      ) : null}
    </div>
  );
};
