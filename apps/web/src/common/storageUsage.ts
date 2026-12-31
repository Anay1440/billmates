import { addDays, startOfDay } from "date-fns";
import type { StoredEntry, StoredHistory } from "../offline/db";
import type { DateWindow } from "./dateWindow";

export const choices = [14, 30, 90, 180, 0] as const;
export function cutoff(days: number, now: Date) {
  return days ? addDays(startOfDay(now), 1 - days).toISOString() : null;
}

const encoder = new TextEncoder();
export function byteSize(value: unknown) {
  let blobs = 0;
  const json = JSON.stringify(value, (_, item) => {
    if (item instanceof Blob) blobs += item.size;
    return item;
  });
  return encoder.encode(json).length + blobs;
}
export function formatSize(bytes: number) {
  if (bytes < 1024) return bytes + " B";
  if (bytes < 1024 ** 2) return (bytes / 1024).toFixed(1) + " KB";
  return (bytes / 1024 ** 2).toFixed(1) + " MB";
}

export type Totals = { bytes: number; expenses: number; repayments: number };
export type Usage = { zone: string; days: Record<string, Totals> };
export const emptyTotals = (): Totals => ({ bytes: 0, expenses: 0, repayments: 0 });
export const newUsage = (): Usage => ({
  zone: Intl.DateTimeFormat().resolvedOptions().timeZone, days: {},
});

export function accountFor(usage: Usage, row: StoredEntry["row"], delta: 1 | -1) {
  const expense = "expenseDate" in row;
  const day = startOfDay(new Date(expense ? row.expenseDate : row.settlementDate)).toISOString();
  const totals = usage.days[day] ??= emptyTotals();
  totals.bytes += delta * byteSize(row);
  totals[expense ? "expenses" : "repayments"] += delta;
  if (!totals.expenses && !totals.repayments) delete usage.days[day];
}

export function sumUsage(usages: Usage[], before: string | null = null) {
  const result = emptyTotals();
  for (const usage of usages) for (const [day, totals] of Object.entries(usage.days)) {
    if (before && day >= before) continue;
    result.bytes += totals.bytes;
    result.expenses += totals.expenses;
    result.repayments += totals.repayments;
  }
  return result;
}

// Keep only known coverage. Never mark a gap as downloaded after eviction.
export function trimHistory(meta: StoredHistory, usage: Usage, before: string) {
  const clip = (w: DateWindow) => w.until <= before ? [] :
    [{ since: w.since < before ? before : w.since, until: w.until }];
  const normal = [meta.range, ...meta.previous].flatMap(clip);
  const extra = meta.extra.flatMap(clip);
  const range = normal.shift() ?? extra.sort((a, b) => b.until.localeCompare(a.until)).shift();
  const retained = { ...usage, days: Object.fromEntries(Object.entries(usage.days).filter(([day]) => day >= before)) };
  const { expenses, repayments } = sumUsage([retained]);
  if (!range || !expenses && !repayments) return;
  return { ...meta, range, previous: normal, extra, usage: retained, rowCount: expenses + repayments,
    revision: crypto.randomUUID(), next: null, needsLookAhead: true };
}
