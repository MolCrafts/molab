import { Button, makeStyles, Tab, TabList, tokens } from "@fluentui/react-components";
import { ErrorBar } from "@molcrafts/ui/react-error";
import { ui } from "@/lib/ui-tokens";

/**
 * The non-prose blocks of a knowledge page (L10): MkDocs admonitions (a left
 * rule and a washed title bar in the type's colour; `???` folds), content tabs
 * (an accent underline on the active tab) and the `<molab-…>` component slot.
 */

import {
  BeakerRegular,
  CheckmarkCircleRegular,
  ChevronDownRegular,
  ChevronRightRegular,
  DismissCircleRegular,
  DocumentTextRegular,
  EditRegular,
  ErrorCircleRegular,
  type FluentIcon,
  InfoRegular,
  LightbulbRegular,
  QuestionCircleRegular,
  TextQuoteRegular,
} from "@fluentui/react-icons";
import { type JSX, type ReactNode, useState } from "react";
import { type AdmonitionBlock, type ComponentBlock, parseAttrs, type TabsBlock } from "./blocks";
import { DocMarkdown } from "./DocMarkdown";
import { componentSpec } from "./registry";

const useLayoutStyles = makeStyles({
  icon: {
    width: ui.glyph.small,
    height: ui.glyph.small,
    flex: "none",
    color: tokens.colorBrandForeground1,
  },
  detail: {
    flex: "1",
    fontWeight: tokens.fontWeightSemibold,
  },
  chevron: {
    width: ui.glyph.small,
    height: ui.glyph.small,
    color: tokens.colorNeutralForeground2,
  },
  aside: {
    borderLeft: `${ui.marker.accent} solid ${tokens.colorBrandStroke1}`,
    '&[data-type="failure"], &[data-type="error"], &[data-type="danger"]': {
      borderLeftColor: tokens.colorStatusDangerForeground1,
    },
    '&[data-type="warning"], &[data-type="caution"]': {
      borderLeftColor: tokens.colorStatusWarningForeground1,
    },
    '&[data-type="success"]': { borderLeftColor: tokens.colorStatusSuccessForeground1 },
    marginBlock: tokens.spacingVerticalL,
    overflow: "hidden",
    borderRadius: tokens.borderRadiusMedium,
    backgroundColor: tokens.colorNeutralBackground1,
  },
  row: {
    display: "flex",
    height: ui.row.regular,
    width: "100%",
    alignItems: "center",
    gap: tokens.spacingHorizontalS,
    paddingInline: tokens.spacingHorizontalM,
    textAlign: "left",
    fontSize: tokens.fontSizeBase400,
    lineHeight: tokens.lineHeightBase400,
  },
  admonitionViewRow: {
    display: "flex",
    height: ui.row.regular,
    alignItems: "center",
    gap: tokens.spacingHorizontalS,
    paddingInline: tokens.spacingHorizontalM,
    fontSize: tokens.fontSizeBase400,
    lineHeight: tokens.lineHeightBase400,
  },
  content: {
    paddingInline: tokens.spacingHorizontalL,
    paddingBlock: tokens.spacingVerticalXS,
    "& p": {
      marginBlock: tokens.spacingVerticalS,
    },
  },
  tabsViewContent: {
    marginBlock: tokens.spacingVerticalL,
  },
  tabsViewContent2: {
    paddingTop: tokens.spacingVerticalS,
  },
});

const ADMONITION_ICON: Record<string, FluentIcon> = {
  note: EditRegular,
  abstract: DocumentTextRegular,
  summary: DocumentTextRegular,
  info: InfoRegular,
  tip: LightbulbRegular,
  hint: LightbulbRegular,
  success: CheckmarkCircleRegular,
  check: CheckmarkCircleRegular,
  done: CheckmarkCircleRegular,
  question: QuestionCircleRegular,
  warning: ErrorCircleRegular,
  caution: ErrorCircleRegular,
  attention: ErrorCircleRegular,
  failure: DismissCircleRegular,
  fail: DismissCircleRegular,
  danger: DismissCircleRegular,
  error: DismissCircleRegular,
  bug: DismissCircleRegular,
  example: BeakerRegular,
  quote: TextQuoteRegular,
  cite: TextQuoteRegular,
};

