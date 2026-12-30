import { useMemo, useSyncExternalStore } from "react";
import { dark, light } from "./brand";
import { scaleTheme, useTextScale } from "./ui-scale";

const STORAGE_KEY = "molab.ui.theme";
export type UiTheme = "light" | "dark";
const themes = { light, dark };
export const themeChoices = { system: "System", light: "Light", dark: "Dark" } as const;
export type ThemeChoice = keyof typeof themeChoices;
const subscribers = new Set<() => void>();
let current: UiTheme = "light";
let choice: ThemeChoice = "system";
let system: MediaQueryList | undefined;

function sync() {
  current = choice === "system" ? (system?.matches ? "dark" : "light") : choice;
  for (const notify of subscribers) notify();
}

export function applyUiTheme() {
  system?.removeEventListener("change", sync);
  system = window.matchMedia("(prefers-color-scheme: dark)");
  system.addEventListener("change", sync);
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    choice = saved === "light" || saved === "dark" ? saved : "system";
  } catch {
    /* Use this tab's preference when storage is unavailable. */
  }
  sync();
}

export function setUiTheme(theme: ThemeChoice) {
  choice = theme;
  try {
    if (theme === "system") localStorage.removeItem(STORAGE_KEY);
    else localStorage.setItem(STORAGE_KEY, theme);
  } catch {
    /* Keep the choice in memory. */
  }
  sync();
}

const subscribe = (notify: () => void) => {
  subscribers.add(notify);
  return () => subscribers.delete(notify);
};
export const useThemeChoice = () =>
  useSyncExternalStore(
    subscribe,
    () => choice,
    (): ThemeChoice => "system",
  );
export const useUiTheme = (): UiTheme =>
  useSyncExternalStore(
    subscribe,
    () => current,
    () => "light",
  );

export function useWorkbenchTheme() {
  const mode = useUiTheme();
  const scale = useTextScale();
  return useMemo(() => scaleTheme(themes[mode], scale), [mode, scale]);
}
