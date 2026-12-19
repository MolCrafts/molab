import type { ServedWorkspaceSummary } from "@/app/types";

/** The served workspace the page reads: the active one, else the first. */
export const activeWorkspace = (
  workspaces: readonly ServedWorkspaceSummary[],
): ServedWorkspaceSummary | null => workspaces.find((ws) => ws.active) ?? workspaces[0] ?? null;
