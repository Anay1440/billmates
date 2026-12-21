import type { LedgerCursor } from "@billmates/schemas";
import { subtractWindow, type DateWindow } from "./dateWindow";
import { joinHistory, uncovered, type NextEntry } from "./historyCoverage";
import { inRange, type historySource } from "./historySource";
import { rowDate, type Row } from "./historyStore";

export interface Recovery {
  key: string;
  windows: DateWindow[];
  since: string;
}

type Source = ReturnType<typeof historySource>;

export function canReuseCursor(cursor: LedgerCursor | null, token?: string, observed?: string) {
  if (!cursor || !observed || observed !== token || cursor.id) return false;
  const age = Date.now() / 1000 - cursor.seconds;
  return age >= 0 && age < 89 * 86400;
}

// Build the entire replacement off to the side. A failed range fetch must
// leave the previously published coverage and cursor together.
export async function refreshHistory(input: {
  range: DateWindow; live: DateWindow; previous: DateWindow[]; extra: DateWindow[];
  next: NextEntry | null | undefined; rows: Row[]; source: Source;
  feed: Pick<Awaited<ReturnType<Source["changes"]>>, "reset" | "latest">;
  restore: Recovery | null; isClosed: () => boolean;
}) {
  const { live, feed, source, restore, isClosed } = input;
  let { rows, range, previous, next, extra } = input;
  const boundary = range.until < live.since ? range.until : live.since;
  const old = { since: range.since, until: boundary };
  const covered = [old, ...previous, ...extra].filter(r => r.since < r.until);
  const coveredMs = covered.reduce((sum, w) => sum + Date.parse(w.until) - Date.parse(w.since), 0);
  let limited = feed.reset && (coveredMs > 180 * 86400000 || covered.length > 12 || rows.length > 1000);
  if (feed.reset) {
    const restored = rows.filter(row => inRange(rowDate(row), live));
    for (const part of covered) {
      if (limited) break;
      const page = await source.fetchRange(part, isClosed);
      restored.push(...page.rows);
      limited = page.truncated || restored.length > 1000;
      if (isClosed()) return;
    }
    if (limited) {
      // Retain the old checkpoint until the new recent window succeeds.
      // Older periods remain available on demand through lookAhead.
      return { rows: [], range: live, previous: [], extra: [], limited, next: await source.lookAhead(live.since) };
    }
    rows = restored;
  } else {
    rows = await source.reconcile(rows, covered, feed.latest);
  }
  if (isClosed()) return;
  const gap = range.until < live.since;
  if (gap) previous = [range, ...previous];
  range = gap ? live : { since: range.since < live.since ? range.since : live.since, until: live.until };
  if (gap || feed.reset || next === undefined || (next && feed.latest.has(next.key)) ||
      [...feed.latest.values()].some(c => !c.date || c.date < range.since)) {
    ({ range, previous, next } = await joinHistory(range, previous, source.lookAhead));
  }
  extra = extra.flatMap(r => subtractWindow(r, range));
  if (isClosed()) return;
  for (const part of restore?.windows ?? []) {
    for (const missing of uncovered(part, [range, ...previous, ...extra])) {
      const page = await source.fetchRange(missing, isClosed, true);
      rows = [...rows, ...page.rows];
      extra = [...extra, missing];
      if (isClosed()) return;
    }
  }
  if (restore && restore.since < range.since) {
    ({ range, previous, next } = await joinHistory({ ...range, since: restore.since }, previous, source.lookAhead));
    extra = extra.flatMap(r => subtractWindow(r, range));
  }
  if (isClosed()) return;
  return { rows, range, previous, next, extra, limited };
}
