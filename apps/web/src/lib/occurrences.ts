/** Identify repeated values by their occurrence among equal siblings. */
export function occurrences<T>(values: readonly T[], identity: (value: T) => string) {
  const counts = new Map<string, number>();
  return values.map((value) => {
    const name = identity(value);
    const ordinal = counts.get(name) ?? 0;
    counts.set(name, ordinal + 1);
    return { value, key: JSON.stringify([name, ordinal]) };
  });
}
