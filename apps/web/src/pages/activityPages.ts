import type {
  ExpenseRecord,
  ImportJobSummary,
  SettlementRecord,
} from "@billmates/schemas";

export type ActivityRecord =
  ExpenseRecord | SettlementRecord | ImportJobSummary;
export type ActivityFilter = "all" | "expenses" | "settlements" | "personal";
export type ActivityPage<T> = { rows: T[]; more: boolean; historyAt?: number };
export type ActivityKey = { createdAt: string; id: string };

export function activityKey(row: ActivityRecord): ActivityKey {
  const id =
    "expenseId" in row
      ? row.expenseId
      : "settlementId" in row
        ? row.settlementId
        : row.importId;
  return { id, createdAt: row.createdAt };
}

// Match Firestore's descending createdAt and document ID order, including ties.
export function compareActivity(a: ActivityKey, b: ActivityKey) {
  if (a.createdAt !== b.createdAt) return a.createdAt > b.createdAt ? -1 : 1;
  return a.id === b.id ? 0 : a.id > b.id ? -1 : 1;
}

export function mergeActivityHead<T extends ActivityRecord>(
  previous: ActivityPage<T> | undefined,
  rows: T[],
  size: number,
): ActivityPage<T> {
  if (rows.length < size) return { rows, more: false };
  // Keep displaced records only if the new window overlaps the loaded sequence.
  const boundary = activityKey(rows[rows.length - 1]!);
  const index =
    previous?.rows.findIndex(
      (row) => compareActivity(activityKey(row), boundary) === 0,
    ) ?? -1;
  if (!previous || index < 0) return { rows, more: true };
  return { ...previous, rows: rows.concat(previous.rows.slice(index + 1)) };
}

export function cachedActivity<T>(
  page: ActivityPage<T>,
  size: number,
): ActivityPage<T> {
  const cap = size * 3;
  return {
    ...page,
    rows: page.rows.slice(0, cap),
    more: page.more || page.rows.length > cap,
  };
}

export function activityBoundary<
  T extends { name: string; cursor?: ActivityKey },
>(sources: T[], filter: ActivityFilter) {
  // Don't display older entries from a sparse stream ahead of unseen newer ones.
  const selected = filter === "personal" ? "expenses" : filter;
  return sources
    .filter(
      (source) =>
        source.cursor && (selected === "all" || source.name === selected),
    )
    .sort((a, b) => compareActivity(a.cursor!, b.cursor!))[0];
}
