import type { Theme } from "@fluentui/react-components";
import { useSyncExternalStore } from "react";

const STORAGE_KEY = "molab.ui.text-scale";

export interface TextScaleOption {
  id: string;
  label: string;
  /** Percentage of the official Fluent type ramp. */
  percent: number;
}

export const TEXT_SCALES: readonly TextScaleOption[] = [
  { id: "compact", label: "Compact", percent: 100 },
  { id: "default", label: "Default", percent: 112.5 },
  { id: "large", label: "Large", percent: 125 },
  { id: "larger", label: "Larger", percent: 137.5 },
  { id: "largest", label: "Largest", percent: 150 },
];

export const DEFAULT_TEXT_SCALE = "compact";

const subscribers = new Set<() => void>();

const isKnown = (id: string | null): id is string =>
  id !== null && TEXT_SCALES.some((option) => option.id === id);

const load = (): string => {
  try {
    const stored = window.localStorage.getItem(STORAGE_KEY);
    return isKnown(stored) ? stored : DEFAULT_TEXT_SCALE;
  } catch {
    return DEFAULT_TEXT_SCALE;
  }
};

let current: string = typeof window === "undefined" ? DEFAULT_TEXT_SCALE : load();

const percentOf = (id: string): number =>
  TEXT_SCALES.find((option) => option.id === id)?.percent ?? 100;

export const setTextScale = (id: string): void => {
  if (!isKnown(id) || id === current) return;
  current = id;
  try {
    window.localStorage.setItem(STORAGE_KEY, id);
  } catch {
    // Private mode / quota: keep the choice for this tab only.
  }
  for (const fn of subscribers) fn();
};

const subscribe = (fn: () => void): (() => void) => {
  subscribers.add(fn);
  return () => {
    subscribers.delete(fn);
  };
};

export const useTextScale = (): string =>
  useSyncExternalStore(
    subscribe,
    () => current,
    () => DEFAULT_TEXT_SCALE,
  );

/** Fluent's type ramp is expressed in pixels. Keep every other token intact. */
export function scaleTheme(theme: Theme, scale: string): Theme {
  const factor = percentOf(scale) / 100;
  if (factor === 1) return theme;
  return Object.fromEntries(
    Object.entries(theme).map(([key, value]) =>
      /^(fontSize|lineHeight)(Base|Hero)\d+$/.test(key)
        ? [key, `${Number.parseFloat(String(value)) * factor}px`]
        : [key, value],
    ),
  ) as Theme;
}
