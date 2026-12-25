import { makeStyles, mergeClasses, tokens } from "@fluentui/react-components";
import { WorkspaceDocumentActions } from "@molcrafts/ui/workspace";
import type { ComponentType, JSX, ReactNode } from "react";
import { workbenchLayout } from "@/app/layout/workbenchLayoutStyles";
import { PageHeader } from "@/components/layout/PageHeader";
import { ui } from "@/lib/ui-tokens";
import { EntityTabBar, EntityTabContent, type EntityTabItem, EntityTabs } from "./EntityTabs";

const useLayoutStyles = makeStyles({
  dl: {
    display: "grid",
    columnGap: tokens.spacingHorizontalXXL,
    rowGap: tokens.spacingVerticalM,
    [ui.media.medium]: {
      gridTemplateColumns: "repeat(2, minmax(0, 1fr))",
    },
  },
  column: {
    display: "flex",
    minWidth: "0",
    flexDirection: "column",
  },
  dt: {
    fontSize: tokens.fontSizeBase200,
    lineHeight: tokens.lineHeightBase200,
    color: tokens.colorNeutralForeground2,
  },
  dd: {
    marginTop: tokens.spacingVerticalXS,
    minWidth: "0",
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
    fontSize: tokens.fontSizeBase400,
    lineHeight: tokens.lineHeightBase400,
    color: tokens.colorNeutralForeground1,
  },
  propertyListDl: {
    ...workbenchLayout.propertyGrid,
    columnGap: tokens.spacingHorizontalXXL,
    rowGap: tokens.spacingVerticalS,
  },
  content: {
    display: "contents",
  },
  propertyListDt: {
    minWidth: "0",
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
    fontSize: tokens.fontSizeBase200,
    lineHeight: tokens.lineHeightBase200,
    color: tokens.colorNeutralForeground2,
  },
  propertyListDt2: {
    fontFamily: tokens.fontFamilyMonospace,
  },
  propertyListDd: {
    fontVariantNumeric: "tabular-nums",
    minWidth: "0",
    wordBreak: "break-all",
    fontFamily: tokens.fontFamilyMonospace,
    fontSize: tokens.fontSizeBase200,
    lineHeight: tokens.lineHeightBase200,
    color: tokens.colorNeutralForeground1,
  },
  entityPageColumn: {
    display: "flex",
    height: "100%",
    minHeight: "0",
    minWidth: "0",
    flex: "1",
    flexDirection: "column",
    overflow: "hidden",
    backgroundColor: tokens.colorNeutralBackground1,
  },
  row: {
    display: "flex",
    flexWrap: "wrap",
    alignItems: "center",
    columnGap: tokens.spacingHorizontalL,
    rowGap: tokens.spacingVerticalXS,
    paddingInline: tokens.spacingHorizontalXXL,
    paddingBlock: tokens.spacingVerticalXS,
    fontFamily: tokens.fontFamilyMonospace,
    fontSize: tokens.fontSizeBase200,
    lineHeight: tokens.lineHeightBase200,
    fontVariantNumeric: "tabular-nums",
    color: tokens.colorNeutralForeground2,
  },
  entityPageColumn2: {
    display: "flex",
    minHeight: "0",
    flex: "1",
    flexDirection: "column",
    overflow: "hidden",
  },
});

interface EntityHeaderProps {
  icon: ComponentType<{ className?: string }>;
  title: string;
  /** Hover tooltip on the title, e.g. the untruncated source text. */
  titleTooltip?: string;
  /** Sits immediately after the title (tags, a badge). */
  afterTitle?: ReactNode;
  /** Primary / secondary controls — prefer one primary icon + a More menu. */
  actions?: ReactNode;
}

export const EntityHeader = ({
  icon: Icon,
  title,
  titleTooltip,
  afterTitle,
  actions,
}: EntityHeaderProps): JSX.Element => {
  return (
    <PageHeader
      icon={Icon}
      title={title}
      titleTooltip={titleTooltip}
      afterTitle={afterTitle}
      actions={actions}
    />
  );
};

interface KeyValueItem {
  label: string;
  value: ReactNode;
}

interface KeyValueGridProps {
  items: KeyValueItem[];
}

