import { makeStyles, mergeClasses, tokens } from "@fluentui/react-components";
import { WorkspaceDocumentActions } from "@molcrafts/ui/workspace";
import type { JSX, ReactNode } from "react";
import { workbenchLayout } from "@/app/layout/workbenchLayoutStyles";
import type { BreadcrumbItem } from "@/app/types";
import { PageHeader } from "@/components/layout/PageHeader";
import { EntityTabBar, EntityTabContent, type EntityTabItem, EntityTabs } from "./EntityTabs";

const useLayoutStyles = makeStyles({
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
  entityPageColumn2: {
    display: "flex",
    minHeight: "0",
    flex: "1",
    flexDirection: "column",
    overflow: "hidden",
  },
});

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
  title: string;
  /** Hover text and region name when the title is shortened. */
  titleTooltip?: string;
  /** Where the page sits: the ancestors, before the title. */
  trail?: readonly BreadcrumbItem[];
  /** After the title: the entity's status. */
  status?: ReactNode;
  /** The page's one main action, at the right of the title. */
  primary?: ReactNode;
  /** The editor tab row's actions (a More menu). */
  actions?: ReactNode;
  /** Another header in place of the title row (a narrow host). */
  header?: ReactNode;
  tabs?: EntityPageTab[];
  activeTab?: string;
  onActiveTabChange?: (value: string) => void;
  /** Body rendered when ``tabs`` is omitted. */
  children?: ReactNode;
}

/** The one template of an entity page: title row, views, the active view. */
export const EntityPage = ({
  title,
  titleTooltip,
  trail,
  status,
  primary,
  actions,
  header,
  tabs,
  activeTab,
  onActiveTabChange,
  children,
}: EntityPageProps): JSX.Element => {
  const layoutStyles = useLayoutStyles();
  return (
    <section aria-label={titleTooltip ?? title} className={layoutStyles.entityPageColumn}>
      <WorkspaceDocumentActions>{actions}</WorkspaceDocumentActions>
      {header ?? (
        <PageHeader
          title={title}
          titleTooltip={titleTooltip}
          trail={trail}
          status={status}
          primary={primary}
        />
      )}
      {tabs && tabs.length > 0 ? (
        <EntityTabs
          value={activeTab}
          defaultValue={tabs[0]?.value}
          onValueChange={onActiveTabChange}
        >
          <EntityTabBar tabs={tabs} />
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
