/** The project's milestones and work items, tallied over its documents. Pure. */

/** What the tallies read of a knowledge document. */
export interface TalliedDoc {
  cls: string;
  status?: string | null;
  items?: { open: number; done: number; blocked: number } | null;
}

export interface Tally {
  done: number;
  total: number;
}

/** Milestones met, of all; null when the project has none. */
export const milestoneTally = (docs: readonly TalliedDoc[]): Tally | null => {
  const milestones = docs.filter((doc) => doc.cls === "Milestone");
  return milestones.length > 0
    ? { done: milestones.filter((doc) => doc.status === "met").length, total: milestones.length }
    : null;
};

/** Checklist items done, of all the documents' items; null when there are none. */
export const workItemTally = (docs: readonly TalliedDoc[]): Tally | null => {
  const items = docs.flatMap((doc) => (doc.items ? [doc.items] : []));
  const total = items.reduce((sum, item) => sum + item.open + item.done + item.blocked, 0);
  return total > 0 ? { done: items.reduce((sum, item) => sum + item.done, 0), total } : null;
};
