/** The columns a person chose for the workspace Runs table, kept in this browser. */

import { useState } from "react";

const STORAGE_KEY = "molab.runs.table";

const read = (): string[] | null => {
  // Storage is outside the app: it can be blocked, or hold anything.
  try {
    const stored: unknown = JSON.parse(window.localStorage.getItem(STORAGE_KEY) ?? "null");
    return Array.isArray(stored) ? stored.filter((id) => typeof id === "string") : null;
  } catch {
    return null;
  }
};

/** The chosen column ids, or null while the table decides. */
export const useRunColumns = (): [string[] | null, (ids: string[]) => void] => {
  const [chosen, setChosen] = useState(read);
  const choose = (ids: string[]): void => {
    setChosen(ids);
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(ids));
    } catch {
      // A private window keeps the choice for this page only.
    }
  };
  return [chosen, choose];
};