export const KeyValueGrid = ({ items }: KeyValueGridProps): JSX.Element => {
  const layoutStyles = useLayoutStyles();

  return (
    <dl className={layoutStyles.dl}>
      {items.map((item) => (
        <div key={item.label} className={layoutStyles.column}>
          <dt className={layoutStyles.dt}>{item.label}</dt>
          <dd className={layoutStyles.dd}>{item.value}</dd>
        </div>
      ))}
    </dl>
  );
};

export interface PropertyEntry {
  label: string;
  value: ReactNode;
}

/**
 * One object's fields as a definition list: a label column, values as code. A
 * two-column `<Table>` with a header row is chrome around what is really this.
 */
export const PropertyList = ({
  entries,
  monoLabels = false,
}: {
  entries: readonly PropertyEntry[];
  /** Parameter keys read as code; field names read as words. */
  monoLabels?: boolean;
}): JSX.Element => {
  const layoutStyles = useLayoutStyles();
  return (
    <dl className={layoutStyles.propertyListDl}>
      {entries.map((entry) => (
        <div key={entry.label} className={layoutStyles.content}>
          <dt
            className={mergeClasses(
              layoutStyles.propertyListDt,
              monoLabels && layoutStyles.propertyListDt2,
            )}
          >
            {entry.label}
          </dt>
          <dd
            className={layoutStyles.propertyListDd}
            title={typeof entry.value === "string" ? entry.value : undefined}
          >
            {entry.value}
          </dd>
        </div>
      ))}
    </dl>
  );
};

// ── EntityPage ──────────────────────────────────────────────────────────────
//
// One template every entity viewer renders into. Owns the outer flex column,
// the header chrome (via :class:`EntityHeader`), and the tab bar + tab content
// pattern. Viewers only supply the data: header props, tab list, optional
// post-tab body. This is what keeps Workflow / Run / Asset / Project
// pages looking identical regardless of which tab is active.

export interface EntityPageTab extends EntityTabItem {
  content: ReactNode;
}

interface EntityPageProps {
  /** Right end of the view row (the run's attempt, L14). */
  tabsTrailing?: ReactNode;
  // Header — forwarded verbatim to :class:`EntityHeader`.
  icon: ComponentType<{ className?: string }>;
  title: string;
  titleTooltip?: string;
  afterTitle?: ReactNode;
  actions?: ReactNode;
  /** Facts under the title. One home for counts that used to be a subtitle sentence. */
  meta?: ReactNode;

  // Tabs — controlled (pass ``activeTab`` + ``onActiveTabChange``) or
  // uncontrolled (pass ``defaultTab``). Omit ``tabs`` entirely for a
  // header-only page (``children`` then renders directly under the header).
  tabs?: EntityPageTab[];
  activeTab?: string;
  defaultTab?: string;
  onActiveTabChange?: (value: string) => void;

  /** Body rendered when ``tabs`` is omitted. */
  children?: ReactNode;
  /**
   * No title row: the breadcrumb already names the page (workspace pages such
   * as Runs). The title still names the region for assistive technology.
   */
  headerless?: boolean;
}

export const EntityPage = ({
  icon,
  title,
  titleTooltip,
  afterTitle,
  actions,
  meta,
  tabs,
  activeTab,
  defaultTab,
  onActiveTabChange,
  tabsTrailing,
  children,
  headerless = false,
}: EntityPageProps): JSX.Element => {
  const layoutStyles = useLayoutStyles();

  // One heading for the page. Actions stay on the editor tab row.
  return (
    <section aria-label={titleTooltip ?? title} className={layoutStyles.entityPageColumn}>
      <WorkspaceDocumentActions>{actions}</WorkspaceDocumentActions>
      {tabs?.length || headerless ? (
        afterTitle
      ) : (
        <EntityHeader
          icon={icon}
          title={title}
          titleTooltip={titleTooltip}
          afterTitle={afterTitle}
        />
      )}
      {meta ? <div className={layoutStyles.row}>{meta}</div> : null}

      {tabs && tabs.length > 0 ? (
        <EntityTabs
          value={activeTab}
          defaultValue={defaultTab ?? tabs[0]?.value}
          onValueChange={onActiveTabChange}
        >
          <EntityTabBar trailing={tabsTrailing} tabs={tabs} />
          {tabs.map((tab) => (
            <EntityTabContent key={tab.value} value={tab.value}>
              {tab.content}
            </EntityTabContent>
          ))}
        </EntityTabs>
      ) : (
        children && <div className={layoutStyles.entityPageColumn2}>{children}</div>
      )}
    </section>
  );
};
