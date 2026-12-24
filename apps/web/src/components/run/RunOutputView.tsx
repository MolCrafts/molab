import { createContext, type ReactNode } from "react";

/** The owning run editor sets the layout for all contributed output views. */
export const CompactRun = createContext(false);

/** The attempt choice of the run page, for the toolbar of each view that shows one attempt. */
export const AttemptControl = createContext<ReactNode>(null);
