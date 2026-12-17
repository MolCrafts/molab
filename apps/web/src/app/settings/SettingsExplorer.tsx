import { Field, Input, makeStyles, Nav, NavItem, tokens } from "@fluentui/react-components";
import { SearchRegular } from "@fluentui/react-icons";

const useStyles = makeStyles({ search: { padding: tokens.spacingHorizontalM } });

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
      <Field className={styles.search} label="Search settings">
        <Input
          appearance="underline"
          type="search"
          value={query}
          contentBefore={<SearchRegular />}
          onChange={(_, { value }) => {
            if (!pathname.startsWith(SETTINGS_ROOT)) navigate(SETTINGS_ROOT);
            setParams(value ? { [SETTINGS_QUERY_PARAM]: value } : {}, { replace: true });
          }}
        />
      </Field>
      {!query && (
        <Nav
          aria-label="Settings categories"
          selectedValue={active ?? undefined}
          onNavItemSelect={(_, data) => {
            if (data.value) navigate(settingsPath(data.value));
          }}
        >
          {nav.map(({ id, label, count, icon: Icon }) => (
            <NavItem key={id} value={id} icon={<Icon />}>
              {label}
              {count != null && ` (${count})`}
            </NavItem>
          ))}
        </Nav>
      )}
    </LeftExplorer>
  );
};
