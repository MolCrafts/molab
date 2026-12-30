import { createContext, useContext } from "react";
import type { AttemptRead, RunViewHost } from "./contract";

const RunViewHostContext = createContext<RunViewHost | null>(null);

/** The host provides this around every run view. */
export const RunViewHostProvider = RunViewHostContext.Provider;

const useHost = (): RunViewHost => {
  const host = useContext(RunViewHostContext);
  if (!host) throw new Error("Run view hooks need the run page (RunViewHostProvider).");
  return host;
};

/** The text of an attempt-relative file (null: nothing to read). */
export const useAttemptText = (path: string | null): AttemptRead<string> => {
  const host = useHost();
  return host.useAttemptText(host.attempt, host.rootFiles, path);
};

/** Open an attempt-relative file in the workbench editor. */
export const useOpenAttemptFile = () => useHost().openFile;
