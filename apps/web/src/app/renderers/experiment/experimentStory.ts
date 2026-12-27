/** Which runs a declared parameter space asks for, and which are still to come. Pure. */

export const firstLine = (text: string | null | undefined): string | null =>
  text
    ?.split("\n")
    .find((line) => line.trim())
    ?.trim() ?? null;

/** Each combination a declared parameter space asks for (lists only; at most `limit`). */
export const declaredCells = (
  space: Record<string, unknown> | undefined,
  limit = 2000,
): Record<string, unknown>[] => {
  const axes = Object.entries(space ?? {}).filter(
    (entry): entry is [string, unknown[]] => Array.isArray(entry[1]) && entry[1].length > 0,
  );
  if (axes.length === 0) return [];
  let cells: Record<string, unknown>[] = [{}];
  for (const [key, values] of axes) {
    cells = cells.flatMap((cell) => values.map((value) => ({ ...cell, [key]: value })));
    if (cells.length > limit) return cells.slice(0, limit);
  }
  return cells;
};

/** How many declared combinations have no run with those values yet. */
export const missingCellCount = (
  space: Record<string, unknown> | undefined,
  runs: readonly { parameters?: Record<string, unknown> }[],
): number => {
  const cells = declaredCells(space);
  const sameValue = (left: unknown, right: unknown): boolean =>
    JSON.stringify(left) === JSON.stringify(right) || String(left) === String(right);
  return cells.filter(
    (cell) =>
      !runs.some((run) =>
        Object.entries(cell).every(([key, value]) => sameValue(run.parameters?.[key], value)),
      ),
  ).length;
};