const titleCase = (word: string): string => word.charAt(0).toUpperCase() + word.slice(1);

/** Prose inside an admonition or a tab: markdown, read-only boxes. */
const NestedMarkdown = ({ text }: { text: string }): JSX.Element => (
  <DocMarkdown text={text} startLine={0} headingIds={[]} />
);

export const AdmonitionView = ({ block }: { block: AdmonitionBlock }): JSX.Element => {
  const layoutStyles = useLayoutStyles();

  const [open, setOpen] = useState(block.fold !== "closed");
  const Icon = ADMONITION_ICON[block.type] ?? EditRegular;
  const title = block.title ?? titleCase(block.type);
  const folds = block.fold !== "none";
  const Chevron = open ? ChevronDownRegular : ChevronRightRegular;
  const head: ReactNode = (
    <>
      <Icon aria-hidden className={layoutStyles.icon} />
      <span className={layoutStyles.detail}>{title}</span>
      {folds ? <Chevron aria-hidden className={layoutStyles.chevron} /> : null}
    </>
  );
  return (
    <aside data-type={block.type} className={layoutStyles.aside}>
      {folds ? (
        <Button
          appearance="transparent"
          type="button"
          aria-expanded={open}
          onClick={() => setOpen((value) => !value)}
          className={layoutStyles.row}
        >
          {head}
        </Button>
      ) : (
        <div className={layoutStyles.admonitionViewRow}>{head}</div>
      )}
      {open && block.body ? (
        <div className={layoutStyles.content}>
          <NestedMarkdown text={block.body} />
        </div>
      ) : null}
    </aside>
  );
};

export const TabsView = ({ block }: { block: TabsBlock }): JSX.Element => {
  const layoutStyles = useLayoutStyles();

  const [active, setActive] = useState(0);
  const current = block.tabs[active] ?? block.tabs[0];
  return (
    <div className={layoutStyles.tabsViewContent}>
      <TabList
        aria-label="Document sections"
        selectedValue={active}
        onTabSelect={(_, data) => setActive(Number(data.value))}
      >
        {block.tabs.map((tab, index) => (
          <Tab key={tab.label} value={index}>
            {tab.label}
          </Tab>
        ))}
      </TabList>
      <div role="tabpanel" className={layoutStyles.tabsViewContent2}>
        {current ? <NestedTabBody body={current.body} /> : null}
      </div>
    </div>
  );
};

/** A tab body may itself hold one component line (`=== "Chart"` + `::molab-metric-chart`). */
const NestedTabBody = ({ body }: { body: string }): JSX.Element => {
  const single = body.trim().match(/^::(molab-[a-z][a-z0-9-]*)(?:\{(.*)\})?$/);
  if (single?.[1]) {
    return <ComponentView name={single[1]} attrsText={single[2] ?? ""} />;
  }
  return <NestedMarkdown text={body} />;
};

const ComponentView = ({ name, attrsText }: { name: string; attrsText: string }): JSX.Element => {
  const spec = componentSpec(name);
  if (!spec)
    return (
      <ErrorBar
        sentence="Could not display the document component."
        explanation={`${name} is an unrecognized component.`}
      />
    );
  const attrs = parseAttrs(attrsText);
  const { Component } = spec;
  return <Component attrs={attrs} />;
};

export const ComponentBlockView = ({ block }: { block: ComponentBlock }): JSX.Element => {
  const layoutStyles = useLayoutStyles();

  const spec = componentSpec(block.name);
  if (!spec) {
    return (
      <ErrorBar
        sentence="Could not display the document component."
        explanation={`${block.name} is an unrecognized component.`}
      />
    );
  }
  const { Component } = spec;
  return (
    <div className={layoutStyles.tabsViewContent}>
      <Component attrs={block.attrs} />
    </div>
  );
};
