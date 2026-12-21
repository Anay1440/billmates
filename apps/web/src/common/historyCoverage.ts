import { subtractWindow, type DateWindow } from "./dateWindow";

export interface NextEntry {
  date: string;
  key: string;
}

export function uncovered(window: DateWindow, coverage: DateWindow[]) {
  return coverage.reduce((ranges, part) =>
    ranges.flatMap(range => subtractWindow(range, part)), [window]);
}

// A device may have been closed for months. Retain previously loaded entries
// without automatically downloading everything written during its absence.
export async function joinHistory(
  range: DateWindow, previous: DateWindow[],
  lookAhead: (until: string) => Promise<NextEntry | null>,
) {
  let since = range.since;
  let next = await lookAhead(since);
  const pending = [...previous];
  while (pending.length) {
    const saved = pending[0]!;
    if (next && next.date >= saved.until && since > saved.until) break;
    pending.shift();
    if (saved.since < since) {
      since = saved.since;
      if (next && next.date >= since) next = await lookAhead(since);
    }
  }
  return { range: { ...range, since }, previous: pending, next };
}
