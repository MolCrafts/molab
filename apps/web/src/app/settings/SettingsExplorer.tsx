import { Input, makeStyles, Nav, NavItem, tokens } from "@fluentui/react-components";
import { SearchRegular } from "@fluentui/react-icons";
import { ui } from "@/lib/ui-tokens";

const useStyles = makeStyles({
  search: {
    display: "flex",
    paddingInline: tokens.spacingHorizontalM,
    paddingBlock: tokens.spacingVerticalS,
    "& > span": { flex: "1", minWidth: "0" },
  },
  nav: { backgroundColor: "transparent", paddingInline: 0, rowGap: 0 },
  item: {
    minHeight: ui.row.regular,
    paddingBlock: 0,
    paddingInlineStart: ui.row.medium,
    paddingInlineEnd: tokens.spacingHorizontalM,
    borderRadius: 0,
    backgroundColor: "transparent",
    "&:hover": { backgroundColor: tokens.colorSubtleBackgroundHover },
    "&[aria-current='page']": { backgroundColor: tokens.colorNeutralBackground1Selected },
  },
  label: { flex: "1", minWidth: "0" },
  count: {
    marginInlineStart: "auto",
    fontSize: tokens.fontSizeBase200,
    color: tokens.colorNeutralForeground3,
    fontVariantNumeric: "tabular-nums",
  },
});

import type { JSX } from "react";
import { useLocation, useNavigate, useSearchParams } from "react-router-dom";

import { LeftExplorer } from "@/components/layout/ExplorerShell";
import { SETTINGS_QUERY_PARAM } from "./SettingsPage";
import { categoryFromPath, SETTINGS_ROOT, settingsPath } from "./settingsModel";
import { useSettingsNav } from "./useSettingsCategories";

export const SettingsExplorer = (): JSX.Element => {
  const nav = useSettingsNav();
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const [params, setParams] = useSearchParams();
  const query = params.get(SETTINGS_QUERY_PARAM) ?? "";
  const active = query
    ? null
    : categoryFromPath(
        pathname,
        nav.map((item) => item.id),
      );

  const styles = useStyles();
  return (
    <LeftExplorer title="Settings">
      <div className={styles.search}>
        <Input
          appearance="underline"
          type="search"
          value={query}
          placeholder="Search settings"
          aria-label="Search settings"
          contentBefore={<SearchRegular />}
          onChange={(_, { value }) => {
            if (!pathname.startsWith(SETTINGS_ROOT)) navigate(SETTINGS_ROOT);
            setParams(value ? { [SETTINGS_QUERY_PARAM]: value } : {}, { replace: true });
          }}
        />
      </div>
      {!query && (
        <Nav
          aria-label="Settings categories"
          className={styles.nav}
          selectedValue={active ?? undefined}
          onNavItemSelect={(_, data) => {
            if (data.value) navigate(settingsPath(data.value));
          }}
        >
          {nav.map(({ id, label, count }) => (
            <NavItem key={id} value={id} className={styles.item}>
              <span className={styles.label}>{label}</span>
              {count != null && <span className={styles.count}>{count}</span>}
            </NavItem>
          ))}
        </Nav>
      )}
    </LeftExplorer>
  );
};
