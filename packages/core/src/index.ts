/** Allocate leftover minor units in input order, deterministically. */
export function splitEqually(totalMinor: number, count: number): number[] {
  if (
    !Number.isSafeInteger(totalMinor) ||
    totalMinor < 0 ||
    !Number.isSafeInteger(count) ||
    count < 1
  ) {
    throw new RangeError(
      "Expected nonnegative minor units and a positive participant count",
    );
  }
  const share = Math.floor(totalMinor / count);
  return Array.from(
    { length: count },
    (_, i) => share + Number(i < totalMinor % count),
  );
}
