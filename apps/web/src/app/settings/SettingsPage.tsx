import { Button, makeStyles, tokens } from "@fluentui/react-components";
import { EmptyState } from "@/app/components/entity/EmptyState";
import { ui } from "@/lib/ui-tokens";
/**
 * Settings (L11): the editor shows one category — `/settings/<id>` — as a
 * stack of settings, or, while the side bar's search has text (`?q=`), every
 * matching setting as "Category › Setting". The categories and the search
 * field live in the side bar (`SettingsExplorer`).
 */

import type { JSX } from "react";
import { useLocation, useSearchParams } from "react-router-dom";
import { SettingsPageHeader } from "@/components/settings";
import { categoryFromPath, matchesQuery } from "./settingsModel";
import { useSettingsCategories } from "./useSettingsCategories";

const useStyles = makeStyles({
  page: { height: "100%", overflow: "auto", backgroundColor: tokens.colorNeutralBackground1 },
  content: {
    display: "grid",
    maxWidth: ui.measure.article,
    gap: tokens.spacingVerticalL,
    padding: tokens.spacingHorizontalXL,
  },
});
export const SETTINGS_QUERY_PARAM = "q";

export function SettingsPage(): JSX.Element {
  const styles = useStyles();
  const categories = useSettingsCategories();
  const { pathname } = useLocation();
  const [params, setParams] = useSearchParams();
  const query = (params.get(SETTINGS_QUERY_PARAM) ?? "").trim();

  if (query) {
    const matches = categories.flatMap((category) =>
      category.entries
        .filter((entry) => matchesQuery(entry, query, category.label))
        .map((entry) => ({ category, entry })),
    );
    return (
      <section aria-label="Search settings" className={styles.page}>
        <div className={styles.content}>
          {matches.length ? (
            <p role="status">
              {matches.length} {matches.length === 1 ? "setting matches" : "settings match"} “
              {query}”
            </p>
          ) : (
            <EmptyState
              title={`No setting matches “${query}”.`}
              action={<Button onClick={() => setParams({})}>Clear filter</Button>}
            />
          )}
          {matches.map(({ category, entry }) => entry.render(category.label))}
        </div>
      </section>
    );
  }

  const id = categoryFromPath(
    pathname,
    categories.map((category) => category.id),
  );
  const category = categories.find((item) => item.id === id) ?? categories[0];
  if (!category) return <div />;
  return (
    <section aria-label={category.label} className={styles.page}>
      <div className={styles.content}>
        <SettingsPageHeader title={category.label} description={category.description} />
        {category.entries.map((entry) => entry.render())}
      </div>
    </section>
  );
}
